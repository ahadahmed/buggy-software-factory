import { describe, expect, it } from "vitest";
import {
  CARD_LIMITS,
  cardSchema,
  describeCard,
  lengthProblem,
} from "@/lib/card-schema";

const valid = { company: "Acme", role: "Engineer", link: "", notes: "" };

describe("cardSchema", () => {
  it("accepts a card with an empty link", () => {
    expect(cardSchema.safeParse(valid).success).toBe(true);
  });

  it.each(["company", "role"] as const)("requires %s", (field) => {
    for (const value of ["", "   "]) {
      const result = cardSchema.safeParse({ ...valid, [field]: value });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].path).toEqual([field]);
    }
  });

  it("trims company, role and link", () => {
    const result = cardSchema.parse({
      company: " Acme ",
      role: " Engineer ",
      link: " https://example.com/job ",
      notes: "",
    });
    expect(result).toEqual({
      ...valid,
      link: "https://example.com/job",
      followUpDate: "",
    });
  });

  it.each(["tomorrow", "2026-02-30", "14/06/2026"])(
    "rejects the follow-up date %s",
    (followUpDate) => {
      expect(cardSchema.safeParse({ ...valid, followUpDate }).success).toBe(
        false,
      );
    },
  );

  it.each([
    "not a url",
    "example.com",
    "javascript:alert(1)",
    "ftp://x.com/a",
    "http:example.com",
  ])("rejects the link %s", (link) => {
    expect(cardSchema.safeParse({ ...valid, link }).success).toBe(false);
  });

  it.each(["http://example.com", "https://example.com/jobs/1?a=b"])(
    "accepts the link %s",
    (link) => {
      expect(cardSchema.safeParse({ ...valid, link }).success).toBe(true);
    },
  );
});

describe("length limits, shared with the server", () => {
  it.each([
    ["company", "Company must be at most 500 characters"],
    ["role", "Role must be at most 500 characters"],
    ["notes", "Notes must be at most 20,000 characters"],
  ] as const)("refuses a %s that is too long", (field, message) => {
    const limit = CARD_LIMITS[field];
    expect(
      cardSchema.safeParse({ ...valid, [field]: "x".repeat(limit) }).success,
    ).toBe(true);
    const result = cardSchema.safeParse({
      ...valid,
      [field]: "x".repeat(limit + 1),
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({ path: [field], message }),
    ]);
  });

  it("refuses a posting link that is too long", () => {
    const link = `https://example.com/${"x".repeat(CARD_LIMITS.link)}`;
    const result = cardSchema.safeParse({ ...valid, link });
    expect(result.error?.issues.map((issue) => issue.message)).toContain(
      "Posting link must be at most 2,048 characters",
    );
  });

  it("counts the length after trimming", () => {
    const company = ` ${"x".repeat(CARD_LIMITS.company)} `;
    expect(cardSchema.safeParse({ ...valid, company }).success).toBe(true);
  });
});

describe("lengthProblem", () => {
  const card = {
    id: "1",
    company: "Acme",
    role: "Engineer",
    link: "",
    notes: "",
    status: "Saved" as const,
  };

  it("is null for a card within every limit", () => {
    expect(lengthProblem({ ...card, notes: "x".repeat(CARD_LIMITS.notes) })).toBeNull();
  });

  it.each([
    ["notes", "notes longer than 20,000 characters"],
    ["company", "a company longer than 500 characters"],
    ["link", "a posting link longer than 2,048 characters"],
    ["id", "an id longer than 200 characters"],
  ] as const)("names a %s that is too long", (field, text) => {
    expect(
      lengthProblem({ ...card, [field]: "x".repeat(CARD_LIMITS[field] + 1) }),
    ).toBe(text);
  });

  it("counts every character, without trimming", () => {
    expect(
      lengthProblem({ ...card, company: ` ${"x".repeat(CARD_LIMITS.company)}` }),
    ).not.toBeNull();
  });
});

describe("describeCard", () => {
  it("names a card by company and role, shortened only for display", () => {
    expect(describeCard({ company: "Acme", role: "Engineer" })).toBe("Acme, Engineer");
    expect(describeCard({ company: "x".repeat(100), role: "" })).toBe(
      `${"x".repeat(40)}…`,
    );
  });
});
