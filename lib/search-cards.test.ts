import { describe, expect, it } from "vitest";
import { searchCards, searchTerm } from "@/lib/search-cards";
import type { Card } from "@/lib/storage";

const card = (company: string, role: string): Card => ({
  id: company,
  company,
  role,
  link: "https://example.com/zebra",
  notes: "zebra",
  status: "Saved",
});

const cards = [card("Acme", "Engineer"), card("Globex", "Designer")];
const found = (text: string) =>
  searchCards(cards, searchTerm(text)).map((c) => c.company);

describe("search", () => {
  it.each(["cm", "ACM", "  acme  ", "gineer"])(
    "matches part of a company or role in any case: %j",
    (text) => {
      expect(found(text)).toEqual(["Acme"]);
    },
  );

  it.each(["", "   ", null, undefined])("matches everything for %j", (text) => {
    expect(searchCards(cards, searchTerm(text))).toEqual(cards);
  });

  it("normalizes text passed to it directly", () => {
    expect(searchCards(cards, "  aCm ")).toEqual([cards[0]]);
    expect(searchCards(cards, "   ")).toEqual(cards);
  });

  it("does not search links or notes, or across the two fields", () => {
    expect(found("zebra")).toEqual([]);
    expect(found("acme engineer")).toEqual([]);
  });
});
