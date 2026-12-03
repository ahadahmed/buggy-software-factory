import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv";
import type { Card, CardWithHistory } from "@/lib/storage";

const card = (fields: Partial<Card>): Card => ({
  id: "1",
  company: "Acme",
  role: "Engineer",
  link: "",
  notes: "",
  status: "Saved",
  ...fields,
});

const header = "Company,Role,Status,Link,Notes,Follow-up date";
const row = (fields: Partial<Card>) =>
  toCsv([card(fields)]).slice(header.length + 2, -2);

describe("toCsv", () => {
  it("writes only the header for no cards", () => {
    expect(toCsv([])).toBe(`${header}\r\n`);
  });

  it("writes one line per card with its status", () => {
    expect(toCsv([card({}), card({ status: "Offer", followUpDate: "2026-06-14" })])).toBe(
      `${header}\r\nAcme,Engineer,Saved,,,\r\nAcme,Engineer,Offer,,,2026-06-14\r\n`,
    );
  });

  it("leaves out the status history", () => {
    const history = [
      { status: "Saved" as const, at: "2026-12-01T09:00:00.000Z" },
      { status: "Offer" as const, at: "2026-12-02T09:00:00.000Z" },
    ];
    const shown: CardWithHistory = { ...card({ status: "Offer" }), history };
    expect(toCsv([shown])).toBe(
      toCsv([card({ status: "Offer" })]),
    );
  });

  it("quotes commas, quotes and line breaks", () => {
    expect(row({ company: "Acme, Inc." })).toBe(
      '"Acme, Inc.",Engineer,Saved,,,',
    );
    expect(row({ notes: 'said "yes"' })).toBe(
      'Acme,Engineer,Saved,,"said ""yes""",',
    );
    expect(row({ notes: "one\ntwo" })).toBe('Acme,Engineer,Saved,,"one\ntwo",');
    expect(row({ notes: "one\rtwo" })).toBe('Acme,Engineer,Saved,,"one\rtwo",');
  });

  it("keeps a spreadsheet from running a value as a formula", () => {
    for (const start of ["=", "+", "-", "@", "\t", "\r"]) {
      expect(row({ notes: `${start}1` })).toContain(`'${start}1`);
    }
    expect(row({ notes: "a=1" })).toBe("Acme,Engineer,Saved,,a=1,");
  });
});
