"use client";

import type { Ref } from "react";
import type { StatusFilter } from "@/lib/filter-cards";
import { STATUSES } from "@/lib/storage";

export function StatusFilterSelect({
  value,
  ref,
}: {
  value: StatusFilter;
  ref?: Ref<HTMLSelectElement>;
}) {
  // The URL holds the filter, so it can be shared. Next.js updates
  // useSearchParams when pushState is called.
  function choose(next: string) {
    const url = new URL(window.location.href);
    if (next === "all") url.searchParams.delete("status");
    else url.searchParams.set("status", next);
    window.history.pushState(null, "", url.pathname + url.search);
  }

  return (
    <label className="flex items-center gap-2 text-sm text-zinc-900 dark:text-zinc-50">
      Show
      <select
        ref={ref}
        value={value.toLowerCase()}
        onChange={(event) => choose(event.target.value)}
        className="rounded-md border border-zinc-300 bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
      >
        <option value="all">All columns</option>
        <option value="active">Hide Rejected</option>
        {STATUSES.map((status) => (
          <option key={status} value={status.toLowerCase()}>
            {status} only
          </option>
        ))}
      </select>
    </label>
  );
}
