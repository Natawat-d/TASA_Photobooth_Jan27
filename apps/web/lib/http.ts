import { ZodError } from "zod";
import { GoogleApiError } from "./google";
import { SchemaError } from "./schema";
import { ServiceError } from "./service";
import { SlipError } from "./slips";
import { NotFoundError, withWriteNote, writeToken, wroteHere } from "./store";
import { noteCookie, noteOfRequest } from "./writeNote";

/** A refusal with the status and message the caller should see. */
export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

const json = (status: number, code: string, error: string) => Response.json({ error, code }, { status });

/** Turns anything thrown in a route into a reply a person can read. */
export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) return json(error.status, error.code, error.message);
  if (error instanceof ServiceError) return json(error.status, error.code, error.message);
  if (error instanceof SlipError) return json(error.code === "too_large" ? 413 : 400, error.code, error.message);
  if (error instanceof NotFoundError) return json(404, "not_found", error.message);
  if (error instanceof ZodError) {
    return json(400, "invalid", error.issues[0]?.message ?? "Some of the information is not valid.");
  }
  if (error instanceof SchemaError) {
    console.error(error);
    return json(500, "sheet_changed", error.message);
  }
  // 429: Google is rate-limiting, even after the retries. 504: Google did not answer in time.
  if (error instanceof GoogleApiError && (error.status === 429 || error.status === 504)) {
    console.error(error);
    return json(503, "busy", "The system is busy right now. Please try again in a few seconds.");
  }
  console.error(error);
  return json(500, "error", "Something went wrong on our side. Please try again.");
}

/**
 * Wraps a route handler so every failure becomes a JSON reply. It also passes on the note
 * of a recent write: the one the request carries is honoured by every read the handler
 * makes, and when the handler wrote to the sheet the reply carries a new one.
 */
export function route<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    const request = args[0] instanceof Request ? args[0] : null;
    const { response, wrote } = await withWriteNote(noteOfRequest(request?.headers.get("cookie")), async () => {
      let response: Response;
      try {
        response = await handler(...args);
      } catch (error) {
        response = errorResponse(error);
      }
      return { response, wrote: wroteHere() };
    });
    // Only the request that wrote gets the note: handed to everyone being answered at that
    // moment, it would let anybody collect notes, and each note can cost other servers a read.
    if (!wrote) return response;
    const cookie = noteCookie(writeToken(), !request || new URL(request.url).protocol === "https:");
    return cookie ? withCookie(response, cookie) : response;
  };
}

function withCookie(response: Response, cookie: string): Response {
  try {
    response.headers.append("Set-Cookie", cookie);
    return response;
  } catch {
    // A redirect's headers cannot be changed: send the same reply again with the cookie added.
    const headers = new Headers(response.headers);
    headers.append("Set-Cookie", cookie);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
}

/** Reads a JSON body, or refuses with 400. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, "invalid", "The request could not be read.");
  }
}
