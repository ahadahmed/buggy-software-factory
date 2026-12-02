import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CardForm } from "@/components/card-form";
import type { Card } from "@/lib/storage";

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

describe("CardForm", () => {
  it("shows inline errors and does not save invalid input", () => {
    const onSave = vi.fn();
    render(<CardForm onSave={onSave} onCancel={() => {}} />);
    type("Posting link", "nope");
    submit();

    expect(screen.getByText("Company is required")).toBeInTheDocument();
    expect(screen.getByText("Role is required")).toBeInTheDocument();
    expect(
      screen.getByText("Enter a valid http or https URL"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Company")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(onSave).not.toHaveBeenCalled();
  });

  it("creates a card in Saved with a new id", () => {
    const onSave = vi.fn();
    render(<CardForm onSave={onSave} onCancel={() => {}} />);
    type("Company", "Acme");
    type("Role", "Engineer");
    type("Notes", "Referred");
    submit();

    expect(onSave).toHaveBeenCalledWith({
      id: expect.stringMatching(/.+/),
      company: "Acme",
      role: "Engineer",
      link: "",
      notes: "Referred",
      status: "Saved",
    });
  });

  it("prefills an existing card and keeps its id and status", () => {
    const card: Card = {
      id: "42",
      company: "Globex",
      role: "Analyst",
      link: "https://example.com",
      notes: "n",
      status: "Offer",
    };
    const onSave = vi.fn();
    render(<CardForm card={card} onSave={onSave} onCancel={() => {}} />);
    expect(screen.getByLabelText("Company")).toHaveValue("Globex");
    type("Role", "Lead");
    submit();

    expect(onSave).toHaveBeenCalledWith(
      { ...card, role: "Lead" },
      { role: "Lead" },
    );
  });

  it("cancels with the button or Escape", () => {
    const onCancel = vi.fn();
    render(<CardForm onSave={() => {}} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});
