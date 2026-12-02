import { describe, expect, it } from "vitest";
import { cardStats, formatRate } from "@/lib/stats";
import { STATUSES, type Card, type Status } from "@/lib/storage";

const cards = (...statuses: Status[]): Card[] =>
  statuses.map((status, i) => ({
    id: String(i),
    company: "Acme",
    role: "Engineer",
    link: "",
    notes: "",
    status,
  }));

const many = (count: number, status: Status): Status[] =>
  Array.from({ length: count }, () => status);

describe("cardStats", () => {
  it("counts every column and the total", () => {
    const stats = cardStats(cards("Saved", "Saved", "Offer"));
    expect(stats.counts).toEqual({
      Saved: 2,
      Applied: 0,
      Interview: 0,
      Offer: 1,
      Rejected: 0,
    });
    expect(stats.total).toBe(3);
  });

  it("counts every status but Saved as applied", () => {
    const stats = cardStats(cards(...STATUSES));
    expect(stats.applied).toBe(4);
    expect(stats.rate).toBe(0.8);
  });

  it("has no rate without cards", () => {
    const stats = cardStats([]);
    expect(stats.total).toBe(0);
    expect(stats.rate).toBeNull();
  });
});

describe("formatRate", () => {
  const format = (...statuses: Status[]) =>
    formatRate(cardStats(cards(...statuses)));

  it("rounds to a whole percent", () => {
    expect(format("Applied", "Saved", "Saved")).toBe("33%");
    expect(format("Applied", "Offer", "Saved")).toBe("67%");
    expect(format("Saved")).toBe("0%");
    expect(format("Rejected")).toBe("100%");
  });

  it("does not round to none or all when that is not so", () => {
    expect(format("Saved", ...many(200, "Applied"))).toBe("99%");
    expect(format("Applied", ...many(200, "Saved"))).toBe("<1%");
  });

  it("says there is no rate without cards", () => {
    expect(format()).toBe("Not available");
  });
});
