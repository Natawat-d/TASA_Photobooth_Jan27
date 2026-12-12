import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GoogleApiError,
  REQUEST_TIMEOUT_MS,
  RETRY_WAITS_MS,
  googleFetch,
  retryWaitMs,
  sendOnce,
  shouldRetry,
  withRetry,
} from "@/lib/google";
import { errorResponse } from "@/lib/http";

// The service account is replaced, so nothing here signs in to Google or needs a key.
vi.mock("google-auth-library", () => ({
  JWT: class {
    async getAccessToken() {
      return { token: "test-token" };
    }
  },
}));

const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
const quota = () => reply(429, { error: { message: "Quota exceeded for quota metric 'Read requests'" } });

/** What `fetch` does when its signal fires: it rejects with the signal's reason. */
const onAbort = <T>(init: RequestInit) =>
  new Promise<T>((_resolve, reject) => {
    init.signal!.addEventListener("abort", () => reject(init.signal!.reason));
  });
const neverAnswers = (_url: string, init: RequestInit) => onAbort<Response>(init);
const timedOut = () => new DOMException("The operation was aborted due to timeout", "TimeoutError");

async function caught(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (error) {
    return error;
  }
  return null;
}

const within30 = (ms: number, nominal: number) => ms >= nominal * 0.7 - 1 && ms <= nominal * 1.3 + 1;

describe("which failures are tried again", () => {
  it("tries a rate-limited request again whatever the method, because it was not applied", () => {
    for (const method of ["GET", "POST", "PUT"]) expect(shouldRetry(method, 429, 0)).toBe(true);
  });

  it("never repeats a write that failed on Google's side, so a row is not appended twice", () => {
    for (const status of [500, 502, 503, 504]) {
      expect(shouldRetry("POST", status, 0)).toBe(false);
      expect(shouldRetry("PUT", status, 0)).toBe(false);
    }
  });

  it("repeats a read that failed on Google's side or timed out", () => {
    for (const status of [500, 502, 503, 504]) expect(shouldRetry("GET", status, 0)).toBe(true);
  });

  it("does not repeat a request that Google refused", () => {
    for (const status of [400, 401, 403, 404]) {
      expect(shouldRetry("GET", status, 0)).toBe(false);
      expect(shouldRetry("POST", status, 0)).toBe(false);
    }
  });

  it("allows four retries and no fifth", () => {
    expect([0, 1, 2, 3, 4, 5].map((attempt) => shouldRetry("GET", 429, attempt))).toEqual([
      true, true, true, true, false, false,
    ]);
  });
});

describe("how long it waits before trying again", () => {
  it("waits about 1, 2, 4 and 6 seconds", () => {
    expect([...RETRY_WAITS_MS]).toEqual([1_000, 2_000, 4_000, 6_000]);
    expect([0, 1, 2, 3].map((attempt) => retryWaitMs(attempt, () => 0.5))).toEqual([1_000, 2_000, 4_000, 6_000]);
  });

  it("moves each wait by at most 30 % either way", () => {
    expect([0, 1, 2, 3].map((attempt) => retryWaitMs(attempt, () => 0))).toEqual([700, 1_400, 2_800, 4_200]);
    const top = [0, 1, 2, 3].map((attempt) => retryWaitMs(attempt, () => 0.999999));
    top.forEach((ms, i) => {
      expect(ms).toBeGreaterThan(RETRY_WAITS_MS[i] * 1.29);
      expect(ms).toBeLessThanOrEqual(RETRY_WAITS_MS[i] * 1.3);
    });
  });

  it("grows from one retry to the next", () => {
    for (const r of [0, 0.25, 0.5, 0.75, 0.999999]) {
      const waits = [0, 1, 2, 3].map((attempt) => retryWaitMs(attempt, () => r));
      expect([...waits].sort((a, b) => a - b)).toEqual(waits);
      expect(new Set(waits).size).toBe(4);
    }
  });

  it("is spread out by chance when nothing else is said, so retries do not arrive together", () => {
    const samples = Array.from({ length: 200 }, () => retryWaitMs(0));
    expect(samples.every((ms) => within30(ms, 1_000))).toBe(true);
    expect(new Set(samples).size).toBeGreaterThan(20);
  });
});

describe("withRetry", () => {
  function setup(failures: unknown[]) {
    const waits: number[] = [];
    const send = vi.fn(async () => {
      const next = failures.shift();
      if (next) throw next;
      return "saved";
    });
    const opts = { sleep: async (ms: number) => void waits.push(ms), random: () => 0.5 };
    return { waits, send, opts };
  }

  it("sends a rate-limited write again until it goes through", async () => {
    const { waits, send, opts } = setup([new GoogleApiError(429, "quota"), new GoogleApiError(429, "quota")]);
    expect(await withRetry("POST", send, opts)).toBe("saved");
    expect(send).toHaveBeenCalledTimes(3);
    expect(waits).toEqual([1_000, 2_000]);
  });

  it("sends a write that failed with 500 only once", async () => {
    const { waits, send, opts } = setup([new GoogleApiError(500, "backend error")]);
    const error = await caught(withRetry("POST", send, opts));
    expect(error).toBeInstanceOf(GoogleApiError);
    expect((error as GoogleApiError).status).toBe(500);
    expect(send).toHaveBeenCalledTimes(1);
    expect(waits).toEqual([]);
  });

  it("reads again after a 500", async () => {
    const { waits, send, opts } = setup([new GoogleApiError(500, "backend error")]);
    expect(await withRetry("GET", send, opts)).toBe("saved");
    expect(send).toHaveBeenCalledTimes(2);
    expect(waits).toEqual([1_000]);
  });

  it("gives up after four retries and reports the last failure", async () => {
    const waits: number[] = [];
    const send = vi.fn(async () => {
      throw new GoogleApiError(429, "quota");
    });
    const error = await caught(withRetry("GET", send, { sleep: async (ms) => void waits.push(ms) }));
    expect((error as GoogleApiError).status).toBe(429);
    expect(send).toHaveBeenCalledTimes(5);
    expect(waits.length).toBe(4);
    waits.forEach((ms, i) => expect(within30(ms, RETRY_WAITS_MS[i])).toBe(true));
  });

  it("reads again after a timeout, but never repeats a write that timed out", async () => {
    const read = setup([new GoogleApiError(504, "timed out")]);
    expect(await withRetry("GET", read.send, read.opts)).toBe("saved");
    expect(read.send).toHaveBeenCalledTimes(2);

    const write = setup([new GoogleApiError(504, "timed out")]);
    const error = await caught(withRetry("POST", write.send, write.opts));
    expect((error as GoogleApiError).status).toBe(504);
    expect(write.send).toHaveBeenCalledTimes(1);
    expect(write.waits).toEqual([]);
  });

  it("does not repeat a failure that did not come from Google", async () => {
    const { send, opts } = setup([new TypeError("fetch failed")]);
    expect(await caught(withRetry("GET", send, opts))).toBeInstanceOf(TypeError);
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("sendOnce", () => {
  const init = { method: "POST", body: '{"values":[["a"]]}', token: "test-token" };

  it("sends the request as the service account and returns the JSON reply", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetcher = async (url: string, i: RequestInit) => {
      calls.push({ url, init: i });
      return reply(200, { updates: { updatedRange: "'Customers'!A7:C7" } });
    };
    expect(await sendOnce(fetcher, "https://sheets.example/append", init)).toEqual({
      updates: { updatedRange: "'Customers'!A7:C7" },
    });
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.body).toBe(init.body);
    expect(calls[0].init.headers).toEqual({ Authorization: "Bearer test-token", "Content-Type": "application/json" });
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
  });

  it("reports a refusal with its status and Google's own message", async () => {
    const error = await caught(sendOnce(async () => quota(), "https://sheets.example/read", { method: "GET", token: "t" }));
    expect(error).toBeInstanceOf(GoogleApiError);
    expect((error as GoogleApiError).status).toBe(429);
    expect((error as GoogleApiError).message).toMatch(/Quota exceeded/);
  });

  it("allows Google 20 seconds to answer", async () => {
    expect(REQUEST_TIMEOUT_MS).toBe(20_000);
    const timeout = vi.spyOn(AbortSignal, "timeout");
    await sendOnce(async () => reply(200), "https://sheets.example/read", { method: "GET", token: "t" });
    expect(timeout).toHaveBeenCalledWith(20_000);
    timeout.mockRestore();
  });

  it("stops waiting when the time is up and reports it as a 504", async () => {
    const error = await caught(sendOnce(neverAnswers, "https://sheets.example/append", init, 15));
    expect(error).toBeInstanceOf(GoogleApiError);
    expect((error as GoogleApiError).status).toBe(504);
  });

  it("also stops when the reply starts but never finishes", async () => {
    const half = async (_url: string, i: RequestInit) =>
      ({ ok: true, status: 200, text: () => onAbort<string>(i) }) as unknown as Response;
    const error = await caught(sendOnce(half, "https://sheets.example/append", init, 15));
    expect((error as GoogleApiError).status).toBe(504);
  });

  it("passes on a failure that is not a timeout as it is", async () => {
    const down = async () => {
      throw new TypeError("fetch failed");
    };
    expect(await caught(sendOnce(down, "https://sheets.example/read", { method: "GET", token: "t" }))).toBeInstanceOf(TypeError);
  });
});

describe("googleFetch", () => {
  const append = { method: "POST", body: '{"values":[["a"]]}' };
  let sent: { url: string; init: RequestInit; at: number }[];
  let answers: (() => Response | Promise<Response>)[];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv(
      "GOOGLE_SERVICE_ACCOUNT_BASE64",
      Buffer.from(JSON.stringify({ client_email: "robot@example.com", private_key: "not-a-real-key" })).toString("base64"),
    );
    sent = [];
    answers = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      sent.push({ url, init, at: Date.now() });
      const next = answers.shift();
      if (!next) throw new Error("no answer prepared for this request");
      return next();
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  /** Runs the call to its end, letting every wait pass at once. */
  async function run(call: Promise<unknown>): Promise<{ value?: unknown; error?: unknown }> {
    const settled = call.then(
      (value) => ({ value }),
      (error) => ({ error }),
    );
    await vi.runAllTimersAsync();
    return settled;
  }

  it("sends a rate-limited append again after a wait, and it is saved once", async () => {
    answers = [quota, quota, () => reply(200, { updates: { updatedRange: "'Bookings'!A9:O9" } })];
    const { value } = await run(googleFetch("https://sheets.example/append", append));
    expect(value).toEqual({ updates: { updatedRange: "'Bookings'!A9:O9" } });
    expect(sent.length).toBe(3);
    expect(within30(sent[1].at - sent[0].at, 1_000)).toBe(true);
    expect(within30(sent[2].at - sent[1].at, 2_000)).toBe(true);
  });

  it("does not send an append again after a 500", async () => {
    answers = [() => reply(500, { error: { message: "Internal error" } }), () => reply(200)];
    const { error } = await run(googleFetch("https://sheets.example/append", append));
    expect((error as GoogleApiError).status).toBe(500);
    expect(sent.length).toBe(1);
  });

  it("reads again after a 500", async () => {
    answers = [() => reply(503), () => reply(200, { valueRanges: [] })];
    const { value } = await run(googleFetch("https://sheets.example/read"));
    expect(value).toEqual({ valueRanges: [] });
    expect(sent.length).toBe(2);
  });

  it("keeps trying a rate-limited read for four retries, about 13 seconds, then gives up", async () => {
    answers = [quota, quota, quota, quota, quota, quota];
    const { error } = await run(googleFetch("https://sheets.example/read"));
    expect(error).toBeInstanceOf(GoogleApiError);
    expect((error as GoogleApiError).status).toBe(429);
    expect(sent.length).toBe(5);
    const gaps = sent.slice(1).map((s, i) => s.at - sent[i].at);
    gaps.forEach((ms, i) => expect(within30(ms, RETRY_WAITS_MS[i])).toBe(true));
  });

  it("gives every request a time limit", async () => {
    answers = [() => reply(200)];
    await run(googleFetch("https://sheets.example/read"));
    expect(sent[0].init.signal).toBeInstanceOf(AbortSignal);
  });

  it("does not send an append again after a timeout, and reports a 504", async () => {
    answers = [
      () => {
        throw timedOut();
      },
      () => reply(200),
    ];
    const { error } = await run(googleFetch("https://sheets.example/append", append));
    expect(error).toBeInstanceOf(GoogleApiError);
    expect((error as GoogleApiError).status).toBe(504);
    expect(sent.length).toBe(1);
  });

  it("reads again after a timeout", async () => {
    answers = [
      () => {
        throw timedOut();
      },
      () => reply(200, { valueRanges: [] }),
    ];
    const { value } = await run(googleFetch("https://sheets.example/read"));
    expect(value).toEqual({ valueRanges: [] });
    expect(sent.length).toBe(2);
  });
});

describe("what a person sees", () => {
  it("is asked to try again when Google did not answer in time, as when it is rate-limiting", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const late = errorResponse(new GoogleApiError(504, "Google did not answer in time."));
    const limited = errorResponse(new GoogleApiError(429, "Quota exceeded"));
    expect(late.status).toBe(503);
    expect(await late.json()).toEqual(await limited.json());
    quiet.mockRestore();
  });
});
