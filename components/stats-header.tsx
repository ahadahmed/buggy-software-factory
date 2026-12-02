import { cardStats, formatRate } from "@/lib/stats";
import { STATUSES, type Card } from "@/lib/storage";

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex gap-1">
      <dt>{label}</dt>
      <dd className="font-semibold text-zinc-900 dark:text-zinc-50">{value}</dd>
    </div>
  );
}

// Counts over all cards, whatever the board is filtered to. Shows nothing
// rather than numbers that could be wrong: while loading, after a failed read,
// and when every stored entry is unreadable.
export function StatsHeader({
  cards,
  failed,
  skipped = 0,
}: {
  // undefined until storage has been read.
  cards: Card[] | undefined;
  failed?: boolean;
  // Stored entries that are not valid cards.
  skipped?: number;
}) {
  if (!cards || failed || (skipped > 0 && cards.length === 0)) return null;
  const stats = cardStats(cards);
  return (
    // A group, not a region: the regions on this page are the board's columns.
    <div
      role="group"
      aria-label="Card statistics"
      className="mb-4 text-sm text-zinc-600 dark:text-zinc-400"
    >
      <dl className="flex flex-wrap gap-x-4 gap-y-1">
        {STATUSES.map((status) => (
          <Stat key={status} label={status} value={stats.counts[status]} />
        ))}
        <Stat label="Total" value={stats.total} />
        <Stat
          label="Application rate"
          value={
            stats.total
              ? `${formatRate(stats)} (${stats.applied} of ${stats.total})`
              : formatRate(stats)
          }
        />
      </dl>
      {skipped > 0 && <p>Unreadable entries are not counted.</p>}
    </div>
  );
}
