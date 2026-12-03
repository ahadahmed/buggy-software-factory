import { act, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { setCardStore } from "@/lib/storage";
import { RemoteCardStore } from "@/lib/storage/remote-card-store";
import { cardHandlers } from "@/lib/storage/server/handlers";
import type { SqlCardStore } from "@/lib/storage/server/sql-card-store";
import type { CardTransport } from "@/lib/storage/transport";
import { createTestDatabase, type TestDatabase } from "./test-database";

// Arguments and results cross a network in the app, so copy them here too.
function serialized(handlers: ReturnType<typeof cardHandlers>): CardTransport {
  const copy = <T>(value: T): T =>
    value === undefined ? value : JSON.parse(JSON.stringify(value));
  return Object.fromEntries(
    Object.entries(handlers).map(([name, handler]) => [
      name,
      async (...args: unknown[]) =>
        copy(await (handler as (...a: unknown[]) => Promise<unknown>)(...args.map(copy))),
    ]),
  ) as CardTransport;
}

export type Harness = {
  // The server side: the same handlers the server actions call, on a new
  // database for each test.
  database: TestDatabase;
  // What getCardStore() returns in the test.
  store: RemoteCardStore;
  // What the store sends through. Spy on it to make calls fail.
  transport: CardTransport;
  // A change made in another browser, straight to the database.
  elsewhere: (change: (server: SqlCardStore) => unknown) => Promise<void>;
  // What the board does when it next polls or gets focus.
  poll: () => Promise<void>;
  // Runs SQL on the test database, for data the app would never write.
  sql: (statement: string) => Promise<unknown>;
  // Makes every change, or every read, fail as if the network were down.
  failWrites: () => void;
  failReads: () => void;
};

const WRITES = [
  "addCard",
  "updateCard",
  "moveCard",
  "deleteCard",
  "planRestore",
  "applyRestore",
  "importCards",
  "planCsvImport",
  "importCsv",
] as const;
const READS = ["readBoard", "token", "exportBackup"] as const;

const offline = () => Promise.reject(new TypeError("Failed to fetch"));

// Gives every test in the file a fresh database behind getCardStore().
export function withTestCardStore(): Harness {
  const harness = {} as Harness;
  beforeEach(async () => {
    harness.database = await createTestDatabase();
    harness.transport = serialized(
      cardHandlers(async () => harness.database.store),
    );
    harness.store = new RemoteCardStore(harness.transport);
    harness.poll = () => act(() => harness.store.checkForChanges());
    harness.elsewhere = async (change) => {
      await change(harness.database.store);
      await harness.poll();
    };
    harness.sql = (statement) => harness.database.client.execute(statement);
    harness.failWrites = () => {
      for (const name of WRITES) {
        vi.spyOn(harness.transport, name).mockImplementation(offline);
      }
    };
    harness.failReads = () => {
      for (const name of READS) {
        vi.spyOn(harness.transport, name).mockImplementation(offline);
      }
    };
    setCardStore(harness.store);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    setCardStore(undefined);
    harness.database.close();
  });
  return harness;
}
