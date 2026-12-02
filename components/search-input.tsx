"use client";

import { useState } from "react";

export function SearchInput({ value }: { value: string }) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  // useSearchParams updates after the URL, so `value` can be behind the typing.
  // When it changes, as on Back, take the text from the URL itself.
  if (value !== seen) {
    setSeen(value);
    setText(new URLSearchParams(window.location.search).get("q") ?? "");
  }

  // Replaces the history entry, so Back does not step through each character.
  function search(next: string) {
    setText(next);
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("q", next);
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", url.pathname + url.search);
  }

  return (
    <label className="flex items-center gap-2 text-sm text-zinc-900 dark:text-zinc-50">
      Search
      <input
        type="search"
        value={text}
        onChange={(event) => search(event.target.value)}
        placeholder="Company or role"
        className="rounded-md border border-zinc-300 bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
      />
    </label>
  );
}
