import "server-only";
import { getServerStore, serverDatabaseEnvironment } from "./database";
import { cardHandlers } from "./handlers";
import type { Result } from "../result";

const handlers = cardHandlers(getServerStore);

// Reads go through GET route handlers rather than server actions, which the
// client sends one at a time: a poll must not hold up a change.
function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

const respond = async <T>(result: Promise<Result<T>>) => {
  const value = await result;
  return json(value, !value.ok && value.error === "failed" ? 500 : 200);
};

export const boardResponse = () => respond(handlers.readBoard());
export const tokenResponse = () => respond(handlers.token());
export const backupResponse = () => respond(handlers.exportBackup());
export const databaseResponse = () =>
  json({ database: serverDatabaseEnvironment() });
