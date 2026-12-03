import { describe, expect, it } from "vitest";
import { MAX_CARDS, MAX_CSV_BYTES } from "@/lib/card-schema";
import { toCsv } from "@/lib/csv";
import { csvSizeProblem, parseCsv } from "@/lib/csv-import";
import { InvalidCsvError } from "@/lib/storage/errors";
import type { Card, NewCard } from "@/lib/storage/types";

const HEADER = "Company,Role,Status,Link,Notes,Follow-up date";
const csv = (...rows: string[]) => [HEADER, ...rows, ""].join("\r\n");

const card = (fields: Partial<NewCard> = {}): NewCard => ({
  company: "Acme",
  role: "Engineer",
  link: "",
  notes: "",
  status: "Saved",
  ...fields,
});
const stored = (fields: Partial<NewCard>, index: number): Card => ({
  id: String(index),
  ...card(fields),
});

function refusal(text: string): string {
  try {
    parseCsv(text);
  } catch (error) {
    expect(error).toBeInstanceOf(InvalidCsvError);
    return (error as Error).message;
  }
  throw new Error("The file was accepted.");
}

describe("reading the app's own export", () => {
  const cards: Partial<NewCard>[] = [
    {},
    { company: "Acme, Inc.", role: 'The "best" role', status: "Applied" },
    { notes: "one\ntwo\r\nthree\rfour,five", status: "Interview" },
    { link: "https://example.com/a,b", followUpDate: "2026-06-14", status: "Offer" },
    { company: "=1+1", role: "+44", notes: "-minus", status: "Rejected" },
    { company: "@home", role: "'quoted'", notes: "\tindented" },
    { notes: "\rstarts with a return" },
    { notes: '=HYPERLINK("x","y")' },
    { notes: "  spaces kept  " },
    { company: "Zürich 東京", notes: "ends with a quote\"" },
  ];

  it("gives the same cards apart from ids, with or without a byte order mark", () => {
    const text = toCsv(cards.map(stored));
    const expected = cards.map((fields) => card(fields));
    expect(parseCsv(text)).toStrictEqual(expected);
    expect(parseCsv(`﻿${text}`)).toStrictEqual(expected);
  });

  it.each(["=", "+", "-", "@", "\t", "\r"])(
    "removes the ' the export puts before %j",
    (start) => {
      const text = toCsv([stored({ notes: `${start}1` }, 1)]);
      expect(text).toContain(`'${start}1`);
      expect(parseCsv(text)[0].notes).toBe(`${start}1`);
    },
  );

  // The export writes "=1" and a typed "'=1" the same way or not at all apart.
  it("cannot tell a typed '= from an escaped =, and removes the '", () => {
    expect(parseCsv(toCsv([stored({ notes: "'=1" }, 1)]))[0].notes).toBe("=1");
  });

  it("keeps an apostrophe before anything else", () => {
    expect(parseCsv(csv("'Acme,'t is,Saved,,'' ,"))[0]).toStrictEqual(
      card({ company: "'Acme", role: "'t is", notes: "'' " }),
    );
  });
});

describe("reading files from elsewhere", () => {
  it.each([
    ["\n", "\n"],
    ["\r", "\r"],
    ["no final line break", "\r\n"],
  ])("accepts rows ending in %j", (name, end) => {
    const text = [HEADER, "Acme,Engineer,Saved,,,", "Acme,Engineer,Saved,,,"].join(end);
    expect(parseCsv(name.startsWith("no") ? text : text + end)).toEqual([card(), card()]);
  });

  it("accepts quotes a spreadsheet adds where none are needed", () => {
    expect(parseCsv(csv('"Acme","Engineer","Saved","","",""'))).toEqual([card()]);
  });

  it("skips rows that are entirely empty", () => {
    expect(parseCsv(`${csv("Acme,Engineer,Saved,,,", ",,,,,", "")}\r\n`)).toEqual([card()]);
  });

  it("trims what the form trims", () => {
    expect(parseCsv(csv(" Acme , Engineer ,Saved, https://example.com ,,"))).toEqual([
      card({ link: "https://example.com" }),
    ]);
  });
});

describe("refusing a file", () => {
  it.each([
    ["an empty file", "", "The file is empty."],
    ["only a header", `${HEADER}\r\n`, "The file has no cards."],
  ])("refuses %s", (_, text, message) => {
    expect(refusal(text)).toBe(message);
  });

  it.each([
    ["a missing column", "Company,Role,Status,Link,Notes"],
    ["an extra column", `${HEADER},Id`],
    ["another order", "Role,Company,Status,Link,Notes,Follow-up date"],
    ["semicolons", HEADER.replaceAll(",", ";")],
  ])("refuses a header with %s", (_, header) => {
    expect(refusal(`${header}\r\nAcme,Engineer,Saved,,,\r\n`)).toBe(
      `The first row must be exactly: ${HEADER}`,
    );
  });

  const good = "Acme,Engineer,Saved,,,";

  it.each([
    ["no company", " ,Engineer,Saved,,,", "column Company: Company is required."],
    ["no role", "Acme,,Saved,,,", "column Role: Role is required."],
    [
      "an unknown status",
      "Acme,Engineer,saved,,,",
      "column Status: Status must be one of Saved, Applied, Interview, Offer, Rejected.",
    ],
    [
      "a link that is not a web address",
      "Acme,Engineer,Saved,javascript:alert(1),,",
      "column Link: Enter a valid http or https URL.",
    ],
    [
      "a date in another format",
      "Acme,Engineer,Saved,,,14/06/2026",
      "column Follow-up date: Enter a valid date.",
    ],
    [
      "an impossible date",
      "Acme,Engineer,Saved,,,2026-02-30",
      "column Follow-up date: Enter a valid date.",
    ],
    [
      "a company over the limit",
      `${"x".repeat(501)},Engineer,Saved,,,`,
      "column Company: Company must be at most 500 characters.",
    ],
    [
      "notes over the limit",
      `Acme,Engineer,Saved,,${"x".repeat(20_001)},`,
      "column Notes: Notes must be at most 20,000 characters.",
    ],
  ])("names the row and column for %s", (_, row, reason) => {
    expect(refusal(csv(good, row))).toBe(`Row 3, ${reason}`);
  });

  it("reports the first wrong column of the first wrong row", () => {
    expect(refusal(csv("Acme,,nope,,,", ",,nope,,,"))).toBe(
      "Row 2, column Role: Role is required.",
    );
  });

  it("counts rows as a spreadsheet does, not lines", () => {
    expect(refusal(csv('Acme,Engineer,Saved,,"a\r\nb\r\nc",', "", ",x,Saved,,,"))).toBe(
      "Row 4, column Company: Company is required.",
    );
  });

  it.each([
    ["too few", "Acme,Engineer,Saved,,", 5],
    ["too many", "Acme,Engineer,Saved,,,,", 7],
  ])("refuses a row with %s columns", (_, row, found) => {
    expect(refusal(csv(good, row))).toBe(`Row 3 has ${found} columns instead of 6.`);
  });

  it.each([
    [
      "a quote that is never closed",
      'Acme,Engineer,Saved,,"open,',
      "column Notes: a quoted value is never closed.",
    ],
    [
      "text after a closing quote",
      '"Acme" Inc,Engineer,Saved,,,',
      "column Company: text follows a closing quote.",
    ],
    [
      "a quote inside an unquoted value",
      'Acme,the "best",Saved,,,',
      'column Role: a value with a " in it must be wrapped in quotes, with the " doubled.',
    ],
  ])("refuses %s", (_, row, reason) => {
    expect(refusal(csv(good, row))).toBe(`Row 3, ${reason}`);
  });

  it("refuses more cards than the board keeps", () => {
    expect(refusal(csv(...Array<string>(MAX_CARDS + 1).fill("a,b,Saved,,,")))).toBe(
      "The file has 5,001 cards. The board keeps at most 5,000.",
    );
  });
});

describe("file size", () => {
  const tooLarge =
    "The file is too large to import at once (the limit is about 900 KB). Split it into smaller files, each starting with the header row.";

  it("takes text up to the limit as sent to the server", () => {
    // Two bytes for the quotes of the JSON string.
    expect(csvSizeProblem("x".repeat(MAX_CSV_BYTES - 2))).toBeNull();
    expect(csvSizeProblem("x".repeat(MAX_CSV_BYTES - 1))).toBe(tooLarge);
  });

  it("counts bytes, including the escaping the request adds", () => {
    expect(csvSizeProblem("é".repeat(MAX_CSV_BYTES / 2))).toBe(tooLarge);
    expect(csvSizeProblem('"'.repeat(MAX_CSV_BYTES / 2))).toBe(tooLarge);
  });

  it("is checked before parsing", () => {
    expect(refusal("x".repeat(MAX_CSV_BYTES))).toBe(tooLarge);
  });
});
