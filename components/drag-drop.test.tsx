import { act, render, screen, within } from "@testing-library/react";
import type { DragEndEvent } from "@dnd-kit/core";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { BoardLoader } from "@/components/board-loader";
import { getCardStore } from "@/lib/storage";
import { withTestCardStore } from "@/test/card-store-harness";

const harness = withTestCardStore();

// jsdom has no layout, so capture the drop handler and call it directly.
let drop: (event: DragEndEvent) => void;
vi.mock("@dnd-kit/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@dnd-kit/core")>()),
  DndContext: (props: {
    onDragEnd: (event: DragEndEvent) => void;
    children: ReactNode;
  }) => {
    drop = props.onDragEnd;
    return props.children;
  },
}));


describe("drag and drop", () => {
  it("stores the move when a card is dropped on a column", async () => {
    await getCardStore().addCard({
      id: "1",
      company: "Acme",
      role: "Engineer",
      link: "",
      notes: "",
      status: "Saved",
    });
    render(<BoardLoader />);
    await screen.findByText("Acme");
    await act(async () => {
      drop({ active: { id: "1" }, over: { id: "Offer" } } as DragEndEvent);
    });

    const offer = screen.getByRole("region", { name: "Offer" });
    expect(await within(offer).findByText("Acme")).toBeInTheDocument();
    expect(((await getCardStore().listCards()).find((c) => c.id === "1"))?.status).toBe("Offer");
  });

  it.each(["Offer", "Applied"])(
    "sends one move for a second drop, on %s, while the first runs",
    async (second) => {
      await getCardStore().addCard({
        id: "1",
        company: "Acme",
        role: "Engineer",
        link: "",
        notes: "",
        status: "Saved",
      });
      const send = harness.transport.moveCard;
      let answer!: () => void;
      const slow = new Promise<void>((resolve) => (answer = resolve));
      const spy = vi
        .spyOn(harness.transport, "moveCard")
        .mockImplementation(async (...args) => {
          await slow;
          return send(...args);
        });
      render(<BoardLoader />);
      await screen.findByText("Acme");
      const to = (id: string) =>
        act(async () => {
          drop({ active: { id: "1" }, over: { id } } as DragEndEvent);
        });
      await to("Offer");
      // No second drag can start, and the card says why.
      expect(
        screen.getByRole("button", { name: "Drag Acme, Engineer" }),
      ).toHaveAttribute("aria-disabled", "true");
      expect(screen.getByText("Moving…")).toBeInTheDocument();
      await to(second);
      await act(async () => answer());
      await act(() => new Promise((r) => setTimeout(r, 50)));

      expect(spy).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("alert")).toBeNull();
      expect((await getCardStore().listCards())[0].status).toBe("Offer");
    },
  );
});
