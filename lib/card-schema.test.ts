import { describe, expect, it } from "vitest";
import { cardSchema } from "@/lib/card-schema";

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
