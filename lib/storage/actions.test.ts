// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDatabase, type TestDatabase } from "@/test/test-database";

let test: TestDatabase;
vi.mock("./server/database", () => ({
  getServerStore: async () => test.store,
}));
const { applyRestoreAction, planRestoreAction } = await import("./actions");

beforeEach(async () => {
  test = await createTestDatabase();
});
afterEach(() => test.close());

const backup = (id: string) =>
  JSON.stringify({
    version: 2,
    cards: [{ id, company: "Acme", role: "Dev", link: "", notes: "", status: "Saved" }],
  });

describe("applyRestoreAction", () => {
  it.each([
    ["one { text, snapshot } argument", (text: string, snapshot: string) => applyRestoreAction({ text, snapshot })],
    ["text and snapshot, as tabs opened before #86 send them", (text: string, snapshot: string) => applyRestoreAction(text, snapshot)],
  ])("restores from %s", async (_, apply) => {
    const plan = await planRestoreAction(backup("9"));
    if (!plan.ok) throw new Error("not planned");
    expect(await apply(plan.value.text, plan.value.snapshot)).toMatchObject({ ok: true });
    expect((await test.store.readBoard()).cards.map((c) => c.id)).toEqual(["9"]);
  });

  it("refuses an object without a snapshot", async () => {
    expect(await applyRestoreAction({ text: backup("9") })).toEqual({
      ok: false,
      error: "invalid-input",
    });
    expect((await test.store.readBoard()).cards).toEqual([]);
  });
});
