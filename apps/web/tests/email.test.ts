import { afterEach, describe, expect, it, vi } from "vitest";
import { buildConfirmEmail, buildPhotoDraft, buildRejectEmail, recipientOf, sendMail } from "@/lib/email";
import { parseSettings } from "@/lib/settings";
import { makeClaim, makeCustomer } from "./factories";

const settings = parseSettings([]);
const customer = makeCustomer({ name: "Ann Lee", email: "ann@ait.example", photo_email: "ann@personal.example", pass_code: "PASS123" });
const claim = makeClaim({ date: "2027-01-20", time: "13:15", status: "confirmed" });
const BASE = "https://booth.example";

afterEach(() => vi.unstubAllEnvs());

describe("recipientOf", () => {
  it("prefers the email the customer asked for photos to go to", () => {
    expect(recipientOf(customer)).toBe("ann@personal.example");
  });
  it("falls back to the sign-in email", () => {
    expect(recipientOf(makeCustomer({ photo_email: "", email: "x@example.com" }))).toBe("x@example.com");
  });
});

describe("buildConfirmEmail", () => {
  it("gives the day, the time and the pass link", () => {
    const mail = buildConfirmEmail(settings, customer, claim, BASE);
    expect(mail.to).toBe("ann@personal.example");
    expect(mail.subject).toBe("Your TASA Snap Studio slot is confirmed - Wed 20 Jan 1:15 PM");
    expect(mail.text).toContain("Dear Ann Lee,");
    expect(mail.text).toContain("Wed 20 Jan at 1:15 PM");
    expect(mail.text).toContain("https://booth.example/pass/PASS123");
    expect(mail.text).toContain("more than 10 minutes late");
    expect(mail.text).not.toMatch(/\{\w+\}/); // no placeholder left unfilled
  });
});

describe("buildRejectEmail", () => {
  it("gives the reason and where to upload again", () => {
    const mail = buildRejectEmail(settings, customer, claim, "The amount is 50 ฿, not 100 ฿", BASE);
    expect(mail.subject).toBe("Please upload your TASA Snap Studio payment slip again");
    expect(mail.text).toContain("Reason: The amount is 50 ฿, not 100 ฿");
    expect(mail.text).toContain("held for you for 24 hours");
    expect(mail.text).toContain("https://booth.example/me");
    expect(mail.text).not.toMatch(/\{\w+\}/);
  });
});

describe("buildPhotoDraft", () => {
  it("drafts last time's email with the customer's name in it", () => {
    const draft = buildPhotoDraft(settings, customer, null);
    expect(draft.to).toBe("ann@personal.example");
    expect(draft.subject).toBe("TASA-Snap-Studio - Ann Lee");
    expect(draft.body).toContain("Dear Ann Lee,");
    expect(draft.body).toContain("[GG drive link]"); // left for staff to fill in
  });

  it("puts the Drive folder link in when one was found", () => {
    const draft = buildPhotoDraft(settings, customer, "https://drive.google.com/drive/folders/abc");
    expect(draft.body).toContain("https://drive.google.com/drive/folders/abc");
    expect(draft.body).not.toContain("[GG drive link]");
  });
});

describe("sendMail", () => {
  it("does not send in dry-run mode and says so", async () => {
    vi.stubEnv("EMAIL_DRY_RUN", "1");
    vi.stubEnv("GMAIL_USER", "");
    vi.stubEnv("GMAIL_APP_PASSWORD", "");
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const result = await sendMail({ to: "a@example.com", subject: "Hi", text: "Body" });
    expect(result).toEqual({ sent: false, dryRun: true });
    log.mockRestore();
  });

  it("refuses an address that is not an email", async () => {
    vi.stubEnv("EMAIL_DRY_RUN", "1");
    await expect(sendMail({ to: "not-an-email", subject: "Hi", text: "Body" })).rejects.toThrow(/email address/i);
  });
});
