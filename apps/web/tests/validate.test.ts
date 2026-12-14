import { describe, expect, it } from "vitest";
import { detailsInput, orderInput, slotInput } from "@/lib/validate";

const good = {
  name: "  Ann Lee ",
  student_id: "0012345",
  program: "Master's degree",
  photo_email: " Ann@Personal.Example ",
  whatsapp: "0812345678",
  minimal_frames: 1,
  luxury_frames: 0,
  extra_prints: 2,
  notes: "",
  consent: true,
};

describe("detailsInput", () => {
  it("trims text and keeps leading zeros", () => {
    const d = detailsInput.parse(good);
    expect(d.name).toBe("Ann Lee");
    expect(d.photo_email).toBe("ann@personal.example");
    expect(d.student_id).toBe("0012345");
    expect(d.whatsapp).toBe("0812345678");
    expect("consent" in d).toBe(false);
  });

  it("needs a name, a real email and the consent tick", () => {
    expect(detailsInput.safeParse({ ...good, name: " " }).success).toBe(false);
    expect(detailsInput.safeParse({ ...good, photo_email: "ann@" }).success).toBe(false);
    expect(detailsInput.safeParse({ ...good, consent: false }).success).toBe(false);
  });

  it("refuses negative, fractional or absurd quantities", () => {
    expect(detailsInput.safeParse({ ...good, extra_prints: -1 }).success).toBe(false);
    expect(detailsInput.safeParse({ ...good, extra_prints: 1.5 }).success).toBe(false);
    expect(detailsInput.safeParse({ ...good, luxury_frames: 500 }).success).toBe(false);
  });
});

describe("slotInput", () => {
  it("accepts a date and time and normalises the time", () => {
    expect(slotInput.parse({ date: "2027-01-20", time: "8:30" })).toEqual({ date: "2027-01-20", time: "08:30", product: "studio" });
  });
  it("refuses a date that does not exist", () => {
    expect(slotInput.safeParse({ date: "2027-02-30", time: "08:30" }).success).toBe(false);
    expect(slotInput.safeParse({ date: "2027-01-20", time: "25:00" }).success).toBe(false);
  });
});

describe("orderInput", () => {
  it("accepts whole numbers and a note", () => {
    const o = orderInput.parse({ all_prints: 3, free_prints: 1, luxury_frames: 0, minimal_frames: 1, extra_time: 0, external_print: 0, note: " paid cash ", balance_paid: 279 });
    expect(o.note).toBe("paid cash");
    expect(o.balance_paid).toBe(279);
  });
  it("refuses a negative payment", () => {
    expect(orderInput.safeParse({ all_prints: 1, free_prints: 1, luxury_frames: 0, minimal_frames: 0, extra_time: 0, external_print: 0, note: "", balance_paid: -5 }).success).toBe(false);
  });
});

describe("emailInput", () => {
  const base = { customer_id: "C-1", subject: "Photos", body: "Here they are" };

  it("accepts two addresses and tidies them", async () => {
    const { emailInput } = await import("@/lib/validate");
    expect(emailInput.parse({ ...base, to: " Ann@Personal.example ; ann@ait.example" }).to).toBe(
      "ann@personal.example, ann@ait.example",
    );
  });

  it("refuses a list with a broken address, and says which one", async () => {
    const { emailInput } = await import("@/lib/validate");
    const result = emailInput.safeParse({ ...base, to: "ann@personal.example, ann@" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toContain('"ann@" is not an email address');
  });
});
