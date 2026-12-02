"use client";

import { useEffect, useState } from "react";
import {
  DataChangedError,
  getCardStore,
  markBrowserCardsImported,
  readBrowserCards,
  type BrowserCards,
} from "@/lib/storage";

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

// Offers to copy the cards this browser kept before the shared database into
// it, while the database is empty. The browser's copy is left as it is.
export function BrowserImport({
  databaseEmpty,
  onImported,
}: {
  databaseEmpty: boolean;
  // Called after an import, or a refused one, to read the cards again.
  onImported: () => Promise<void>;
}) {
  // undefined until this browser's storage has been read.
  const [found, setFound] = useState<BrowserCards | null>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Deferred, because lint rejects a call that sets state inside the effect.
    Promise.resolve().then(() => setFound(readBrowserCards()));
  }, []);

  async function importCards() {
    if (!found?.readable) return;
    setBusy(true);
    setError("");
    try {
      await getCardStore().importCards(found.cards);
    } catch (failure) {
      setBusy(false);
      if (failure instanceof DataChangedError) {
        setError(
          "Cards were added to the shared board meanwhile, so nothing was imported. The cards in this browser are unchanged.",
        );
        // Show the cards that are there now.
        await onImported();
      } else {
        setError(
          "Could not import the cards. Nothing was imported, and the cards in this browser are unchanged. Check your connection and try again.",
        );
      }
      return;
    }
    markBrowserCardsImported();
    setFound(null);
    setBusy(false);
    setNotice(
      `Imported ${count(found.cards.length, "card", "cards")} from this browser. They are also still stored in this browser.`,
    );
    await onImported();
  }

  return (
    <>
      <p
        role="status"
        aria-label="Import notice"
        className="text-sm text-zinc-600 not-empty:mb-4 dark:text-zinc-400"
      >
        {notice}
      </p>
      {databaseEmpty && found && (
        <div className="mb-4 rounded-lg border border-zinc-300 p-4 text-sm text-zinc-700 dark:border-zinc-700 dark:text-zinc-300">
          {found.readable ? (
            <>
              <p className="mb-2">
                This browser has{" "}
                {count(found.cards.length, "card", "cards")} saved by an earlier
                version of this app, before cards were shared between browsers.
                {found.unreadable > 0 &&
                  ` ${count(found.unreadable, "other saved entry", "other saved entries")} could not be read and will not be imported.`}{" "}
                Importing copies them to the shared board and leaves this
                browser&apos;s copy as it is.
              </p>
              {found.cards.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={importCards}
                  className="rounded-md bg-zinc-900 px-3 py-1.5 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
                >
                  Import {count(found.cards.length, "card", "cards")} from this
                  browser
                </button>
              )}
            </>
          ) : (
            <p>
              This browser has cards saved by an earlier version of this app,
              but they cannot be read, so they cannot be imported. They are
              still in this browser&apos;s storage.
            </p>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mb-4 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </>
  );
}
