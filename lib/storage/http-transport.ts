import {
  addCardAction,
  applyRestoreAction,
  deleteCardAction,
  importCardsAction,
  importCsvAction,
  moveCardAction,
  planCsvImportAction,
  planRestoreAction,
  updateCardAction,
} from "./actions";
import type { Result } from "./result";
import type { CardTransport } from "./transport";

// A GET to one of the app's route handlers. Anything but the JSON they send,
// such as a login page from Vercel, is an error.
async function get<T>(path: string): Promise<Result<T>> {
  const response = await fetch(path, {
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.headers.get("Content-Type")?.includes("application/json")) {
    throw new Error(`Unexpected response from ${path}: ${response.status}`);
  }
  return response.json();
}

// Reads through route handlers, changes through server actions.
export const httpTransport: CardTransport = {
  readBoard: () => get("/api/cards"),
  token: () => get("/api/cards/token"),
  exportBackup: () => get("/api/cards/backup"),
  addCard: addCardAction,
  updateCard: updateCardAction,
  moveCard: moveCardAction,
  deleteCard: deleteCardAction,
  planRestore: planRestoreAction,
  // One argument, for large backups (see applyRestoreAction).
  applyRestore: (text, snapshot) => applyRestoreAction({ text, snapshot }),
  importCards: importCardsAction,
  planCsvImport: planCsvImportAction,
  importCsv: importCsvAction,
};
