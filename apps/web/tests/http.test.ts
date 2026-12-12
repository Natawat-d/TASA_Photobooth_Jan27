import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { GoogleApiError } from "@/lib/google";
import { HttpError, errorResponse } from "@/lib/http";
import { SchemaError } from "@/lib/schema";
import { ServiceError } from "@/lib/service";
import { SlipError } from "@/lib/slips";
import { NotFoundError } from "@/lib/store";

async function reply(error: unknown) {
  const res = errorResponse(error);
  return { status: res.status, body: (await res.json()) as { error: string; code: string } };
}

describe("errorResponse", () => {
  it("passes on a refusal with its own status and message", async () => {
    expect(await reply(new HttpError(401, "signed_out", "Please sign in."))).toEqual({
      status: 401,
      body: { error: "Please sign in.", code: "signed_out" },
    });
    expect((await reply(new ServiceError("locked", "Your slot is confirmed.", 409))).status).toBe(409);
  });

  it("answers 413 for a slip that is too large and 400 for one that is not a JPEG", async () => {
    expect((await reply(new SlipError("too_large", "Too large"))).status).toBe(413);
    expect((await reply(new SlipError("not_jpeg", "Not a JPEG"))).status).toBe(400);
  });

  it("answers 404 when a record is not in the sheet", async () => {
    expect((await reply(new NotFoundError("gone"))).status).toBe(404);
  });

  it("names the field when the input is wrong", async () => {
    const parsed = z.object({ name: z.string().min(1, "Please enter your name.") }).safeParse({ name: "" });
    const { status, body } = await reply(parsed.error);
    expect(status).toBe(400);
    expect(body.error).toBe("Please enter your name.");
  });

  it("tells staff plainly when a column was removed from the sheet", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const { status, body } = await reply(new SchemaError('The "Customers" tab is missing the column "email".'));
    expect(status).toBe(500);
    expect(body.error).toContain('missing the column "email"');
    quiet.mockRestore();
  });

  it("asks to try again when Google is rate-limiting", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const { status, body } = await reply(new GoogleApiError(429, "Quota exceeded"));
    expect(status).toBe(503);
    expect(body.error).toMatch(/try again/i);
    quiet.mockRestore();
  });

  it("hides the details of an unexpected failure", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const { status, body } = await reply(new Error("private_key is invalid"));
    expect(status).toBe(500);
    expect(body.error).not.toContain("private_key");
    quiet.mockRestore();
  });
});
