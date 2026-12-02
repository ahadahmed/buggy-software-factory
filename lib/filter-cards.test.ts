import { describe, expect, it } from "vitest";
import { filterCards, parseFilter, visibleStatuses } from "@/lib/filter-cards";
import { STATUSES, type Card } from "@/lib/storage";

const cards: Card[] = STATUSES.map((status) => ({
  id: status,
  company: status,
  role: "r",
  link: "",
  notes: "",
  status,
}));

describe("parseFilter", () => {
  it.each([
    ["offer", "Offer"],
    ["Offer", "Offer"],
    ["active", "active"],
    ["nonsense", "all"],
    ["", "all"],
    [null, "all"],
  ])("reads %s as %s", (value, filter) => {
    expect(parseFilter(value)).toBe(filter);
  });
});

describe("filtering", () => {
  it("shows everything by default", () => {
    expect(visibleStatuses("all")).toEqual([...STATUSES]);
    expect(filterCards(cards, "all")).toEqual(cards);
  });

  it("shows one status only", () => {
    expect(visibleStatuses("Offer")).toEqual(["Offer"]);
    expect(filterCards(cards, "Offer").map((c) => c.id)).toEqual(["Offer"]);
  });

  it("hides Rejected for the active filter", () => {
    expect(visibleStatuses("active")).not.toContain("Rejected");
    expect(filterCards(cards, "active")).toHaveLength(4);
  });
});
