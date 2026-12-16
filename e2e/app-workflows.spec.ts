import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const shots = "e2e/screenshots/ux-pass";
const routes = [
  ["/", "Today"],
  ["/habits", "All habits"],
  ["/week", "This week"],
  ["/season", "Season rewards"],
  ["/personal", "Personal challenges"],
  ["/friends", "Your circle"],
  ["/leaderboard", "Streak board"],
  ["/shop", "Cosmetics"],
  ["/inventory", "Inventory"],
  ["/profile", "Your profile"],
  ["/achievements", "Achievements"],
  ["/guides", "How it works"],
  ["/changelog", "What's new"],
  ["/settings", "Your setup"],
] as const;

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

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)).toBe(false);
}

test("walks guest routes and restores habit-detail focus", async ({ page }) => {
  test.setTimeout(180_000);
  await mkdir(shots, { recursive: true });
  const hydration: string[] = [];
  page.on("console", (message) => {
    if (/hydrat/i.test(message.text())) {
      hydration.push(message.text());
    }
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await page.screenshot({ path: `${shots}/gate-desktop.png` });
  expect(hydration).toEqual([]);

  await enterGuest(page);
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Goals" })).toBeVisible();
  await expect(page.getByText("Dev tools")).toBeVisible();
  await page.screenshot({ path: `${shots}/today-desktop.png`, fullPage: true });

  const details = page.getByRole("button", { name: "View details for Morning stretch" });
  await details.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Morning stretch" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("tab", { name: "Mastery" })).toBeVisible();
  await expect(dialog).toHaveCSS("opacity", "1");
  await page.screenshot({ path: `${shots}/habit-details.png` });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(details).toBeFocused();

  await page.getByRole("button", { name: "Mark Morning stretch done" }).click();
  await expect(page.getByRole("status")).toBeVisible();
  await page.getByRole("button", { name: "Mark Deep work sprint done" }).click();
  await expect(page.getByRole("button", { name: "Undo finish" }).first()).toBeVisible();

  for (const [route, heading] of routes) {
    await page.goto(route);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await noOverflow(page);
  }
  await page.goto("/shop");
  await expect(page.getByRole("heading", { name: "Cosmetics" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open inventory" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open shop" })).toHaveCount(0);
  await page.screenshot({ path: `${shots}/shop-desktop.png`, fullPage: true });
  await page.goto("/friends");
  await expect(page.getByText("Friends need an account. Use Save progress, or create one from your profile.")).toBeVisible();
  await page.screenshot({ path: `${shots}/friends-desktop.png`, fullPage: true });
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Your setup" })).toBeVisible();
  await expect(page.getByText("Dev tools")).toBeVisible();
  await expect(page.getByRole("button", { name: /local test notification/ })).toHaveCount(0);
  await page.screenshot({ path: `${shots}/settings-desktop.png`, fullPage: true });

  await page.goto("/habits");
  await expect(page.getByRole("heading", { name: "All habits" })).toBeVisible();
  await page.getByRole("button", { name: "View details for Morning stretch" }).click();
  const mastery = page.getByRole("dialog", { name: "Morning stretch" });
  await expect(mastery).toBeVisible();
  await mastery.getByText("The habit streak counts scheduled days in a row.").scrollIntoViewIfNeeded();
  await expect(mastery.getByText("The habit streak counts scheduled days in a row.")).toBeVisible();
  await mastery.getByRole("button", { name: "Edit Morning stretch" }).click();
  await expect(page.getByRole("heading", { name: "Refine this habit" })).toBeVisible();
  await page.getByRole("textbox", { name: "What will you do?" }).fill("Morning stretch edited");
  await page.getByRole("button", { name: "Save habit" }).click();
  await expect(page.getByRole("heading", { name: "Refine this habit" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Morning stretch edited" })).toBeVisible();
  await page.getByRole("button", { name: "Add a habit" }).first().click();
  const form = page.getByRole("dialog", { name: "New habit" });
  await expect(form).toBeVisible();
  await expect(form).toHaveCSS("opacity", "1");
  await page.getByRole("textbox", { name: "What will you do?" }).fill("A very long habit name that should wrap on a narrow phone without pushing the check button off the card");
  await page.screenshot({ path: `${shots}/habit-form-desktop.png` });
  await page.getByRole("button", { name: "Add this habit" }).click();
  await expect(page.getByRole("heading", { name: "New habit" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "A very long habit name that should wrap on a narrow phone without pushing the check button off the card" })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: `${shots}/today-390.png` });
  await page.goto("/habits");
  await expect(page.getByRole("heading", { name: "All habits" })).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: `${shots}/habits-390.png` });

  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save progress" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Open profile for/ })).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: `${shots}/today-320.png` });
  const profileBox = await page.getByRole("link", { name: /Open profile for/ }).boundingBox();
  expect(profileBox?.width ?? 0).toBeGreaterThanOrEqual(36);
  await page.goto("/habits");
  await expect(page.getByRole("heading", { name: "All habits" })).toBeVisible();
  await page.getByRole("heading", { name: "A very long habit name that should wrap on a narrow phone without pushing the check button off the card" }).scrollIntoViewIfNeeded();
  await noOverflow(page);
  await page.screenshot({ path: `${shots}/habits-320.png` });
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Your setup" })).toBeVisible();
  await expect(page.getByText("Dev tools")).toBeVisible();
  await expect(page.getByRole("button", { name: /local test notification/ })).toHaveCount(0);
  await noOverflow(page);
  await page.screenshot({ path: `${shots}/settings-320.png` });
});

test("signs in a disposable account from 127.0.0.1 and opens account pages", async ({ page }) => {
  test.setTimeout(120_000);
  await mkdir(shots, { recursive: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  const email = `hq212-e2e-${Date.now()}@example.invalid`;
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("habitquest-audit");
  await page.getByRole("button", { name: "Create account", exact: true }).last().click();
  await expect(page.getByText("Cross-site request blocked.")).toHaveCount(0);
  await expect(page.getByPlaceholder("Your name")).toBeVisible({ timeout: 20_000 });
  await page.getByPlaceholder("Your name").fill("Audit");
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
  await page.getByRole("checkbox", { name: /Stretch/ }).check();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const recap = page.getByRole("button", { name: "Continue", exact: true });
  if (await recap.isVisible().catch(() => false)) {
    if (await recap.isEnabled()) {
      await recap.click();
    }
  }
  await expect(page.getByRole("heading", { name: /start with/i })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save progress" })).toHaveCount(0);
  await page.screenshot({ path: `${shots}/auth-today.png`, fullPage: true });
  await page.goto("/friends");
  await expect(page.getByRole("heading", { name: "Your circle" })).toBeVisible();
  await expect(page.getByText("Friends need an account")).toHaveCount(0);
  await page.goto("/leaderboard");
  await expect(page.getByRole("heading", { name: "Streak board" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: `${shots}/auth-today-390.png` });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/profile");
  await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();
  await expect(page.getByText("Kip", { exact: true })).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: `${shots}/auth-profile-320.png` });
  await page.goto("/leaderboard");
  await expect(page.getByRole("heading", { name: "Streak board" })).toBeVisible();
  await noOverflow(page);
});

test("records a minimum, upgrades it, and keeps reduced motion usable", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await enterGuest(page);
  await page.getByRole("button", { name: "Add a habit" }).first().click();
  await page.getByRole("textbox", { name: "What will you do?" }).fill("Push-ups");
  await page.getByRole("button", { name: "Count", exact: true }).click();
  await page.getByRole("textbox", { name: "Full target" }).fill("50");
  await page.getByRole("textbox", { name: "Minimum target, optional" }).fill("20");
  await page.getByRole("textbox", { name: "Step" }).fill("10");
  await page.getByRole("combobox", { name: "Unit" }).fill("reps");
  await page.getByRole("button", { name: "Add this habit" }).click();
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Push-ups" }) });
  await expect(card.getByText(/minimum 20 reps/)).toBeVisible();
  await card.getByRole("button", { name: "More actions for Push-ups" }).click();
  await page.getByRole("menuitem", { name: "Adjust" }).click();
  const adjust = page.getByRole("dialog", { name: "Adjust Push-ups" });
  await adjust.getByRole("button", { name: "Set total" }).click();
  await adjust.getByRole("textbox").fill("20");
  await adjust.getByRole("button", { name: "Apply" }).click();
  await expect(adjust).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Record minimum" })).toBeVisible();
  await card.getByRole("button", { name: "Record minimum" }).click();
  await expect(card.getByText("Counted as the minimum.")).toBeVisible();
  await card.getByRole("button", { name: /Finish 50 reps/ }).click();
  await expect(card.getByRole("button", { name: "Undo finish" })).toBeVisible();
  await expect(card.getByRole("button", { name: /currently 50 reps/ })).toBeVisible();
  await card.getByRole("button", { name: "Undo finish" }).click();
  await expect(card.getByRole("button", { name: /currently 50 reps/ })).toBeVisible();
  await expect(card.getByRole("button", { name: /Finish 50 reps|Mark complete/ })).toBeVisible();
});
