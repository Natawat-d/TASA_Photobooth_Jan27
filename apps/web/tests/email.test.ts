import { afterEach, describe, expect, it, vi } from "vitest";
import { buildConfirmEmail, buildPhotoDraft, buildRejectEmail, buildReminderEmail, parseRecipients, recipientsOf, sendMail } from "@/lib/email";
import { parseSettings } from "@/lib/settings";
import { makeClaim, makeCustomer } from "./factories";

const settings = parseSettings([]);
const customer = makeCustomer({ name: "Ann Lee", email: "ann@ait.example", photo_email: "ann@personal.example", pass_code: "PASS123" });
const claim = makeClaim({ date: "2027-01-20", time: "13:15", status: "confirmed" });
const BASE = "https://booth.example";

afterEach(() => vi.unstubAllEnvs());

describe("recipientsOf", () => {
  it("sends to the photo email and to the sign-in email, so one mistyped address is not the only copy", () => {
    expect(recipientsOf(customer)).toEqual(["ann@personal.example", "ann@ait.example"]);
  });
  it("lists an address once when both are the same", () => {
    expect(recipientsOf(makeCustomer({ photo_email: "X@Example.com ", email: "x@example.com" }))).toEqual(["x@example.com"]);
  });
  it("uses the sign-in email alone when no photo email was given", () => {
    expect(recipientsOf(makeCustomer({ photo_email: "", email: "x@example.com" }))).toEqual(["x@example.com"]);
  });
  it("uses the photo email alone for a walk-in with no account", () => {
    expect(recipientsOf(makeCustomer({ photo_email: "walk@in.example", email: "" }))).toEqual(["walk@in.example"]);
  });
  it("leaves out something that is not an email address", () => {
    expect(recipientsOf(makeCustomer({ photo_email: "not an email", email: "x@example.com" }))).toEqual(["x@example.com"]);
  });
});

describe("parseRecipients", () => {
  it("reads addresses separated by commas, semicolons or spaces", () => {
    expect(parseRecipients(" a@example.com, B@example.com;c@example.com  d@example.com ")).toEqual([
      "a@example.com",
      "b@example.com",
      "c@example.com",
      "d@example.com",
    ]);
  });
  it("refuses a list with something that is not an email address in it", () => {
    expect(() => parseRecipients("a@example.com, nope")).toThrow(/"nope" is not an email address/);
  });
  it("refuses an empty list", () => {
    expect(() => parseRecipients("  ,  ")).toThrow(/email address/i);
  });
  it("refuses more than five addresses", () => {
    expect(() => parseRecipients("a@x.co b@x.co c@x.co d@x.co e@x.co f@x.co")).toThrow(/at most 5/);
  });
});

describe("buildConfirmEmail", () => {
  it("gives the day, the time and the pass link", () => {
    const mail = buildConfirmEmail(settings, customer, claim, BASE);
    expect(mail.to).toBe("ann@personal.example, ann@ait.example");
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
    expect(mail.to).toBe("ann@personal.example, ann@ait.example");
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
    expect(draft.to).toBe("ann@personal.example, ann@ait.example");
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

  it("accepts two addresses", async () => {
    vi.stubEnv("EMAIL_DRY_RUN", "1");
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const result = await sendMail({ to: "a@example.com, b@example.com", subject: "Hi", text: "Body" });
    expect(result).toEqual({ sent: false, dryRun: true });
    expect(log.mock.calls[0][0]).toContain("to a@example.com, b@example.com");
    log.mockRestore();
  });

  it("refuses an address that is not an email", async () => {
    vi.stubEnv("EMAIL_DRY_RUN", "1");
    await expect(sendMail({ to: "not-an-email", subject: "Hi", text: "Body" })).rejects.toThrow(/email address/i);
  });
});

describe("isEmail", () => {
  it.each(["ann@example.com", "o'brien+photos@mail.example.co.th", "st000000@ait.example"])("accepts %s", async (address) => {
    const { isEmail } = await import("@/lib/email");
    expect(isEmail(address)).toBe(true);
  });

  // Characters that mean something special to mail software (quoting, comments, groups, routes).
  it.each(['"a b"@example.com', "ann(comment)@example.com", "ann@example.com(x)", "a:b@example.com", "[ann]@example.com", "ann\\@example.com", "ann@exa mple.com", "ann@example", "@example.com", "ann@"])(
    "refuses %s",
    async (address) => {
      const { isEmail } = await import("@/lib/email");
      expect(isEmail(address)).toBe(false);
    },
  );
});

describe("buildReminderEmail", () => {
  it("names the slot, how long is left, and links to the pass", () => {
    const mail = buildReminderEmail(settings, customer, claim, BASE, 31);
    expect(mail.to).toBe("ann@personal.example, ann@ait.example");
    expect(mail.subject).toBe("Reminder: your TASA Snap Studio slot is today at 1:15 PM");
    expect(mail.text).toContain("Dear Ann Lee,");
    expect(mail.text).toContain("Wed 20 Jan at 1:15 PM, in about 30 minutes.");
    expect(mail.text).toContain("https://booth.example/pass/PASS123");
    expect(mail.text).toContain("more than 10 minutes late");
  });
  it("rounds the minutes to the nearest five, and never says zero", () => {
    expect(buildReminderEmail(settings, customer, claim, BASE, 43).text).toContain("about 45 minutes");
    expect(buildReminderEmail(settings, customer, claim, BASE, 38).text).toContain("about 40 minutes");
    expect(buildReminderEmail(settings, customer, claim, BASE, 2).text).toContain("about 5 minutes");
  });
  it("uses the wording from Settings", () => {
    const own = parseSettings([
      { key: "email_reminder_subject", value: "See you at {time}, {name}" },
      { key: "email_reminder_body", value: "{day} {time} / {minutes} / {pass_link} / {late_minutes}" },
    ]);
    const mail = buildReminderEmail(own, customer, claim, BASE, 30);
    expect(mail.subject).toBe("See you at 1:15 PM, Ann Lee");
    expect(mail.text).toBe("Wed 20 Jan 1:15 PM / 30 / https://booth.example/pass/PASS123 / 10");
  });
});
