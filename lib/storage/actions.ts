"use server";

// Server actions for every change to the cards. Each is a public POST
// endpoint: the handlers validate every argument before it reaches the
// database. Access control is Vercel's login in front of the whole app.

import { getServerStore } from "./server/database";
import { cardHandlers } from "./server/handlers";

const handlers = cardHandlers(getServerStore);

export async function addCardAction(card: unknown) {
  return handlers.addCard(card);
}

export async function updateCardAction(id: unknown, edits: unknown, base: unknown) {
  return handlers.updateCard(id, edits, base);
}

export async function moveCardAction(id: unknown, status: unknown, from: unknown) {
  return handlers.moveCard(id, status, from);
}

export async function deleteCardAction(id: unknown, base: unknown) {
  return handlers.deleteCard(id, base);
}

// Checks a backup and says what it would replace. Writes nothing; an action
// because the file is sent in the request body.
export async function planRestoreAction(text: unknown) {
  return handlers.planRestore(text);
}

// Takes { text, snapshot } as one argument: React counts the characters of
// strings in a list of several arguments toward a limit of a million, which a
// large backup passes. Tabs opened before this change send (text, snapshot).
export async function applyRestoreAction(request: unknown, snapshot?: unknown) {
  if (request !== null && typeof request === "object" && "text" in request) {
    const plan = request as { text: unknown; snapshot?: unknown };
    return handlers.applyRestore(plan.text, plan.snapshot);
  }
  return handlers.applyRestore(request, snapshot);
}

export async function importCardsAction(cards: unknown) {
  return handlers.importCards(cards);
}

// Checks a CSV file and says what it would add. Writes nothing.
export async function planCsvImportAction(text: unknown) {
  return handlers.planCsvImport(text);
}

export async function importCsvAction(
  text: unknown,
  importId: unknown,
  duplicates: unknown,
) {
  return handlers.importCsv(text, importId, duplicates);
}
