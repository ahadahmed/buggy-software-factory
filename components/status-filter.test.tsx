import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoardLoader } from "@/components/board-loader";
import { getCardStore } from "@/lib/storage";
import { withTestCardStore } from "@/test/card-store-harness";

withTestCardStore();

let query = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query),
}));

afterEach(() => {
  query = "";
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
  vi.restoreAllMocks();
});

const columns = () =>
  screen.getAllByRole("region").map((r) => r.getAttribute("aria-label"));

const seed = () =>
  getCardStore().addCard({
    id: "1",
    company: "Acme",
    role: "Engineer",
    link: "",
    notes: "",
    status: "Saved",
  });

describe("status filter", () => {
  it("shows only the column named in the URL", () => {
    query = "status=offer";
    render(<BoardLoader />);
    expect(columns()).toEqual(["Offer"]);
    expect(screen.getByLabelText("Show")).toHaveValue("offer");
  });

  it("hides Rejected for status=active", () => {
    query = "status=active";
    render(<BoardLoader />);
    expect(columns()).toEqual(["Saved", "Applied", "Interview", "Offer"]);
  });

  it("writes the choice to the URL, and removes it for all", () => {
    const push = vi.spyOn(window.history, "pushState");
    query = "status=offer";
    render(<BoardLoader />);
    fireEvent.change(screen.getByLabelText("Show"), {
      target: { value: "active" },
    });
    expect(push).toHaveBeenLastCalledWith(null, "", "/?status=active");
    fireEvent.change(screen.getByLabelText("Show"), {
      target: { value: "all" },
    });
    expect(push).toHaveBeenLastCalledWith(null, "", "/");
  });

  it("focuses the filter when a move hides the card", async () => {
    await seed();
    query = "status=saved";
    render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Move Acme, Engineer to" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Offer" }));
    await vi.waitFor(() => expect(screen.queryByText("Acme")).toBeNull());
    expect(screen.getByLabelText("Show")).toHaveFocus();
  });

  it("does not pull focus back to a moved card on a later filter change", async () => {
    await seed();
    query = "status=saved";
    const { rerender } = render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Move Acme, Engineer to" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Offer" }));
    await vi.waitFor(() => expect(screen.queryByText("Acme")).toBeNull());

    query = "status=offer";
    rerender(<BoardLoader />);
    expect(screen.getByText("Acme")).toBeInTheDocument();
    expect(screen.getByLabelText("Show")).toHaveFocus();
  });

  it("says where a new card went when the filter hides it", async () => {
    query = "status=offer";
    const { rerender } = render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Add your first card" }),
    );
    fireEvent.change(screen.getByLabelText("Company"), {
      target: { value: "Acme" },
    });
    fireEvent.change(screen.getByLabelText("Role"), {
      target: { value: "Engineer" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect(screen.getByRole("status", { name: "Filter notice" })).toHaveTextContent(
        "Acme was added to Saved, which this filter hides.",
      ),
    );

    query = "";
    rerender(<BoardLoader />);
    expect(screen.getByRole("status", { name: "Filter notice" })).toBeEmptyDOMElement();
  });
});
