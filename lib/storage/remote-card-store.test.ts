import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_BACKUP_BYTES } from "@/lib/card-schema";
import { withTestCardStore } from "@/test/card-store-harness";
import { TEST_TIME } from "@/test/test-database";
import {
  CardChangedError,
  CardNotFoundError,
  DataChangedError,
  InvalidBackupError,
  NewerDataError,
} from "./errors";
import { RemoteCardStore } from "./remote-card-store";
import type { Card } from "./types";

const card = (overrides: Partial<Card> = {}): Card => ({
  id: "1",
  company: "Acme",
  role: "Engineer",
  link: "",
  notes: "",
  status: "Saved",
  ...overrides,
});

const harness = withTestCardStore();
const store = () => harness.store;

afterEach(() => {
  vi.useRealTimers();
});

describe("RemoteCardStore", () => {
  it("adds, edits, moves and deletes through the server", async () => {
    await store().addCard(card({ followUpDate: "2026-06-14" }));
    await store().updateCard(
      "1",
      { role: "Lead", followUpDate: undefined },
      card({ followUpDate: "2026-06-14" }),
    );
    await store().moveCard("1", "Offer", "Saved");
    expect(await store().listCards()).toEqual([
      {
        ...card({ role: "Lead", status: "Offer" }),
        history: [
          { status: "Saved", at: TEST_TIME },
          { status: "Offer", at: TEST_TIME },
        ],
      },
    ]);
    await store().deleteCard("1", card({ role: "Lead", status: "Offer" }));
    expect(await store().readBoard()).toEqual({ cards: [], unreadable: 0 });
  });

  it("sends a card as the board showed it without its history", async () => {
    await store().addCard(card());
    const update = vi.spyOn(harness.transport, "updateCard");
    const remove = vi.spyOn(harness.transport, "deleteCard");
    const [shown] = await store().listCards();
    await store().updateCard("1", { role: "Lead" }, shown);
    await store().deleteCard("1", { ...shown, role: "Lead" });
    expect(update).toHaveBeenCalledWith("1", { role: "Lead" }, card());
    expect(remove).toHaveBeenCalledWith("1", card({ role: "Lead" }));
    expect(await store().listCards()).toEqual([]);
  });

  it("turns failure codes back into the errors the board handles", async () => {
    await expect(store().moveCard("1", "Offer", "Saved")).rejects.toThrow(CardNotFoundError);
    await store().addCard(card());
    await expect(store().moveCard("1", "Offer", "Applied")).rejects.toThrow(CardChangedError);
    await expect(store().importCards([card({ id: "2" })])).rejects.toThrow(DataChangedError);
    await expect(store().planRestore("{not json")).rejects.toThrow(InvalidBackupError);
    await harness.sql("UPDATE meta SET data_version = 99");
    await expect(store().listCards()).rejects.toThrow(NewerDataError);
  });

  it("refuses a backup too large to send, without sending it", async () => {
    const send = vi.spyOn(harness.transport, "planRestore");
    await expect(
      store().planRestore("x".repeat(MAX_BACKUP_BYTES)),
    ).rejects.toThrow(InvalidBackupError);
    await expect(
      store().planRestore("x".repeat(MAX_BACKUP_BYTES)),
    ).rejects.toThrow(/too large/);
    expect(send).not.toHaveBeenCalled();
  });

  it("reports an unexpected server failure without detail", async () => {
    vi.spyOn(harness.transport, "addCard").mockResolvedValue({
      ok: false,
      error: "failed",
    });
    await expect(store().addCard(card())).rejects.toThrow(
      "The server could not complete the request.",
    );
  });

  it("plans and applies a reset to an empty board", async () => {
    await store().addCard(card());
    const plan = await store().planReset();
    expect(plan.current).toEqual({ cards: 1, unreadable: 0, historyLost: 1 });
    await store().applyRestore(plan);
    expect(await store().listCards()).toEqual([]);
  });
});

describe("noticing changes made elsewhere", () => {
  it("calls listeners when the data changed elsewhere, and waits for them", async () => {
    await store().listCards();
    let done = false;
    const stop = store().subscribe(async () => {
      await Promise.resolve();
      done = true;
    });
    await harness.database.store.addCard(card());
    await store().checkForChanges();
    expect(done).toBe(true);
    stop();
  });

  it("does not report its own writes, or a check with nothing new", async () => {
    await store().listCards();
    const listener = vi.fn();
    const stop = store().subscribe(listener);
    await store().addCard(card());
    await store().checkForChanges();
    await store().checkForChanges();
    expect(listener).not.toHaveBeenCalled();
    stop();
  });

  it("ignores a check that overlapped a write made here", async () => {
    await store().listCards();
    const listener = vi.fn();
    const stop = store().subscribe(listener);
    const token = harness.transport.token;
    vi.spyOn(harness.transport, "token").mockImplementationOnce(async () => {
      // The answer reflects the server before the write below.
      const before = await token();
      await store().addCard(card());
      return before;
    });
    await store().checkForChanges();
    expect(listener).not.toHaveBeenCalled();
    stop();
  });

  it("reports a change to data it cannot read, once", async () => {
    await store().listCards();
    const listener = vi.fn();
    const stop = store().subscribe(listener);
    await harness.sql("UPDATE meta SET data_version = 99");
    await store().checkForChanges();
    await store().checkForChanges();
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
  });

  it("ignores a check that cannot reach the server", async () => {
    await store().listCards();
    const listener = vi.fn();
    const stop = store().subscribe(listener);
    vi.spyOn(harness.transport, "token").mockRejectedValue(new TypeError("Failed to fetch"));
    await store().checkForChanges();
    expect(listener).not.toHaveBeenCalled();
    stop();
  });

  it("checks on an interval and on focus while subscribed, and stops after", async () => {
    vi.useFakeTimers();
    const polled = new RemoteCardStore(harness.transport, 1000);
    const check = vi.spyOn(polled, "checkForChanges").mockResolvedValue();
    const stop = polled.subscribe(() => {});
    vi.advanceTimersByTime(2500);
    expect(check).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(check).toHaveBeenCalledTimes(4);

    stop();
    vi.advanceTimersByTime(5000);
    window.dispatchEvent(new Event("focus"));
    expect(check).toHaveBeenCalledTimes(4);
  });

  it("does not check while the page is hidden", async () => {
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const polled = new RemoteCardStore(harness.transport, 1000);
    const check = vi.spyOn(polled, "checkForChanges").mockResolvedValue();
    const stop = polled.subscribe(() => {});
    vi.advanceTimersByTime(5000);
    window.dispatchEvent(new Event("focus"));
    expect(check).not.toHaveBeenCalled();
    stop();
  });
});
