import { describe, expect, it } from "vitest";
import { isOverdue, toIsoDate } from "@/lib/overdue";
import { STATUSES } from "@/lib/storage";

const today = "2026-06-15";

describe("isOverdue", () => {
  it("is true only when the date is before today", () => {
    const status = "Applied";
    expect(isOverdue({ status, followUpDate: "2026-06-14" }, today)).toBe(true);
    expect(isOverdue({ status, followUpDate: today }, today)).toBe(false);
    expect(isOverdue({ status, followUpDate: "2026-06-16" }, today)).toBe(false);
    expect(isOverdue({ status }, today)).toBe(false);
    expect(isOverdue({ status, followUpDate: "" }, today)).toBe(false);
  });

  it("ignores cards in Offer or Rejected", () => {
    const late = STATUSES.filter((status) =>
      isOverdue({ status, followUpDate: "2026-01-01" }, today),
    );
    expect(late).toEqual(["Saved", "Applied", "Interview"]);
  });
});

describe("toIsoDate", () => {
  it("uses the local calendar day", () => {
    expect(toIsoDate(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});
