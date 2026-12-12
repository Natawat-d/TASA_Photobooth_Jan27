import { JWT } from "google-auth-library";
import { requireEnv } from "./env";

const SCOPES = [
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/drive.readonly",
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

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Calls a Google API as the service account and returns the JSON reply.
 * A rate-limit reply (429) is retried, because the request was not applied. Other
 * failures of a write are not retried, so a row is never appended twice.
 */
export async function googleFetch(url: string, init?: { method?: string; body?: string }): Promise<unknown> {
  const method = init?.method ?? "GET";
  const delays = [700, 1800];
  for (let attempt = 0; ; attempt++) {
    const { token } = await client().getAccessToken();
    const res = await fetch(url, {
      method,
      body: init?.body,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
      },
      cache: "no-store",
    });
    const text = await res.text();
    let data: { error?: { message?: string } } = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      // a non-JSON reply is reported by status below
    }
    if (res.ok) return data;
    const retryable = res.status === 429 || (method === "GET" && res.status >= 500);
    if (retryable && attempt < delays.length) {
      await sleep(delays[attempt]);
      continue;
    }
    throw new GoogleApiError(res.status, data.error?.message ?? `Google API error ${res.status}`);
  }
}
