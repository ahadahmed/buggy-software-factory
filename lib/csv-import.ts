import { MAX_CARDS, MAX_CSV_BYTES, cardSchema } from "@/lib/card-schema";
import { CSV_COLUMNS, FORMULA_START } from "@/lib/csv";
import { InvalidCsvError } from "@/lib/storage/errors";
import { STATUSES, type NewCard } from "@/lib/storage/types";

// Reads the CSV that lib/csv.ts writes. The whole file must be valid: any
// problem throws InvalidCsvError with a reason for the user.

const HEADER = CSV_COLUMNS.join(",");

// Why a file's text is too large to send to the server, or null. It counts what
// a server action sends: the text as a JSON string, in UTF-8.
export function csvSizeProblem(text: string): string | null {
  const bytes = new TextEncoder().encode(JSON.stringify(text)).length;
  return bytes > MAX_CSV_BYTES ? CSV_TOO_LARGE : null;
}

export const CSV_TOO_LARGE = `The file is too large to import at once (the limit is about ${MAX_CSV_BYTES / 1000} KB). Split it into smaller files, each starting with the header row.`;

// "Row 3, column Role". Row 1 is the header, as a spreadsheet numbers them.
const place = (row: number, column: number) =>
  column < CSV_COLUMNS.length
    ? `Row ${row}, column ${CSV_COLUMNS[column]}`
    : `Row ${row}`;

// Splits the text into rows of values. A row ends at a line break outside
// quotes, so one row may span several lines.
function parseRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let at = 0;
  const special = /[",\r\n]/g;
  const fail = (reason: string): never => {
    throw new InvalidCsvError(`${place(rows.length + 1, row.length)}: ${reason}.`);
  };

  for (;;) {
    let value = "";
    if (text[at] === '"') {
      for (let from = at + 1; ; ) {
        const quote = text.indexOf('"', from);
        if (quote === -1) fail("a quoted value is never closed");
        value += text.slice(from, quote);
        if (text[quote + 1] !== '"') {
          at = quote + 1;
          break;
        }
        value += '"';
        from = quote + 2;
      }
      if (at < text.length && !",\r\n".includes(text[at])) {
        fail("text follows a closing quote");
      }
    } else {
      special.lastIndex = at;
      const end = special.exec(text)?.index ?? text.length;
      if (text[end] === '"') {
        fail(
          'a value with a " in it must be wrapped in quotes, with the " doubled',
        );
      }
      value = text.slice(at, end);
      at = end;
    }
    row.push(value);
    if (text[at] === ",") {
      at++;
      continue;
    }
    rows.push(row);
    row = [];
    at += text.startsWith("\r\n", at) ? 2 : 1;
    if (at >= text.length) return rows;
  }
}

// Removes the ' that the export puts before a value a spreadsheet would run as
// a formula. A value that was typed as ' followed by one of those characters
// is written the same way, so it cannot be told apart and loses its '.
const unescape = (value: string) =>
  value.startsWith("'") && FORMULA_START.test(value.slice(1))
    ? value.slice(1)
    : value;

function toCard(values: string[], row: number): NewCard {
  const [company, role, status, link, notes, followUpDate] =
    values.map(unescape);
  const result = cardSchema.safeParse({
    company,
    role,
    link,
    notes,
    followUpDate,
  });
  const known = STATUSES.find((name) => name === status);

  // Report the first wrong column, in the order of the file.
  const keys = ["company", "role", "status", "link", "notes", "followUpDate"];
  const problems = (result.error?.issues ?? []).map((issue) => ({
    column: keys.indexOf(String(issue.path[0])),
    reason: issue.message,
  }));
  if (!known) {
    problems.push({
      column: keys.indexOf("status"),
      reason: `Status must be one of ${STATUSES.join(", ")}`,
    });
  }
  problems.sort((a, b) => a.column - b.column);
  if (!result.success || !known) {
    const { column, reason } = problems[0];
    throw new InvalidCsvError(`${place(row, column)}: ${reason}.`);
  }

  const { followUpDate: date, ...fields } = result.data;
  return {
    company: fields.company,
    role: fields.role,
    link: fields.link,
    notes: fields.notes,
    status: known,
    ...(date && { followUpDate: date }),
  };
}

// The cards in a CSV file, in file order. A leading byte order mark is
// allowed, and rows with every value empty are skipped.
export function parseCsv(text: string): NewCard[] {
  const tooLarge = csvSizeProblem(text);
  if (tooLarge) throw new InvalidCsvError(tooLarge);
  const body = text.startsWith("﻿") ? text.slice(1) : text;
  if (body === "") throw new InvalidCsvError("The file is empty.");

  const [header, ...rest] = parseRows(body);
  if (
    header.length !== CSV_COLUMNS.length ||
    header.some((name, i) => name !== CSV_COLUMNS[i])
  ) {
    throw new InvalidCsvError(`The first row must be exactly: ${HEADER}`);
  }

  const filled = rest
    .map((values, i) => ({ values, row: i + 2 }))
    .filter(({ values }) => values.some((value) => value !== ""));
  if (filled.length === 0) {
    throw new InvalidCsvError("The file has no cards.");
  }
  if (filled.length > MAX_CARDS) {
    throw new InvalidCsvError(
      `The file has ${filled.length.toLocaleString("en-US")} cards. The board keeps at most ${MAX_CARDS.toLocaleString("en-US")}.`,
    );
  }

  return filled.map(({ values, row }) => {
    if (values.length !== CSV_COLUMNS.length) {
      throw new InvalidCsvError(
        `Row ${row} has ${values.length} columns instead of ${CSV_COLUMNS.length}.`,
      );
    }
    return toCard(values, row);
  });
}
