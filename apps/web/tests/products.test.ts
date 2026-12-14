import { describe, expect, it } from "vitest";
import {
  PRODUCTS,
  depositWords,
  includedPrintsFor,
  pricesFor,
  productInfo,
  productOf,
  productsOnOffer,
  readProduct,
  sessionChangeNote,
  sessionMoveNote,
  sessionTag,
  shootMinutesFor,
  staffSessionChoice,
  studentSessionChoice,
} from "@/lib/products";
import { SETTING_DEFS, parseSettings, upgradedDefault } from "@/lib/settings";
import { SEED_BLOCKS, SLOT_MINUTES, seedTimes } from "@/lib/slotGrid";
import { slotInput } from "@/lib/validate";

const settings = (rows: Record<string, string> = {}) =>
  parseSettings(Object.entries(rows).map(([key, value]) => ({ key, value })));

describe("the two products", () => {
  it("are the studio session and the outdoor session", () => {
    expect([...PRODUCTS]).toEqual(["studio", "outdoor"]);
  });

  it("reads a blank product cell as the studio session, so rows from before stay as they were", () => {
    expect(productOf("")).toBe("studio");
    expect(productOf(undefined)).toBe("studio");
    expect(productOf(" Studio ")).toBe("studio");
  });

  it("reads outdoor however a person typed it", () => {
    expect(productOf("outdoor")).toBe("outdoor");
    expect(productOf(" Outdoor")).toBe("outdoor");
    expect(productOf("OUTDOOR")).toBe("outdoor");
  });

  it("does not guess at a word it does not know: a slot row with one is left out", () => {
    expect(readProduct("garden")).toBeNull();
    expect(readProduct("")).toBe("studio");
    expect(readProduct("Outdoor")).toBe("outdoor");
    // A booking is never dropped for it: it counts as the studio session.
    expect(productOf("garden")).toBe("studio");
  });
});

describe("what each product costs", () => {
  it("takes the studio session from the package settings the sheet already has", () => {
    const info = productInfo(settings({ package_price: "299", deposit_amount: "150", package_description: "Ten minutes in the studio" }), "studio");
    expect(info).toEqual({ id: "studio", name: "Studio session", short: "Studio", description: "Ten minutes in the studio", price: 299, deposit: 150, open: true });
  });

  it("takes the outdoor session from its own settings", () => {
    const info = productInfo(
      settings({ outdoor_open: "yes", outdoor_price: "450", outdoor_deposit: "200", outdoor_description: "On the lawn" }),
      "outdoor",
    );
    expect(info).toEqual({ id: "outdoor", name: "Outdoor session", short: "Outdoor", description: "On the lawn", price: 450, deposit: 200, open: true });
  });

  it("keeps the outdoor session closed until the team opens it", () => {
    expect(productInfo(settings(), "outdoor").open).toBe(false);
    expect(productsOnOffer(settings()).map((p) => p.id)).toEqual(["studio"]);
    expect(productsOnOffer(settings({ outdoor_open: "yes" })).map((p) => p.id)).toEqual(["studio", "outdoor"]);
  });

  it("works out a balance with the product's own price and deposit", () => {
    const s = settings({ package_price: "299", deposit_amount: "150", outdoor_price: "450", outdoor_deposit: "200", price_extra_print: "40" });
    expect(pricesFor(s, "studio")).toMatchObject({ package_price: 299, deposit_amount: 150, price_extra_print: 40, package_label: "Package" });
    expect(pricesFor(s, "outdoor")).toMatchObject({ package_price: 450, deposit_amount: 200, price_extra_print: 40, package_label: "Outdoor package" });
  });

  it("says the deposit as one amount when both products ask the same, and as two when they differ", () => {
    const same = productsOnOffer(settings({ deposit_amount: "150", outdoor_open: "yes", outdoor_deposit: "150" }));
    const differ = productsOnOffer(settings({ deposit_amount: "150", outdoor_open: "yes", outdoor_deposit: "200" }));
    expect(depositWords(same)).toBe("150 ฿");
    expect(depositWords(differ)).toBe("150 ฿ (studio) or 200 ฿ (outdoor)");
    expect(depositWords(productsOnOffer(settings({ deposit_amount: "150" })))).toBe("150 ฿");
  });

  it("has a row in the Settings tab for each outdoor setting", () => {
    const keys = SETTING_DEFS.map((d) => d.key);
    for (const key of ["outdoor_open", "outdoor_price", "outdoor_deposit", "outdoor_description"]) expect(keys).toContain(key);
  });
});

describe("the words after a slot time on the staff screens", () => {
  it("name the outdoor session and say nothing for the studio, the usual case", () => {
    expect(sessionTag("outdoor")).toBe(" · outdoor");
    expect(sessionTag("studio")).toBe("");
    expect(sessionTag(undefined)).toBe("");
  });
});

describe("moving a paid booking to the other session", () => {
  const differ = settings({ deposit_amount: "150", outdoor_deposit: "200" });

  it("says nothing when the session stays the same or both deposits are the same", () => {
    expect(sessionMoveNote(differ, "studio", "studio")).toBe("");
    expect(sessionMoveNote(settings({ deposit_amount: "150", outdoor_deposit: "150" }), "studio", "outdoor")).toBe("");
  });

  it("tells staff what was paid, what the site will count as paid, and the difference to settle", () => {
    expect(sessionMoveNote(differ, "studio", "outdoor")).toBe(
      "They paid the studio deposit, 150 ฿. After this move the site counts the outdoor deposit, 200 ฿, as paid. Settle the 50 ฿ difference with them yourself.",
    );
    expect(sessionMoveNote(differ, "outdoor", "studio")).toBe(
      "They paid the outdoor deposit, 200 ฿. After this move the site counts the studio deposit, 150 ฿, as paid. Settle the 50 ฿ difference with them yourself.",
    );
  });
});

describe("what a session is like on the day", () => {
  it("counts a studio shoot as 10 minutes and an outdoor one as 20, unless the team says otherwise", () => {
    expect(shootMinutesFor(settings(), "studio")).toBe(10);
    expect(shootMinutesFor(settings(), "outdoor")).toBe(20);
    const own = settings({ shoot_minutes: "15", outdoor_shoot_minutes: "30" });
    expect(shootMinutesFor(own, "studio")).toBe(15);
    expect(shootMinutesFor(own, "outdoor")).toBe(30);
  });

  it("includes one printed photo in the studio package and none in the outdoor session", () => {
    expect(includedPrintsFor(settings(), "studio")).toBe(1);
    expect(includedPrintsFor(settings(), "outdoor")).toBe(0);
    expect(includedPrintsFor(settings({ included_prints: "2", outdoor_included_prints: "1" }), "studio")).toBe(2);
    expect(includedPrintsFor(settings({ included_prints: "2", outdoor_included_prints: "1" }), "outdoor")).toBe(1);
  });

  it("has a row in the Settings tab for both outdoor numbers", () => {
    const keys = SETTING_DEFS.map((d) => d.key);
    expect(keys).toContain("outdoor_shoot_minutes");
    expect(keys).toContain("outdoor_included_prints");
  });
});

describe("the session a slot box shows", () => {
  it("keeps staff on the customer's own session when it has no free slot left, and says it is full", () => {
    // Before: the box quietly showed studio times, and one press moved an outdoor customer into the studio.
    expect(staffSessionChoice("outdoor", ["studio"])).toEqual({ product: "outdoor", options: ["studio", "outdoor"], full: true });
    expect(staffSessionChoice("studio", ["outdoor"])).toEqual({ product: "studio", options: ["studio", "outdoor"], full: true });
  });

  it("offers staff the sessions that have a free slot", () => {
    expect(staffSessionChoice("studio", ["studio", "outdoor"])).toEqual({ product: "studio", options: ["studio", "outdoor"], full: false });
    expect(staffSessionChoice("outdoor", ["outdoor", "studio"])).toEqual({ product: "outdoor", options: ["studio", "outdoor"], full: false });
    expect(staffSessionChoice("studio", ["studio"])).toEqual({ product: "studio", options: ["studio"], full: false });
    expect(staffSessionChoice("studio", [])).toEqual({ product: "studio", options: ["studio"], full: true });
  });

  it("keeps the customer's own session in the list after staff chose the other one, so they can go back", () => {
    // Outdoor is full and staff chose Studio on purpose: the Session field must still be there.
    expect(staffSessionChoice("studio", ["studio"], "outdoor")).toEqual({ product: "studio", options: ["studio", "outdoor"], full: false });
    expect(staffSessionChoice("outdoor", ["studio"], "outdoor")).toEqual({ product: "outdoor", options: ["studio", "outdoor"], full: true });
  });

  it("shows a student the session they chose while it is on offer", () => {
    expect(studentSessionChoice("outdoor", ["studio", "outdoor"])).toEqual({ product: "outdoor", switched: false });
    expect(studentSessionChoice("studio", ["studio"])).toEqual({ product: "studio", switched: false });
  });

  it("says so when the session a student chose is no longer on offer and the page shows another", () => {
    expect(studentSessionChoice("outdoor", ["studio"])).toEqual({ product: "studio", switched: true });
    expect(studentSessionChoice("studio", [])).toEqual({ product: null, switched: false });
  });
});

describe("moving a booking to the other session", () => {
  const prices = settings({ package_price: "299", outdoor_price: "599" });

  it("tells staff which session they are moving the customer to, with both prices", () => {
    expect(sessionChangeNote(prices, "outdoor", "studio")).toBe(
      "This moves them from the outdoor session (599 ฿) to the studio session (299 ฿). Their price and their pass change with it.",
    );
    expect(sessionChangeNote(prices, "studio", "outdoor")).toBe(
      "This moves them from the studio session (299 ฿) to the outdoor session (599 ฿). Their price and their pass change with it.",
    );
  });

  it("says nothing while the session stays the same", () => {
    expect(sessionChangeNote(prices, "outdoor", "outdoor")).toBe("");
    expect(sessionChangeNote(prices, "studio", "studio")).toBe("");
  });
});

describe("the slot times the set-up script writes", () => {
  it("are 20 minutes apart", () => {
    expect(SLOT_MINUTES).toBe(20);
    expect(seedTimes([["08:30", "09:30"]], 20)).toEqual(["08:30", "08:50", "09:10"]);
  });

  it("never start a slot that would run past the end of its block", () => {
    expect(seedTimes([["08:30", "09:20"]], 20)).toEqual(["08:30", "08:50"]);
    expect(seedTimes([["16:40", "17:20"]], 20)).toEqual(["16:40", "17:00"]);
  });

  it("cover a morning and an afternoon with a lunch break", () => {
    const times = seedTimes(SEED_BLOCKS, SLOT_MINUTES);
    expect(times[0]).toBe("08:30");
    expect(times).toContain("11:30");
    expect(times).not.toContain("11:50");
    expect(times).not.toContain("12:30");
    expect(times).toContain("13:00");
    expect(times[times.length - 1]).toBe("17:00");
    expect(times.length).toBe(23);
    expect(new Set(times).size).toBe(times.length);
  });
});

describe("the slot a request names", () => {
  it("means the studio session when no product is sent, as before", () => {
    expect(slotInput.parse({ date: "2027-01-20", time: "08:30" })).toEqual({ date: "2027-01-20", time: "08:30", product: "studio" });
  });

  it("accepts the outdoor session", () => {
    expect(slotInput.parse({ date: "2027-01-20", time: "08:30", product: "outdoor" }).product).toBe("outdoor");
  });

  it("refuses a product that does not exist", () => {
    expect(slotInput.safeParse({ date: "2027-01-20", time: "08:30", product: "garden" }).success).toBe(false);
  });
});

describe("a default text the site has since improved", () => {
  const old = "Dear {name},\n\nWe have received your deposit. Your slot is confirmed:\n\n{day} at {time}\n\nPlease show your pass at the booth:\n{pass_link}\n\nIf you arrive more than {late_minutes} minutes late, your slot may be given to someone else.\n\nSee you there,\nTASA Snap Studio Team";

  it("is replaced by the new default while nobody has changed it", () => {
    const next = upgradedDefault("email_confirm_body", old);
    expect(next).toContain("{product}");
    expect(next).toBe(SETTING_DEFS.find((d) => d.key === "email_confirm_body")!.value);
  });

  it("is left alone once the team has written their own", () => {
    expect(upgradedDefault("email_confirm_body", old + "\nP.S. Bring your gown.")).toBeNull();
    expect(upgradedDefault("email_confirm_body", SETTING_DEFS.find((d) => d.key === "email_confirm_body")!.value)).toBeNull();
    expect(upgradedDefault("package_price", "299")).toBeNull();
  });

  it("covers the three emails that name the slot", () => {
    for (const key of ["email_confirm_body", "email_reject_body", "email_reminder_body"] as const) {
      expect(SETTING_DEFS.find((d) => d.key === key)!.value).toContain("{product}");
    }
  });
});
