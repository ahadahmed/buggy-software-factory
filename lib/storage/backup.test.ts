import { describe, expect, it } from "vitest";
import { MAX_BACKUP_BYTES } from "@/lib/card-schema";
import {
  BACKUP_APP,
  backupSizeProblem,
  parseBackup,
  serializeBackup,
} from "./backup";
import { InvalidBackupError } from "./errors";
import { CURRENT_VERSION, MAX_HISTORY, cardFields } from "./stored-data";
import type { Card, CardWithHistory } from "./types";

const card = (overrides: Partial<CardWithHistory> = {}): CardWithHistory => ({
  id: "1",
  company: "Acme",
  role: "Engineer",
  link: "https://example.com/job",
  notes: "",
  status: "Saved",
  history: [],
  ...overrides,
});

// A card as versions before the history wrote it.
const old = (entry: CardWithHistory): Card => cardFields(entry);

const AT = "2026-12-01T09:00:00.000Z";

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

  it("reads back to the same cards, with their history", () => {
    const cards = [
      card(),
      card({
        id: "2",
        status: "Offer",
        followUpDate: "2026-06-14",
        history: [
          { status: "Saved", at: AT },
          { status: "Offer", at: "2026-12-02T10:00:00.000Z" },
        ],
      }),
    ];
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
    ["version 2", file({ version: 2, cards: [old(card())] })],
    [
      "version 2, ignoring a history field it did not write",
      file({ version: 2, cards: [{ ...old(card()), history: [{ status: "Offer", at: AT }] }] }),
    ],
    ["version 1", file({ version: 1, cards: [old(card())] })],
    ["version 0 with a card list", file({ cards: [old(card())] })],
    ["version 0 as a bare array", file([old(card())])],
  ])("upgrades an older backup, with no history: %s", (_, text) => {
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
      "a current card without a history",
      file({ version: CURRENT_VERSION, cards: [old(card())] }),
      /Card 1 in the file is not valid: "history" must be a list/,
    ],
    [
      "a history entry with an unknown status",
      file({ version: CURRENT_VERSION, cards: [card({ history: [{ status: "Ghosted" as "Saved", at: AT }] })] }),
      /Card 1 in the file is not valid: "history" entry 1 needs a status and an ISO time/,
    ],
    [
      "a history entry without a valid time",
      file({ version: CURRENT_VERSION, cards: [card(), card({ id: "2", history: [{ status: "Saved", at: AT }, { status: "Offer", at: "soon" }] })] }),
      /Card 2 in the file is not valid: "history" entry 2 needs a status and an ISO time/,
    ],
    [
      "a history entry that is not an object",
      file({ version: CURRENT_VERSION, cards: [{ ...card(), history: ["Saved"] }] }),
      /"history" entry 1 needs a status and an ISO time/,
    ],
    [
      `a history longer than ${MAX_HISTORY} entries`,
      file({
        version: CURRENT_VERSION,
        cards: [card({ history: Array.from({ length: MAX_HISTORY + 1 }, () => ({ status: "Saved", at: AT })) })],
      }),
      new RegExp(`"history" has more than ${MAX_HISTORY} entries`),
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

describe("backupSizeProblem", () => {
  // Text of exactly this many bytes as a server action sends it.
  const sized = (bytes: number) => "x".repeat(bytes - 2);

  it("accepts a file up to the limit, counted as sent", () => {
    expect(backupSizeProblem(sized(MAX_BACKUP_BYTES))).toBeNull();
  });

  it("refuses a file over the limit, counting escaped quotes and line breaks", () => {
    expect(backupSizeProblem(sized(MAX_BACKUP_BYTES + 1))).toMatch(/too large/);
    // Each quote and line break is sent as two bytes.
    expect(backupSizeProblem('"\n'.repeat(MAX_BACKUP_BYTES / 3))).toMatch(/too large/);
  });

  it("is checked by parseBackup before anything else", () => {
    expect(() => parseBackup(sized(MAX_BACKUP_BYTES + 1))).toThrow(/too large/);
  });
});
