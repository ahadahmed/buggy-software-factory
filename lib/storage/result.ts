import {
  CardChangedError,
  CardNotFoundError,
  DataChangedError,
  InvalidBackupError,
  InvalidCsvError,
  NewerDataError,
  UnreadableDataError,
} from "./errors";

// Why a server call failed. Error classes do not survive the trip from the
// server (and production hides their messages), so they travel as codes.
export type Failure =
  | "not-found"
  | "changed"
  | "data-changed"
  | "newer"
  | "unreadable"
  | "invalid-backup"
  | "invalid-csv"
  | "invalid-input"
  | "failed";

export type Result<T> =
  | { ok: true; value: T }
  | {
      ok: false;
      error: Failure;
      // A reason the user may read. Only for "invalid-backup" and "invalid-csv".
      message?: string;
    };

const codes: [new (message?: string) => Error, Failure][] = [
  [CardNotFoundError, "not-found"],
  [CardChangedError, "changed"],
  [DataChangedError, "data-changed"],
  [NewerDataError, "newer"],
  [UnreadableDataError, "unreadable"],
  [InvalidBackupError, "invalid-backup"],
  [InvalidCsvError, "invalid-csv"],
];

// The failure for an error thrown by the store, or null for an unexpected one.
export function failureOf(error: unknown): Result<never> | null {
  for (const [type, code] of codes) {
    if (error instanceof type) {
      return code === "invalid-backup" || code === "invalid-csv"
        ? { ok: false, error: code, message: error.message }
        : { ok: false, error: code };
    }
  }
  return null;
}

// Turns a failed result back into the matching error, so callers in the
// browser handle the same errors as before.
export function unwrap<T>(result: Result<T>): T {
  if (result.ok) return result.value;
  const match = codes.find(([, code]) => code === result.error);
  if (match) {
    const [type] = match;
    throw new type(result.message ?? result.error);
  }
  throw new Error(
    result.error === "invalid-input"
      ? "The server refused the request as invalid."
      : "The server could not complete the request.",
  );
}
