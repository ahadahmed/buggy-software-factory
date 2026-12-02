import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BoardLoader } from "@/components/board-loader";
import { getCardStore } from "@/lib/storage";
import { withTestCardStore } from "@/test/card-store-harness";

withTestCardStore();


const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const seed = () =>
  getCardStore().addCard({
    id: "1",
    company: "Acme",
    role: "Engineer",
    link: "",
    notes: "",
    status: "Applied",
  });

describe("BoardLoader", () => {
  it("adds a card to Saved and stores it", async () => {
    render(<BoardLoader />);
    click("Add card");
    type("Company", "Acme");
    type("Role", "Engineer");
    click("Save");

    const saved = screen.getByRole("region", { name: "Saved" });
    expect(await within(saved).findByText("Acme")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await getCardStore().listCards()).toHaveLength(1);
  });

  it("edits a card in place", async () => {
    await seed();
    render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit Acme, Engineer" }),
    );
    type("Company", "Initech");
    click("Save");

    const applied = screen.getByRole("region", { name: "Applied" });
    expect(await within(applied).findByText("Initech")).toBeInTheDocument();
    expect(await getCardStore().listCards()).toHaveLength(1);
  });

  it("keeps the card when deletion is cancelled", async () => {
    await seed();
    render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete Acme, Engineer" }),
    );
    click("Cancel");

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(await getCardStore().listCards()).toHaveLength(1);
  });

  it("deletes the card after confirmation", async () => {
    await seed();
    render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete Acme, Engineer" }),
    );
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Acme");
    click("Delete");

    await waitFor(() =>
      expect(screen.queryByText("Acme")).not.toBeInTheDocument(),
    );
    expect(await getCardStore().listCards()).toEqual([]);
  });
});
