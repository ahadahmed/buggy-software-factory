import { z } from "zod";
import { cardSchema } from "@/lib/card-schema";
import { parseBackup } from "../backup";
import { InvalidBackupError } from "../errors";
import { failureOf, type Result } from "../result";
import {
  STATUSES,
  type Backup,
  type BoardData,
  type Card,
  type CardEdits,
  type RestorePlan,
} from "../types";
import type { SqlCardStore } from "./sql-card-store";

// Limits on what a client may send. Server actions are public POST endpoints,
// so nothing from the client is trusted, including the shape of a card.
export const LIMITS = {
  id: 200,
  company: 500,
  role: 500,
  link: 2048,
  notes: 20_000,
  followUpDate: 32,
  cards: 5_000,
  backup: 1_000_000,
  token: 10_000,
} as const;

const id = z.string().min(1).max(LIMITS.id);
const status = z.enum(STATUSES);

// A card as stored: types and lengths only, like cardProblem, so that old
// cards that predate the form's rules still count as cards.
const storedCard = z.strictObject({
  id,
  company: z.string().max(LIMITS.company),
  role: z.string().max(LIMITS.role),
  link: z.string().max(LIMITS.link),
  notes: z.string().max(LIMITS.notes),
  status,
  followUpDate: z.string().max(LIMITS.followUpDate).optional(),
});

// The form's rules, for new cards and edits.
const fields = cardSchema.shape;
const date = z.iso.date();

const newCard = storedCard.extend({
  company: fields.company.pipe(z.string().max(LIMITS.company)),
  role: fields.role.pipe(z.string().max(LIMITS.role)),
  link: fields.link.pipe(z.string().max(LIMITS.link)),
  followUpDate: date.optional(),
});

// For an edit, null clears the follow-up date.
const edits = z.strictObject({
  company: newCard.shape.company.optional(),
  role: newCard.shape.role.optional(),
  link: newCard.shape.link.optional(),
  notes: storedCard.shape.notes.optional(),
  followUpDate: date.nullable().optional(),
});

const backupText = z.string().max(LIMITS.backup);
const cardList = z.array(storedCard).max(LIMITS.cards);

class InvalidInputError extends Error {}

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new InvalidInputError(result.error.message);
  return result.data;
}

// The checks a restore needs beyond parseBackup: sizes, as the user's reason.
function checkBackup(text: string): void {
  const { cards } = parseBackup(text);
  if (cards.length > LIMITS.cards) {
    throw new InvalidBackupError(
      `The file has ${cards.length} cards. This app keeps at most ${LIMITS.cards}.`,
    );
  }
  cards.forEach((card, index) => {
    if (!storedCard.safeParse(stripUnknown(card)).success) {
      throw new InvalidBackupError(
        `Card ${index + 1} in the file has a field that is too long.`,
      );
    }
  });
}

// Backups may carry fields this version does not know. They are not stored.
function stripUnknown(card: Card): Card {
  const { id, company, role, link, notes, status, followUpDate } = card;
  return followUpDate === undefined
    ? { id, company, role, link, notes, status }
    : { id, company, role, link, notes, status, followUpDate };
}

async function run<T>(work: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    if (error instanceof InvalidInputError) {
      return { ok: false, error: "invalid-input" };
    }
    const failure = failureOf(error);
    if (failure) return failure;
    console.error("Card storage failed:", error);
    return { ok: false, error: "failed" };
  }
}

// What the server actions and route handlers call. Every input is unknown
// until parsed here. Results carry only what the board needs.
export function cardHandlers(store: () => Promise<SqlCardStore>) {
  return {
    readBoard: (): Promise<Result<BoardData>> =>
      run(async () => (await store()).readBoard()),

    token: (): Promise<Result<string>> =>
      run(async () => (await store()).token()),

    addCard: (card: unknown): Promise<Result<string>> =>
      run(async () => (await store()).addCard(parse(newCard, card))),

    updateCard: (
      cardId: unknown,
      changes: unknown,
      base: unknown,
    ): Promise<Result<string>> =>
      run(async () => {
        const parsed = parse(edits, changes);
        const { followUpDate, ...rest } = parsed;
        const cardEdits: CardEdits =
          "followUpDate" in parsed
            ? { ...rest, followUpDate: followUpDate ?? undefined }
            : rest;
        return (await store()).updateCard(
          parse(id, cardId),
          cardEdits,
          parse(storedCard, base),
        );
      }),

    moveCard: (
      cardId: unknown,
      to: unknown,
      from: unknown,
    ): Promise<Result<string>> =>
      run(async () =>
        (await store()).moveCard(
          parse(id, cardId),
          parse(status, to),
          parse(status, from),
        ),
      ),

    deleteCard: (cardId: unknown, base: unknown): Promise<Result<string>> =>
      run(async () =>
        (await store()).deleteCard(parse(id, cardId), parse(storedCard, base)),
      ),

    exportBackup: (): Promise<Result<Backup>> =>
      run(async () => (await store()).exportBackup()),

    planRestore: (text: unknown): Promise<Result<RestorePlan>> =>
      run(async () => {
        const backup = parse(backupText, text);
        checkBackup(backup);
        return (await store()).planRestore(backup);
      }),

    applyRestore: (text: unknown, snapshot: unknown): Promise<Result<string>> =>
      run(async () => {
        const backup = parse(backupText, text);
        checkBackup(backup);
        return (await store()).applyRestore(
          backup,
          parse(z.string().max(LIMITS.token), snapshot),
        );
      }),

    importCards: (cards: unknown): Promise<Result<string>> =>
      run(async () => {
        const list = parse(cardList, cards);
        if (new Set(list.map((card) => card.id)).size !== list.length) {
          throw new InvalidInputError("Two cards share an id.");
        }
        return (await store()).importCards(list);
      }),
  };
}

export type CardHandlers = ReturnType<typeof cardHandlers>;
