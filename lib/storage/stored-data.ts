import { NewerDataError } from "./errors";
import {
  STATUSES,
  type Card,
  type CardWithHistory,
  type StoredData,
} from "./types";

// Current version of the card format in backup files and in browser storage
// from before the database. Bump it for any change to the shape of a card, and
// add a matching step to `migrations`, so older versions refuse a file they
// would read wrongly. Version 3 added each card's status history: an older
// version would restore such a backup without it.
export const CURRENT_VERSION = 3;

// Version of the database format, in meta.data_version. It is separate from
// CURRENT_VERSION: bump it only for a change older versions must not write
// through (they then refuse every change), with a Drizzle migration that sets
// it. Additive changes need no bump. The history column (#86) did not bump it,
// so versions before the history keep working on the same database, as during
// a deploy, after a rollback or in another branch's preview: they record no
// history, and a restore made by them leaves every history empty.
export const DATABASE_VERSION = 2;

// The most entries a card's history keeps. A move past it drops the oldest,
// so a card cannot grow its history, the board or a backup without bound.
export const MAX_HISTORY = 100;

// migrations[v] turns data at version v into version v + 1.
// Version 0 is the unversioned shape: either a bare array of cards or an
// object with `cards` but no `version`.
const migrations: Array<(raw: unknown) => unknown> = [
  (raw) => {
    if (Array.isArray(raw)) return { version: 1, cards: raw };
    if (raw !== null && typeof raw === "object") {
      return { version: 1, cards: (raw as { cards?: unknown }).cards };
    }
    // Not a usable shape: leave it unchanged so `migrate` returns null.
    return raw;
  },
  // Version 2 added the optional followUpDate, so existing cards are unchanged.
  (raw) =>
    raw !== null && typeof raw === "object"
      ? { ...raw, version: 2 }
      : raw,
  // Version 3 added the status history. Nothing recorded one before, so every
  // card starts with none; no past entries are made up. Entries that are not
  // objects are left for the checks to refuse.
  (raw) => {
    if (raw === null || typeof raw !== "object") return raw;
    const { cards } = raw as { cards?: unknown };
    return {
      ...raw,
      version: 3,
      cards: Array.isArray(cards)
        ? cards.map((entry) =>
            isObject(entry) ? { ...entry, history: [] } : entry,
          )
        : cards,
    };
  },
];

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// A time as the server writes it (Date.toISOString), or with an offset.
const ISO_TIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;

export function isIsoTime(value: unknown): value is string {
  return (
    typeof value === "string" &&
    ISO_TIME.test(value) &&
    !Number.isNaN(Date.parse(value))
  );
}

// Upgrades raw parsed data to the current version, one step at a time.
// Returns null when the value is not usable: no card list, or a version that is
// not a whole number. Throws NewerDataError for a version above the current
// one. The entries in the list are not checked here.
export function migrate(raw: unknown): StoredData | null {
  let version = 0;
  if (
    raw !== null &&
    typeof raw === "object" &&
    !Array.isArray(raw) &&
    "version" in raw
  ) {
    const stored = raw.version;
    if (typeof stored !== "number" || !Number.isInteger(stored) || stored < 0) {
      return null;
    }
    version = stored;
  }

  if (version > CURRENT_VERSION) {
    throw new NewerDataError(
      `Stored data is version ${version}, newer than supported version ${CURRENT_VERSION}. Refusing to overwrite it.`,
    );
  }

  let data: unknown = raw;
  for (let v = version; v < CURRENT_VERSION; v++) {
    data = migrations[v](data);
  }

  const cards = (data as { cards?: unknown } | null)?.cards;
  if (!Array.isArray(cards)) return null;
  return { version: CURRENT_VERSION, cards };
}

// Why a stored entry is not a card the app can show, or null when it is one.
// It checks types only, not the form's rules, so that old cards are not hidden.
export function cardProblem(value: unknown): string | null {
  if (!isObject(value)) return "it is not an object";
  const card = value;
  for (const key of ["id", "company", "role", "link", "notes"]) {
    if (typeof card[key] !== "string") return `"${key}" is missing or not text`;
  }
  if (!STATUSES.some((status) => status === card.status)) {
    return `"status" must be one of ${STATUSES.join(", ")}`;
  }
  if (card.followUpDate !== undefined && typeof card.followUpDate !== "string") {
    return `"followUpDate" must be text when present`;
  }
  if (!Array.isArray(card.history)) return `"history" must be a list`;
  if (card.history.length > MAX_HISTORY) {
    return `"history" has more than ${MAX_HISTORY} entries`;
  }
  const wrong = card.history.findIndex(
    (entry) =>
      !isObject(entry) ||
      !STATUSES.some((status) => status === entry.status) ||
      !isIsoTime(entry.at),
  );
  if (wrong !== -1) {
    return `"history" entry ${wrong + 1} needs a status and an ISO time`;
  }
  return null;
}

// Only the fields a client sends for a card: no history, and no fields this
// version does not store.
export function cardFields(card: Card): Card {
  const { id, company, role, link, notes, status, followUpDate } = card;
  return followUpDate === undefined
    ? { id, company, role, link, notes, status }
    : { id, company, role, link, notes, status, followUpDate };
}

export function isCard(value: unknown): value is CardWithHistory {
  return cardProblem(value) === null;
}
