import { describe, expect, it } from "vitest";
import { hiddenImportNotice, hiddenNotice } from "@/lib/hidden-notice";
import type { Card } from "@/lib/storage";

const card: Card = {
  id: "1",
  company: "Acme",
  role: "Engineer",
  link: "",
  notes: "",
  status: "Saved",
};

describe("hiddenNotice", () => {
  it.each([
    [["Saved"], "", ""],
    [["Saved"], "engi", ""],
    [["Offer"], "", "Acme was added to Saved, which this filter hides."],
    [["Saved"], "zzz", "Acme was added to Saved, but the search hides it."],
    [
      ["Offer"],
      "zzz",
      "Acme was added to Saved, which this filter hides. The search hides it too.",
    ],
  ] as const)("with columns %j and search %j", (statuses, term, text) => {
    expect(hiddenNotice(card, statuses, term)).toBe(text);
  });

  it.each([
    [["Saved"], "engi", ""],
    [["Saved"], "zzz", "Changes to Acme were saved, but the search hides it."],
    [
      ["Offer"],
      "",
      "Changes to Acme were saved. It is in Saved, which this filter hides.",
    ],
    [
      ["Offer"],
      "zzz",
      "Changes to Acme were saved. It is in Saved, which this filter hides. The search hides it too.",
    ],
  ] as const)(
    "words an edit with columns %j and search %j",
    (statuses, term, text) => {
      expect(hiddenNotice(card, statuses, term, true)).toBe(text);
    },
  );
});

describe("hiddenImportNotice", () => {
  const offer = { company: "Globex", role: "Designer", status: "Offer" } as const;
  const all = ["Saved", "Offer"] as const;

  it.each([
    [[card, offer], all, "", ""],
    [[card, offer], ["Saved"], "", "1 of the 2 imported cards is hidden by the filter."],
    [[card, offer], all, "zzz", "2 of the 2 imported cards are hidden by the search."],
    [[card, offer], ["Offer"], "acme", "2 of the 2 imported cards are hidden by the filter and search."],
    [[card], ["Offer"], "", "The imported card is hidden by the filter."],
  ] as const)("for %j with columns %j and search %j", (cards, statuses, term, text) => {
    expect(hiddenImportNotice(cards, statuses, term)).toBe(text);
  });
});
