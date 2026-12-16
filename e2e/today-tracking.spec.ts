import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const shots = "e2e/screenshots/ux-after";

async function enterGuest(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /without an account|on this device/i }).click();
  await page.getByPlaceholder("Your name").fill("Quest");
  await page.getByRole("button", { name: "Show me how" }).click();
  for (let step = 0; step < 8; step += 1) {
    const chooser = page.getByRole("heading", { name: /start with/i });
    if (await chooser.isVisible().catch(() => false)) {
      break;
    }
    const next = page.getByRole("button", { name: "Next", exact: true });
    if (!(await next.isVisible().catch(() => false))) {
      break;
    }
    await next.click();
  }
  await expect(page.getByRole("heading", { name: /start with/i })).toBeVisible();
  await page.getByRole("checkbox", { name: /Stretch/ }).check();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: /start with/i })).toHaveCount(0);
  const recap = page.getByRole("button", { name: "Continue", exact: true });
  if (await recap.isVisible().catch(() => false)) {
    if (await recap.isEnabled()) {
      await recap.click();
    }
  }
}

async function dismissCelebration(page: Page) {
  const dialog = page.getByRole("dialog");
  const visible = await dialog
    .waitFor({ state: "visible", timeout: 2500 })
    .then(() => true)
    .catch(() => false);
  if (!visible) {
    return;
  }
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden", timeout: 5000 });
}

async function addMeasured(page: Page, title: string, tracking: "Amount" | "Count" | "Time", amount: string, step: string, unit: string) {
  const add = page.getByRole("button", { name: "Add a habit" }).first();
  await dismissCelebration(page);
  try {
    await add.click({ timeout: 5000 });
  } catch {
    await dismissCelebration(page);
    await page.keyboard.press("Escape");
    await add.click();
  }
  await page.getByRole("textbox", { name: "What will you do?" }).fill(title);
  await page.getByRole("button", { name: tracking, exact: true }).click();
  await page.getByRole("textbox", { name: "Full target" }).fill(amount);
  await page.getByRole("textbox", { name: "Step" }).fill(step);
  await page.getByRole("combobox", { name: "Unit" }).fill(unit);
  await page.getByRole("button", { name: "Add this habit" }).click();
  await expect(page.getByRole("heading", { name: "New habit" })).toHaveCount(0);
}

test("records a counter with one step and one finish", async ({ page }) => {
  test.setTimeout(180_000);
  await mkdir(shots, { recursive: true });
  await enterGuest(page);
  await expect(page.getByRole("button", { name: "Save progress" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mark Morning stretch done" })).toBeVisible();
  await page.screenshot({ path: `${shots}/today-desktop.png` });

  await addMeasured(page, "Push-ups", "Count", "50", "10", "reps");
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Push-ups" }) });
  await expect(card.getByRole("button", { name: "Add 10 to Push-ups" })).toBeVisible();
  await expect(card.getByRole("button", { name: /Finish 50 reps/ })).toBeVisible();
  await expect(card.getByText("I did the full amount")).toBeVisible();
  await expect(card.getByRole("button", { name: "Set", exact: true })).toHaveCount(0);
  await page.screenshot({ path: `${shots}/counter-desktop.png` });

  await card.getByRole("button", { name: "Add 10 to Push-ups" }).click();
  await expect(card.getByRole("button", { name: /currently 10 reps/ })).toBeVisible();
  await expect(card.getByRole("button", { name: "Adjust" })).toHaveCount(0);
  await card.getByRole("button", { name: "More actions for Push-ups" }).click();
  await page.getByRole("menuitem", { name: "Adjust" }).click();
  const adjust = page.getByRole("dialog", { name: "Adjust Push-ups" });
  await expect(adjust.getByRole("button", { name: "Set total" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Set total" })).toHaveCount(0);
  await page.screenshot({ path: `${shots}/counter-adjust.png` });
  await adjust.getByRole("button", { name: "Hide adjust" }).click();
  await expect(adjust).toHaveCount(0);

  await card.getByRole("button", { name: /Finish 50 reps/ }).click();
  await dismissCelebration(page);
  await expect(card.getByRole("button", { name: "Undo finish" })).toBeVisible();
  await expect(card.getByRole("button", { name: /currently 50 reps/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add a habit" }).first()).toBeEnabled();
  await page.screenshot({ path: `${shots}/counter-finished.png` });

  await addMeasured(page, "Read books", "Amount", "20", "1", "pages");
  await expect(page.getByRole("button", { name: "Add 1 to Read books" })).toBeVisible();
  await page.screenshot({ path: `${shots}/quantity-desktop.png` });

  await addMeasured(page, "Study", "Time", "30", "1", "minutes");
  const study = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Study" }) });
  await study.getByRole("button", { name: "Start timer for Study" }).click();
  await expect(study.getByRole("button", { name: "Pause timer for Study" })).toBeVisible();
  await expect(study.getByRole("button", { name: "Save timer for Study" })).toBeVisible();
  await page.screenshot({ path: `${shots}/timer-running.png` });
  await study.getByRole("button", { name: "Pause timer for Study" }).click();
  await study.getByRole("button", { name: "Save timer for Study" }).click();
  await expect(study.getByRole("button", { name: "Start timer for Study" })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("heading", { name: "Push-ups" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/counter-390.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)).toBe(false);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.getByRole("heading", { name: "Push-ups" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/counter-320.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)).toBe(false);

  await page.getByRole("button", { name: "Mark Morning stretch done" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Undo finish" }).first()).toBeVisible();
});
