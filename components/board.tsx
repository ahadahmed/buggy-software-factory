"use client";

import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { MoveMenu } from "@/components/move-menu";
import { isOverdue } from "@/lib/overdue";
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

// The move a drop asks for, or null when it would change nothing.
export function dropMove(
  cards: Card[],
  id: string,
  over: string | undefined,
): { id: string; status: Status } | null {
  const card = cards.find((c) => c.id === id);
  const status = STATUSES.find((s) => s === over);
  return card && status && status !== card.status ? { id, status } : null;
}

type CardActions = {
  onMove?: (id: string, status: Status) => void;
  // A move of this card is running, and onMove ignores another.
  isMoving?: (id: string) => boolean;
  // The card that was just moved, which takes focus back.
  movedId?: string;
  // "YYYY-MM-DD". Without it no card is marked overdue.
  today?: string;
  onEdit?: (card: Card) => void;
  onDelete?: (card: Card) => void;
};

function CardItem({
  card,
  onMove,
  isMoving,
  movedId,
  today,
  onEdit,
  onDelete,
}: { card: Card } & CardActions) {
  const name = `${card.company}, ${card.role}`;
  const moving = !!isMoving?.(card.id);
  const movingId = `${card.id}:moving`;
  const { setNodeRef, setActivatorNodeRef, listeners, transform, isDragging } =
    // A drop while a move runs would be ignored, so no drag starts.
    useDraggable({ id: card.id, disabled: !onMove || moving });
  return (
    <li
      ref={setNodeRef}
      style={
        transform
          ? { transform: `translate(${transform.x}px, ${transform.y}px)` }
          : undefined
      }
      className={`${isDragging ? "relative z-10 opacity-80 " : ""}rounded-md border border-zinc-200 bg-white p-3 text-sm shadow-sm dark:border-zinc-700 dark:bg-zinc-900`}
    >
      {onMove && (
        // Pointer only: keyboard users move cards with the menu below.
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...listeners}
          tabIndex={-1}
          aria-label={`Drag ${name}`}
          aria-disabled={moving}
          className="float-right cursor-grab touch-none px-1 text-zinc-400 aria-disabled:cursor-wait aria-disabled:opacity-50"
        >
          ⠿
        </button>
      )}
      <p className="font-medium text-zinc-900 dark:text-zinc-50">
        {card.company}
      </p>
      <p className="text-zinc-600 dark:text-zinc-400">{card.role}</p>
      {card.followUpDate && (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
          <span>Follow up {card.followUpDate}</span>
          {today && isOverdue(card, today) && (
            <span className="rounded bg-red-100 px-1.5 py-0.5 font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
              Overdue
            </span>
          )}
        </p>
      )}
      {moving && (
        <p id={movingId} className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
          Moving…
        </p>
      )}
      <div className="mt-2 flex gap-3 text-xs text-zinc-600 dark:text-zinc-400">
        {onMove && (
          <MoveMenu
            label={`Move ${name} to`}
            current={card.status}
            moving={moving}
            describedBy={moving ? movingId : undefined}
            focusKey={`${card.id}:move`}
            focusOnMount={card.id === movedId}
            onMove={(status) => onMove(card.id, status)}
          />
        )}
        {onEdit && (
          <button
            type="button"
            data-focus-key={`${card.id}:edit`}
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
            data-focus-key={`${card.id}:delete`}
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
  loading,
  ...actions
}: { status: Status; cards: Card[]; loading?: boolean } & CardActions) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section
      ref={setNodeRef}
      aria-label={status}
      className={`${isOver ? "ring-2 ring-zinc-400 " : ""}flex w-64 shrink-0 snap-start flex-col gap-3 rounded-lg bg-zinc-100 p-3 dark:bg-zinc-950`}
    >
      <h2
        className="flex items-center justify-between text-sm font-semibold text-zinc-800 dark:text-zinc-200"
      >
        <span>{status}</span>
        <span className="rounded bg-zinc-200 px-2 py-0.5 text-xs dark:bg-zinc-800">
          {cards.length}
        </span>
      </h2>
      {!loading && cards.length === 0 && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">No cards</p>
      )}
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
  loading,
  statuses = STATUSES,
  ...actions
}: {
  cards: Card[];
  loading?: boolean;
  // The columns to show.
  statuses?: readonly Status[];
} & CardActions) {
  const groups = groupByStatus(cards);
  // A small distance keeps a click on the handle from starting a drag.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    const move = dropMove(
      cards,
      String(active.id),
      over ? String(over.id) : undefined,
    );
    if (move) actions.onMove?.(move.id, move.status);
  }

  return (
    // A fixed id keeps server and client markup the same.
    <DndContext id="board" sensors={sensors} onDragEnd={onDragEnd}>
      <div
        aria-busy={!!loading}
        data-testid="board"
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 sm:snap-none"
      >
        {statuses.map((status) => (
          <Column
            key={status}
            status={status}
            cards={groups[status]}
            loading={loading}
            {...actions}
          />
        ))}
      </div>
    </DndContext>
  );
}
