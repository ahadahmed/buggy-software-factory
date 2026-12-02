import { describe, expect, it } from "vitest";
import { BACKUP_APP, parseBackup, serializeBackup } from "./backup";
import { InvalidBackupError } from "./errors";
import { CURRENT_VERSION } from "./stored-data";
import type { Card } from "./types";

const card = (overrides: Partial<Card> = {}): Card => ({
  id: "1",
  company: "Acme",
  role: "Engineer",
  link: "https://example.com/job",
  notes: "",
  status: "Saved",
  ...overrides,
});

const file = (value: unknown) => JSON.stringify(value);

describe("serializeBackup", () => {
  it("writes the app name, the current version and every entry", () => {
    const entries = [card(), { id: "bad" }];
    expect(JSON.parse(serializeBackup(entries))).toEqual({
      app: BACKUP_APP,
      version: CURRENT_VERSION,
      cards: entries,
    });
  });

  it("reads back to the same cards", () => {
    const cards = [card(), card({ id: "2", followUpDate: "2026-06-14" })];
    expect(parseBackup(serializeBackup(cards)).cards).toEqual(cards);
  });
});

describe("parseBackup", () => {
  it("keeps fields it does not know about", () => {
    const extra = { ...card(), salary: "100" };
    expect(parseBackup(serializeBackup([extra])).cards).toEqual([extra]);
  });

  it("accepts an empty card list", () => {
    expect(parseBackup(serializeBackup([])).cards).toEqual([]);
  });

  it.each([
    ["version 1", file({ version: 1, cards: [card()] })],
    ["version 0 with a card list", file({ cards: [card()] })],
    ["version 0 as a bare array", file([card()])],
  ])("upgrades an older backup: %s", (_, text) => {
    expect(parseBackup(text)).toEqual({
      version: CURRENT_VERSION,
      cards: [card()],
    });
  });

  // Each of these must be refused whole, with a reason the user can act on.
  it.each([
    ["empty text", "", /not valid JSON/],
    ["text that is not JSON", "hello", /not valid JSON/],
    [
      "a file cut off part way",
      serializeBackup([card(), card({ id: "2" })]).slice(0, 60),
      /not valid JSON/,
    ],
    ["null", "null", /no list of cards/],
    ["a number", "5", /no list of cards/],
    ["a string", '"cards"', /no list of cards/],
    ["an object with no cards", file({ version: 2 }), /no list of cards/],
    ["cards that are not a list", file({ version: 2, cards: {} }), /no list of cards/],
    ["a version that is text", file({ version: "2", cards: [] }), /no list of cards/],
    ["a fractional version", file({ version: 1.5, cards: [] }), /no list of cards/],
    ["a negative version", file({ version: -1, cards: [] }), /no list of cards/],
    ["another app's file", file({ app: "other", version: 2, cards: [] }), /different app/],
    [
      "a newer version",
      file({ app: BACKUP_APP, version: CURRENT_VERSION + 1, cards: [card()] }),
      new RegExp(
        `newer version of this app \\(version ${CURRENT_VERSION + 1}\\)`,
      ),
    ],
    [
      "one card with an unknown status",
      file({ version: 2, cards: [card(), { ...card({ id: "2" }), status: "Ghosted" }] }),
      /Card 2 in the file is not valid: "status" must be one of Saved, Applied/,
    ],
    [
      "one card with no company",
      file({ version: 2, cards: [{ ...card(), company: undefined }] }),
      /Card 1 in the file is not valid: "company" is missing or not text/,
    ],
    [
      "a follow-up date that is not text",
      file({ version: 2, cards: [{ ...card(), followUpDate: 5 }] }),
      /"followUpDate" must be text/,
    ],
    [
      "null instead of a card",
      file({ version: 2, cards: [card(), null] }),
      /Card 2 in the file is not valid: it is not an object/,
    ],
    [
      "two cards with the same id",
      file({ version: 2, cards: [card(), card({ company: "Globex" })] }),
      /Cards 1 and 2 in the file share the id "1"/,
    ],
  ])("refuses %s", (_, text, reason) => {
    expect(() => parseBackup(text)).toThrow(InvalidBackupError);
    expect(() => parseBackup(text)).toThrow(reason);
  });
});
