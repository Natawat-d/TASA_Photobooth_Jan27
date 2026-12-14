import { describe, expect, it } from "vitest";
import { SchemaError, testTabsToDrop } from "@/lib/schema";

describe("testTabsToDrop", () => {
  const titles = ["Sheet1", "Settings", "Customers", "Queue", "test_Settings", "test_Customers", "test_Slips", "test_Choices", "test_Queue", "test_Stations", "test_notes", "My test_Slots"];

  it("picks only this app's tabs that carry the prefix", () => {
    expect(testTabsToDrop(titles, "test_")).toEqual(["test_Settings", "test_Customers", "test_Slips", "test_Choices", "test_Queue", "test_Stations"]);
  });

  it("never picks a real tab or a tab someone else made", () => {
    const picked = testTabsToDrop(titles, "test_");
    for (const keep of ["Sheet1", "Settings", "Customers", "Queue", "test_notes", "My test_Slots"]) expect(picked).not.toContain(keep);
  });

  it.each(["", "   "])("refuses when the prefix is %j, because that would be the real tabs", (prefix) => {
    expect(() => testTabsToDrop(titles, prefix)).toThrow(SchemaError);
  });
});
