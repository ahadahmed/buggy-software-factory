import { STATUSES, type Card, type Status } from "@/lib/storage";

// Groups cards by status. Every column is present, even when empty, and the
// cards keep their input order.
export function groupByStatus(cards: Card[]): Record<Status, Card[]> {
  const groups = Object.fromEntries(
    STATUSES.map((status) => [status, [] as Card[]]),
  ) as Record<Status, Card[]>;
  for (const card of cards) {
    groups[card.status].push(card);
  }
  return groups;
}

type CardActions = {
  onEdit?: (card: Card) => void;
  onDelete?: (card: Card) => void;
};

function CardItem({ card, onEdit, onDelete }: { card: Card } & CardActions) {
  const name = `${card.company}, ${card.role}`;
  return (
    <li className="rounded-md border border-zinc-200 bg-white p-3 text-sm shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
      <p className="font-medium text-zinc-900 dark:text-zinc-50">
        {card.company}
      </p>
      <p className="text-zinc-600 dark:text-zinc-400">{card.role}</p>
      <div className="mt-2 flex gap-3 text-xs text-zinc-600 dark:text-zinc-400">
        {onEdit && (
          <button
            type="button"
            aria-label={`Edit ${name}`}
            onClick={() => onEdit(card)}
            className="underline"
          >
            Edit
          </button>
        )}
        {onDelete && (
          <button
            type="button"
            aria-label={`Delete ${name}`}
            onClick={() => onDelete(card)}
            className="underline"
          >
            Delete
          </button>
        )}
      </div>
    </li>
  );
}

function Column({
  status,
  cards,
  ...actions
}: { status: Status; cards: Card[] } & CardActions) {
  return (
    <section
      aria-label={status}
      className="flex w-64 shrink-0 flex-col gap-3 rounded-lg bg-zinc-100 p-3 dark:bg-zinc-950"
    >
      <h2
        className="flex items-center justify-between text-sm font-semibold text-zinc-800 dark:text-zinc-200"
      >
        <span>{status}</span>
        <span className="rounded bg-zinc-200 px-2 py-0.5 text-xs dark:bg-zinc-800">
          {cards.length}
        </span>
      </h2>
      <ul className="flex flex-col gap-2">
        {cards.map((card) => (
          <CardItem key={card.id} card={card} {...actions} />
        ))}
      </ul>
    </section>
  );
}

export function Board({
  cards,
  ...actions
}: { cards: Card[] } & CardActions) {
  const groups = groupByStatus(cards);
  return (
    <div className="flex gap-4 overflow-x-auto pb-2">
      {STATUSES.map((status) => (
        <Column
          key={status}
          status={status}
          cards={groups[status]}
          {...actions}
        />
      ))}
    </div>
  );
}
