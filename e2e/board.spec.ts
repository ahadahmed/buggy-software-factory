import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

// Every test gets a fresh browser context, so storage starts empty and no real
// cards are touched.

const column = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

async function addCard(page: Page, company: string, role: string) {
  await page.getByRole("button", { name: "Add card", exact: true }).click();
  await page.getByLabel("Company").fill(company);
  await page.getByLabel("Role").fill(role);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
}

let errors: string[];

test.beforeEach(async ({ page, context }) => {
  // Trade the secret for a cookie with one request to the deployment. Setting
  // it as a header on the page would also send it to other origins.
  const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (process.env.BASE_URL && secret) {
    const response = await context.request.get("/", {
      headers: {
        "x-vercel-protection-bypass": secret,
        "x-vercel-set-bypass-cookie": "true",
      },
      maxRedirects: 0,
    });
    expect(response.status(), "bypass secret was refused").toBeLessThan(400);
  }

  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/");
  // Shown only once the client has read storage.
  await expect(
    page.getByRole("button", { name: "Add your first card" }),
  ).toBeVisible();
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test("rejects an invalid card with messages", async ({ page }) => {
  await page.getByRole("button", { name: "Add card", exact: true }).click();
  await page.getByLabel("Posting link").fill("nope");
  await page.getByRole("button", { name: "Save" }).click();

  await expect(page.getByText("Company is required")).toBeVisible();
  await expect(page.getByText("Role is required")).toBeVisible();
  await expect(page.getByText("Enter a valid http or https URL")).toBeVisible();
});

test("adds, edits and deletes a card across reloads", async ({ page }) => {
  await addCard(page, "Acme", "Engineer");
  await page.reload();
  await expect(column(page, "Saved").getByText("Acme")).toBeVisible();

  await page.getByRole("button", { name: "Edit Acme, Engineer" }).click();
  await page.getByLabel("Role").fill("Lead");
  await page.getByRole("button", { name: "Save" }).click();
  await page.reload();
  await expect(column(page, "Saved").getByText("Lead")).toBeVisible();

  await page.getByRole("button", { name: "Delete Acme, Lead" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page.getByText("Acme")).toBeHidden();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Add your first card" }),
  ).toBeVisible();
});

test("moves a card with the menu", async ({ page }) => {
  await addCard(page, "Acme", "Engineer");
  await page.getByRole("button", { name: "Move Acme, Engineer to" }).click();
  await page.getByRole("button", { name: "Interview", exact: true }).click();
  await expect(column(page, "Interview").getByText("Acme")).toBeVisible();
  await page.reload();
  await expect(column(page, "Interview").getByText("Acme")).toBeVisible();
});

test("moves a card by dragging", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await addCard(page, "Acme", "Engineer");
  const handle = page.getByRole("button", { name: "Drag Acme, Engineer" });
  const from = (await handle.boundingBox())!;
  const to = (await column(page, "Offer").boundingBox())!;

  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 40, { steps: 10 });
  await page.mouse.up();

  await expect(column(page, "Offer").getByText("Acme")).toBeVisible();
  await page.reload();
  await expect(column(page, "Offer").getByText("Acme")).toBeVisible();
});

test("filters by status and keeps the filter in the URL", async ({
  page,
}) => {
  await addCard(page, "Acme", "Engineer");
  await page.getByLabel("Show").selectOption("offer");
  await expect(page).toHaveURL(/\?status=offer$/);
  await expect(column(page, "Saved")).toBeHidden();
  await expect(page.getByText("Acme")).toBeHidden();

  await page.reload();
  await expect(column(page, "Offer")).toBeVisible();
  await expect(column(page, "Saved")).toBeHidden();

  await page.goBack();
  await expect(column(page, "Saved").getByText("Acme")).toBeVisible();
});

test("exports the cards as a CSV file", async ({ page }) => {
  await addCard(page, 'Acme, "Inc"', "Engineer");
  // The export holds every card, including ones the filter hides.
  await page.getByLabel("Show").selectOption("offer");
  await expect(column(page, "Saved")).toBeHidden();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("job-cards.csv");
  expect(await readFile(await download.path(), "utf8")).toBe(
    '﻿Company,Role,Status,Link,Notes,Follow-up date\r\n"Acme, ""Inc""",Engineer,Saved,,,\r\n',
  );
});

test("marks a card overdue after its follow-up date", async ({ page }) => {
  await page.getByRole("button", { name: "Add card", exact: true }).click();
  await page.getByLabel("Company").fill("Acme");
  await page.getByLabel("Role").fill("Engineer");
  await page.getByLabel("Follow-up date").fill("2000-01-01");
  await page.getByRole("button", { name: "Save" }).click();
  await page.reload();
  await expect(page.getByText("Overdue")).toBeVisible();

  await page.getByRole("button", { name: "Move Acme, Engineer to" }).click();
  await page.getByRole("button", { name: "Offer", exact: true }).click();
  await expect(column(page, "Offer").getByText("Acme")).toBeVisible();
  await expect(page.getByText("Overdue")).toBeHidden();
});

test("rejects a half-typed follow-up date", async ({ page }) => {
  await page.getByRole("button", { name: "Add card", exact: true }).click();
  await page.getByLabel("Company").fill("Acme");
  await page.getByLabel("Role").fill("Engineer");
  await page.getByLabel("Follow-up date").pressSequentially("02");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Enter a valid date")).toBeVisible();
});

test("follows changes made in another tab", async ({ page, context }) => {
  await addCard(page, "Acme", "Engineer");
  const other = await context.newPage();
  other.on("pageerror", (error) => errors.push(error.message));
  await other.goto("/");

  await page.getByRole("button", { name: "Edit Acme, Engineer" }).click();
  await other.getByRole("button", { name: "Move Acme, Engineer to" }).click();
  await other.getByRole("button", { name: "Offer", exact: true }).click();
  await expect(column(page, "Offer").getByText("Acme")).toBeVisible();

  await page.getByLabel("Role").fill("Lead");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(column(other, "Offer").getByText("Lead")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Edit Acme, Lead" }),
  ).toBeFocused();

  await other.evaluate(() => window.localStorage.clear());
  await expect(
    page.getByRole("button", { name: "Add your first card" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Add card", exact: true }),
  ).toBeFocused();
});

for (const width of [375, 1280]) {
  test(`has no horizontal page overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await addCard(page, "Acme", "Engineer");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
