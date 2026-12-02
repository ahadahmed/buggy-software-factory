import { describe, expect, it } from "vitest";
import { hiddenNotice } from "@/lib/hidden-notice";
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
