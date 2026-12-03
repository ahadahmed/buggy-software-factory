import { z } from "zod";
import {
  CARD_LIMITS,
  MAX_CARDS,
  cardSchema,
  describeCard,
  lengthProblem,
  pronounFor,
} from "@/lib/card-schema";
import { parseCsv } from "@/lib/csv-import";
import { parseBackup } from "../backup";
import { InvalidBackupError } from "../errors";
import { MAX_HISTORY, cardFields, isIsoTime } from "../stored-data";
import { failureOf, type Result } from "../result";
import {
  STATUSES,
  type Backup,
  type BoardData,
  type CardEdits,
  type CardWithHistory,
  type NewCard,
  type RestorePlan,
} from "../types";
import type { SqlCardStore } from "./sql-card-store";

// Limits on what a client may send. Server actions are public POST endpoints,
// so nothing from the client is trusted, including the shape of a card.
// The card limits are shared with the form (lib/card-schema.ts).
export const LIMITS = {
  ...CARD_LIMITS,
  cards: MAX_CARDS,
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

// A status history as the server writes it. Clients never send one to be
// stored: only a backup file brings one back.
const history = z
  .array(z.strictObject({ status, at: z.string().refine(isIsoTime) }))
  .max(MAX_HISTORY);

// A card in a backup file.
const backupCard = storedCard.extend({ history });

// The form's rules, limits included, for new cards and edits.
const fields = cardSchema.shape;
const date = z.iso.date();

const newCard = storedCard.extend({
  company: fields.company,
  role: fields.role,
  link: fields.link,
  notes: fields.notes,
  followUpDate: date.optional(),
});

// For an edit, null clears the follow-up date.
const edits = z.strictObject({
  company: newCard.shape.company.optional(),
  role: newCard.shape.role.optional(),
  link: newCard.shape.link.optional(),
  notes: newCard.shape.notes.optional(),
  followUpDate: date.nullable().optional(),
});

// A card as the board showed it, sent back with an edit or delete only to be
// compared with the stored one. A card stored before the limits may be over
// them and must still be editable into shape, or deletable, so each field is
// bounded only by the size of a request. Its history may be sent along, as the
// board shows it, or left out, as tabs opened before the history did: either
// way it is not compared or stored.
const shownCard = storedCard
  .extend({
    company: z.string().max(LIMITS.backup),
    role: z.string().max(LIMITS.backup),
    link: z.string().max(LIMITS.backup),
    notes: z.string().max(LIMITS.backup),
    history: history.optional(),
  })
  .transform(cardFields);

// Its size is checked by parseBackup, with a reason for the user.
const backupText = z.string();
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
    const problem = lengthProblem(card);
    if (problem) {
      throw new InvalidBackupError(
        `Card ${index + 1} in the file (${describeCard(card)}) has ${problem}, the most this app keeps. Shorten ${pronounFor(problem)} in the file, then restore it again.`,
      );
    }
    if (!backupCard.safeParse(stripUnknown(card)).success) {
      throw new InvalidBackupError(`Card ${index + 1} in the file is not valid.`);
    }
  });
}

// Backups may carry fields this version does not know. They are not stored.
function stripUnknown(card: CardWithHistory): CardWithHistory {
  return { ...cardFields(card), history: card.history };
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
          parse(shownCard, base),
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
        (await store()).deleteCard(parse(id, cardId), parse(shownCard, base)),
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

    planCsvImport: (
      text: unknown,
    ): Promise<Result<{ cards: NewCard[]; duplicates: number }>> =>
      run(async () => {
        // parseCsv checks the size and every row.
        const cards = parseCsv(parse(z.string(), text));
        const { duplicates } = await (await store()).planCsvImport(cards);
        return { cards, duplicates };
      }),

    // The file is checked again: a client need not have planned the import.
    importCsv: (
      text: unknown,
      importId: unknown,
      duplicates: unknown,
    ): Promise<Result<string>> =>
      run(async () => {
        const cards = parseCsv(parse(z.string(), text));
        const batch = parse(z.uuid(), importId);
        return (await store()).addCards(
          cards.map((card, index) => ({ id: `${batch}-${index + 1}`, ...card })),
          parse(z.int().nonnegative(), duplicates),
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
