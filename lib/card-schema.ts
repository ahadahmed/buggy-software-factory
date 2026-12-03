import { z } from "zod";

// The most characters each field of a card may hold. The form and the server
// use these same numbers, so the form says what the server would refuse.
export const CARD_LIMITS = {
  id: 200,
  company: 500,
  role: 500,
  link: 2048,
  notes: 20_000,
  followUpDate: 32,
} as const;

// The most cards the shared board keeps.
export const MAX_CARDS = 5_000;

// The largest CSV file an import takes, in bytes as sent to the server.
export const MAX_CSV_BYTES = 900_000;

// The largest backup file a restore takes, in bytes as sent to the server:
// the text as a JSON string, in UTF-8. It stays below the server action body
// limit (experimental.serverActions.bodySizeLimit, "2mb", in next.config.ts),
// which also carries the change token. The browser-card import sends its card
// list in one server action too, and takes at most this many bytes of it.
export const MAX_BACKUP_BYTES = 2_000_000;

type LimitedField = keyof typeof CARD_LIMITS;

const LABELS: Record<LimitedField, string> = {
  id: "Id",
  company: "Company",
  role: "Role",
  link: "Posting link",
  notes: "Notes",
  followUpDate: "Follow-up date",
};

// The field as part of a sentence: "notes", "a company".
const PHRASES: Record<LimitedField, string> = {
  id: "an id",
  company: "a company",
  role: "a role",
  link: "a posting link",
  notes: "notes",
  followUpDate: "a follow-up date",
};

const characters = (field: LimitedField) =>
  `${CARD_LIMITS[field].toLocaleString("en-US")} characters`;

const max = (field: LimitedField) =>
  z
    .string()
    .max(
      CARD_LIMITS[field],
      `${LABELS[field]} must be at most ${characters(field)}`,
    );

// new URL() alone also accepts "http:example.com", so require the slashes.
const isWebUrl = (value: string) =>
  /^https?:\/\//i.test(value) && URL.canParse(value);

// The user-editable fields of a card. Lengths count after trimming.
export const cardSchema = z.object({
  company: z.string().trim().min(1, "Company is required").pipe(max("company")),
  role: z.string().trim().min(1, "Role is required").pipe(max("role")),
  link: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || isWebUrl(value),
      "Enter a valid http or https URL",
    )
    .pipe(max("link")),
  notes: max("notes"),
  followUpDate: z
    .string()
    .refine(
      (value) => value === "" || z.iso.date().safeParse(value).success,
      "Enter a valid date",
    )
    .default(""),
});

export type CardFields = z.infer<typeof cardSchema>;

// The first field of a stored card that is over its limit, as words such as
// "notes longer than 20,000 characters", or null when every field fits. Every
// character counts, as stored.
export function lengthProblem(
  card: Partial<Record<LimitedField, unknown>>,
): string | null {
  for (const field of Object.keys(CARD_LIMITS) as LimitedField[]) {
    const value = card[field];
    if (typeof value === "string" && value.length > CARD_LIMITS[field]) {
      return `${PHRASES[field]} longer than ${characters(field)}`;
    }
  }
  return null;
}

// Whether "Shorten it" or "Shorten them" fits a lengthProblem.
export const pronounFor = (problem: string) =>
  problem.startsWith("notes") ? "them" : "it";

// A card's name in a message. Only the message is shortened, never the card.
export function describeCard(card: { company?: unknown; role?: unknown }) {
  const name = [card.company, card.role]
    .filter((part): part is string => typeof part === "string" && part !== "")
    .join(", ");
  if (name === "") return "no company or role";
  return name.length > 40 ? `${name.slice(0, 40)}…` : name;
}
