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

test("searches by company or role without adding history", async ({
  page,
}) => {
  await addCard(page, "Acme", "Engineer");
  await addCard(page, "Globex", "Designer");
  await page.getByLabel("Show").selectOption("active");
  const entries = await page.evaluate(() => window.history.length);

  const search = page.getByRole("searchbox", { name: "Search" });
  await search.pressSequentially("DESIGN");
  await expect(search).toHaveValue("DESIGN");
  await expect(page).toHaveURL(/\?status=active&q=DESIGN$/);
  await expect(page.getByText("Acme")).toBeHidden();
  await expect(page.getByText("Globex")).toBeVisible();
  expect(await page.evaluate(() => window.history.length)).toBe(entries);

  // Typing in the middle keeps the caret where it was.
  await search.press("ArrowLeft");
  await search.press("ArrowLeft");
  await search.pressSequentially("xy");
  await expect(search).toHaveValue("DESIxyGN");
  await search.press("Backspace");
  await search.press("Backspace");

  await page.reload();
  await expect(search).toHaveValue("DESIGN");
  await expect(page.getByLabel("Show")).toHaveValue("active");
  await expect(page.getByText("Acme")).toBeHidden();

  await page.goBack();
  await expect(page).toHaveURL("/");
  await expect(search).toHaveValue("");
  await expect(page.getByText("Acme")).toBeVisible();
});

test("summarises all cards in the stats header", async ({ page }) => {
  const stats = page.getByRole("group", { name: "Card statistics" });
  await expect(stats).toContainText("Total0");
  await expect(stats).toContainText("Application rateNot available");

  await addCard(page, "Acme", "Engineer");
  await addCard(page, "Globex", "Designer");
  await page.getByRole("button", { name: "Move Globex, Designer to" }).click();
  await page.getByRole("button", { name: "Offer", exact: true }).click();
  await expect(stats).toContainText("Offer1");
  await expect(stats).toContainText("Application rate50% (1 of 2)");

  await page.getByLabel("Show").selectOption("offer");
  await expect(column(page, "Saved")).toBeHidden();
  await expect(stats).toContainText("Saved1");
  await expect(stats).toContainText("Total2");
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

async function chooseBackup(page: Page, name: string, buffer: Buffer) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Restore backup" }).click(),
  ]);
  await chooser.setFiles({ name, mimeType: "application/json", buffer });
}

const stored = (page: Page) =>
  page.evaluate(() => window.localStorage.getItem("job-tracker:cards"));

test("restores a backup to the same cards in an empty browser", async ({
  page,
  browser,
  context: first,
}) => {
  await addCard(page, "Acme", "Engineer");
  await addCard(page, "Globex", "Designer");
  await page.getByRole("button", { name: "Move Globex, Designer to" }).click();
  await page.getByRole("button", { name: "Offer", exact: true }).click();
  await expect(column(page, "Offer").getByText("Globex")).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download backup" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^job-cards-backup-.+\.json$/);
  const backup = await readFile(await download.path());

  // A new context has its own, empty storage. It takes only the cookies, which
  // let it past a protected deployment.
  const context = await browser.newContext({
    storageState: { cookies: await first.cookies(), origins: [] },
  });
  const empty = await context.newPage();
  empty.on("pageerror", (error) => errors.push(error.message));
  empty.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await empty.goto("/");
  await expect(
    empty.getByRole("button", { name: "Add your first card" }),
  ).toBeVisible();

  await chooseBackup(empty, "backup.json", backup);
  const dialog = empty.getByRole("alertdialog", { name: "Restore backup?" });
  await expect(dialog).toContainText("backup.json has 2 cards.");
  await dialog.getByRole("button", { name: "Restore" }).click();

  await expect(column(empty, "Saved").getByText("Acme")).toBeVisible();
  await expect(column(empty, "Offer").getByText("Globex")).toBeVisible();
  await empty.reload();
  await expect(column(empty, "Offer").getByText("Globex")).toBeVisible();
  await context.close();
});

test("changes nothing when the backup file is invalid", async ({ page }) => {
  await addCard(page, "Acme", "Engineer");
  const before = await stored(page);

  await chooseBackup(page, "broken.json", Buffer.from('{"version":2,"cards":['));
  // Next.js adds an empty route announcer with the alert role, so match text.
  await expect(
    page.getByRole("alert").filter({ hasText: "Could not restore broken.json." }),
  ).toBeVisible();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  expect(await stored(page)).toBe(before);
  await expect(column(page, "Saved").getByText("Acme")).toBeVisible();
});

test("downloads unreadable data and starts an empty board", async ({
  page,
}) => {
  await page.evaluate(() =>
    window.localStorage.setItem("job-tracker:cards", "{not json"),
  );
  await page.reload();
  await expect(
    page.getByRole("alert").filter({ hasText: "could not be read" }),
  ).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download backup" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^job-cards-raw-.+\.txt$/);
  expect(await readFile(await download.path(), "utf8")).toBe("{not json");

  await page.getByRole("button", { name: "Start an empty board" }).click();
  await page
    .getByRole("alertdialog", { name: "Start an empty board?" })
    .getByRole("button", { name: "Start over" })
    .click();
  await expect(
    page.getByRole("button", { name: "Add your first card" }),
  ).toBeVisible();
  await addCard(page, "Acme", "Engineer");
  await page.reload();
  await expect(column(page, "Saved").getByText("Acme")).toBeVisible();
});
