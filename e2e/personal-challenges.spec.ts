import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const shots = "e2e/screenshots/after";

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

test("creates, updates, and cancels a personal challenge", async ({ page }) => {
  test.setTimeout(120_000);
  await mkdir(shots, { recursive: true });
  await enterGuest(page);
  await page.goto("/personal");
  await expect(page.getByRole("heading", { name: "Personal challenges" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your next adventure starts here." })).toBeVisible();
  await page.screenshot({ path: `${shots}/01-empty-desktop.png`, fullPage: true });

  await page.getByRole("button", { name: "Create a challenge" }).first().click();
  await expect(page.getByRole("heading", { name: "Choose your goal" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Complete a habit" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "Start from a template" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Create a challenge" }).first().click();
  await expect(page.getByRole("heading", { name: "Choose your goal" })).toBeVisible();
  await page.screenshot({ path: `${shots}/03-goal.png` });
  await page.getByRole("button", { name: "Start from a template" }).click();
  await expect(page.getByRole("button", { name: /Scholar's Journey/ })).toBeVisible();
  await page.getByRole("button", { name: "Complete a habit" }).click();
  await expect(page.getByRole("heading", { name: "Choose your habit" })).toBeVisible();
  await page.screenshot({ path: `${shots}/04-habits.png` });
  await page.getByRole("radio", { name: /Morning stretch/ }).check();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("textbox", { name: /how many times/i }).fill("0");
  await page.getByRole("button", { name: "Review challenge" }).click();
  await expect(page.getByText("Enter a target above zero.")).toBeVisible();
  await page.getByRole("textbox", { name: /how many times/i }).fill("1");
  await page.screenshot({ path: `${shots}/04-target.png` });
  await page.getByRole("button", { name: "Review challenge" }).click();
  await expect(page.getByRole("heading", { name: "Ready for your adventure?" })).toBeVisible();
  await page.screenshot({ path: `${shots}/05-review.png` });
  await page.getByRole("button", { name: "Begin challenge" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("1 of 5 challenge slots in use")).toBeVisible();
  await page.screenshot({ path: `${shots}/02-active-desktop.png`, fullPage: true });

  await page.goto("/");
  await page.getByRole("button", { name: "Mark Morning stretch done" }).click();
  await page.keyboard.press("Escape");
  await page.goto("/personal");
  await expect(page.getByText("Goal reached", { exact: true })).toBeVisible();
  await page.screenshot({ path: `${shots}/08-goal-reached.png`, fullPage: true });

  await page.getByRole("button", { name: "Details" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: /Morning stretch/ })).toBeVisible();
  await page.screenshot({ path: `${shots}/06-detail.png` });
  await dialog.getByLabel("Name").fill("Morning stretch quest");
  await dialog.getByRole("button", { name: "Save name" }).click();
  await expect(dialog.getByRole("heading", { name: "Morning stretch quest" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Morning stretch quest" })).toBeVisible();

  await page.getByRole("button", { name: "Create a challenge" }).click();
  await page.getByRole("button", { name: "Complete a habit" }).click();
  await page.getByRole("radio", { name: /Morning stretch/ }).check();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Tomorrow" }).click();
  await page.getByRole("textbox", { name: /how many times/i }).fill("2");
  await page.getByRole("button", { name: "Review challenge" }).click();
  await page.getByRole("button", { name: "Begin challenge" }).click();
  await page.getByRole("tab", { name: "Upcoming" }).click();
  await page.getByRole("button", { name: "Details" }).click();
  await page.getByRole("button", { name: "Edit goal" }).click();
  await expect(page.getByRole("heading", { name: "Review changes" })).toBeVisible();
  await page.getByRole("button", { name: "Change target" }).click();
  await page.getByRole("textbox", { name: /how many times/i }).fill("4");
  await page.getByRole("button", { name: "Review challenge" }).click();
  await page.screenshot({ path: `${shots}/07-scheduled-edit.png` });
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("tab", { name: "Upcoming" }).click();
  await expect(page.getByRole("heading", { name: "Finish Morning stretch 4 times" })).toBeVisible();

  await page.getByRole("button", { name: "Details" }).click();
  await page.getByRole("button", { name: "Cancel challenge" }).click();
  await expect(page.getByText("stop here and stay in your history")).toBeVisible();
  await page.getByRole("button", { name: "Cancel challenge" }).click();
  await expect(page.getByRole("tab", { name: "History" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Cancelled", exact: true }).click();
  await expect(page.getByText("Cancelled").first()).toBeVisible();
  await page.screenshot({ path: `${shots}/09-history.png`, fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${shots}/11-mobile-390.png`, fullPage: true });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.screenshot({ path: `${shots}/12-mobile-320.png`, fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(overflow).toBe(false);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Personal challenges" })).toBeVisible();
  await expect(page.getByText("Morning stretch quest")).toBeVisible();
});

async function addMeasuredHabit(page: Page, title: string, kind: "quantity" | "counter" | "duration", amount: string, unit: string) {
  await page.goto("/habits");
  await page.getByRole("button", { name: "Add a habit" }).first().click();
  await page.getByLabel("What will you do?").fill(title);
  const trackingLabel = kind === "quantity" ? "Amount" : kind === "counter" ? "Count" : "Time";
  await page.getByRole("button", { name: trackingLabel, exact: true }).click();
  await page.getByRole("textbox", { name: "Full target" }).fill(amount);
  await page.getByRole("combobox", { name: "Unit" }).fill(unit);
  await page.getByRole("button", { name: "Add this habit" }).click();
  await expect(page.getByRole("heading", { name: "New habit" })).toHaveCount(0);
}

async function openTarget(page: Page, goal: string, habit: RegExp) {
  await page.goto("/personal");
  await page.getByRole("button", { name: "Create a challenge" }).first().click();
  await page.getByRole("button", { name: goal }).click();
  await page.getByRole("radio", { name: habit }).check();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
}

test("shows target choices for each challenge shape", async ({ page }) => {
  test.setTimeout(180_000);
  await mkdir(shots, { recursive: true });
  await enterGuest(page);
  await addMeasuredHabit(page, "Read books", "quantity", "20", "pages");
  await addMeasuredHabit(page, "Push-ups", "counter", "20", "reps");
  await addMeasuredHabit(page, "Study", "duration", "30", "minutes");

  await openTarget(page, "Reach an activity goal", /Read books/);
  await page.getByRole("button", { name: "100 pages" }).click();
  await page.screenshot({ path: `${shots}/target-reading.png` });
  await expect(page.getByText("15 pages per day.")).toBeVisible();
  await expect(page.getByText("Your usual reading target is enough.")).toBeVisible();
  await page.getByText("Your suggested pace").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/target-reading-pace.png` });
  await page.getByRole("button", { name: "Review challenge" }).click();
  await expect(page.getByRole("heading", { name: "Ready for your adventure?" })).toBeVisible();
  await page.screenshot({ path: `${shots}/review-adventure.png` });
  await page.keyboard.press("Escape");

  await openTarget(page, "Reach an activity goal", /Push-ups/);
  await expect(page.getByRole("heading", { name: /repetition|reps/i })).toBeVisible();
  await page.screenshot({ path: `${shots}/target-counter.png` });
  await page.keyboard.press("Escape");

  await openTarget(page, "Reach an activity goal", /Study/);
  await expect(page.getByRole("heading", { name: "Set your time goal" })).toBeVisible();
  await page.screenshot({ path: `${shots}/target-duration.png` });
  await page.keyboard.press("Escape");

  await openTarget(page, "Build a streak", /Morning stretch/);
  await expect(page.getByText("best run of eligible finishes")).toBeVisible();
  await page.screenshot({ path: `${shots}/target-streak.png` });
  await page.keyboard.press("Escape");

  await openTarget(page, "Improve consistency", /Morning stretch/);
  await expect(page.getByRole("button", { name: "80%" })).toBeVisible();
  await expect(page.getByText("at least 5 eligible occurrences")).toBeVisible();
  await page.screenshot({ path: `${shots}/target-consistency.png` });
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 390, height: 844 });
  await openTarget(page, "Reach an activity goal", /Read books/);
  await page.getByRole("button", { name: "100 pages" }).click();
  await page.screenshot({ path: `${shots}/target-reading-390.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)).toBe(false);

  await page.setViewportSize({ width: 320, height: 700 });
  await page.screenshot({ path: `${shots}/target-reading-320.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)).toBe(false);
});
