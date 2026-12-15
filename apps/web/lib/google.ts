import { JWT } from "google-auth-library";
import { requireEnv } from "./env";

const SCOPES = [
  "https://www.googleapis.com/auth/spreadsheets",
  // Read the photos folder, and make a folder in it for each customer at check-in.
  "https://www.googleapis.com/auth/drive",
];

let jwt: JWT | null = null;

function client(): JWT {
  if (jwt) return jwt;
  const json = Buffer.from(requireEnv("GOOGLE_SERVICE_ACCOUNT_BASE64"), "base64").toString("utf8");
  const creds = JSON.parse(json) as { client_email: string; private_key: string };
  jwt = new JWT({ email: creds.client_email, key: creds.private_key, scopes: SCOPES });
  return jwt;
}

export class GoogleApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "GoogleApiError";
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * How long to wait before each retry. Google's limit on reads refills at about one request
 * a second, so a request that waits a little usually goes through.
 */
export const RETRY_WAITS_MS = [1_000, 2_000, 4_000, 6_000] as const;
/** Each wait is moved by up to this share either way, so retries do not all arrive together. */
const JITTER = 0.3;
/** How long Google is given to answer one request. */
export const REQUEST_TIMEOUT_MS = 20_000;

/** The wait before retry number `attempt` (0 is the first retry). `random` returns 0 to 1. */
export function retryWaitMs(attempt: number, random: () => number = Math.random): number {
  const nominal = RETRY_WAITS_MS[Math.min(attempt, RETRY_WAITS_MS.length - 1)];
  return Math.round(nominal * (1 - JITTER + 2 * JITTER * random()));
}

/**
 * Whether a failed request may be sent again; `attempt` counts the retries already made.
 * A rate-limit reply (429) means the request was not applied, so any method may be repeated.
 * A failure on Google's side (5xx, or no answer in time) may have been applied all the same,
 * so only a read is repeated: a row must never be appended twice.
 */
export function shouldRetry(method: string, status: number, attempt: number): boolean {
  if (attempt >= RETRY_WAITS_MS.length) return false;
  if (status === 429) return true;
  return method.toUpperCase() === "GET" && status >= 500;
}

/** Runs `send`, and runs it again after a wait for as long as `shouldRetry` allows. */
export async function withRetry<T>(
  method: string,
  send: () => Promise<T>,
  opts: { sleep?: (ms: number) => Promise<unknown>; random?: () => number } = {},
): Promise<T> {
  const wait = opts.sleep ?? sleep;
  for (let attempt = 0; ; attempt++) {
    try {
      return await send();
    } catch (error) {
      if (!(error instanceof GoogleApiError) || !shouldRetry(method, error.status, attempt)) throw error;
      await wait(retryWaitMs(attempt, opts.random));
    }
  }
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

const isTimeout = (error: unknown): boolean => {
  const name = (error as { name?: unknown } | null)?.name;
  return name === "TimeoutError" || name === "AbortError";
};

/**
 * Sends one request and returns the JSON reply. A failure reply becomes a GoogleApiError with
 * its status; no answer within `timeoutMs` becomes a GoogleApiError with status 504.
 */
export async function sendOnce(
  fetcher: Fetcher,
  url: string,
  init: { method: string; body?: string; token: string },
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<unknown> {
  let ok: boolean;
  let status: number;
  let text: string;
  try {
    const res = await fetcher(url, {
      method: init.method,
      body: init.body,
      headers: {
        Authorization: `Bearer ${init.token}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    ok = res.ok;
    status = res.status;
    text = await res.text();
  } catch (error) {
    if (isTimeout(error)) {
      throw new GoogleApiError(504, `Google did not answer within ${Math.round(timeoutMs / 1000)} seconds.`);
    }
    throw error;
  }
  let data: { error?: { message?: string } } = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    // a non-JSON reply is reported by status below
  }
  if (ok) return data;
  throw new GoogleApiError(status, data.error?.message ?? `Google API error ${status}`);
}

/**
 * Calls a Google API as the service account and returns the JSON reply.
 * A rate-limit reply (429) is retried up to four times, because the request was not applied.
 * A read is also retried after a failure on Google's side or a timeout. A write is not, so a
 * row is never appended twice; a write that got no answer in time fails with status 504.
 */
export async function googleFetch(url: string, init?: { method?: string; body?: string }): Promise<unknown> {
  const method = init?.method ?? "GET";
  return withRetry(method, async () => {
    const { token } = await client().getAccessToken();
    return sendOnce((u, i) => fetch(u, i), url, { method, body: init?.body, token: token ?? "" });
  });
}
