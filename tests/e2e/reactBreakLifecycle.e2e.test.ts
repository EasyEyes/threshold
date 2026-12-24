import { expect, type Page, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import Papa from "papaparse";
import { ensureSimTableBuilt } from "../sim/e2e/helpers/runSimTable";

const name = "letter-repeated-breaks-sim";
const dialog = "#participant-ui-root [data-renderer=react]";
test.setTimeout(120_000);
test.beforeAll(() => ensureSimTableBuilt({ name }));
async function openStudy(page: Page, reactBreak = true) {
  await page.addInitScript((pilot) => {
    const w = window as any;
    w.__SIM_SEED__ = 1;
    if (pilot) w.__SIM_OPTIONS__ = { reactBreak: true };
    // The simulator drives the trials. Playwright owns all break and pause
    // actions, including the optional feedback prompt on the Quit path.
    window.addEventListener(
      "keydown",
      (event) => {
        if (
          !event.isTrusted &&
          event.key === "Enter" &&
          document.querySelector(
            '.popup-container[data-visit-id][data-ready="true"]',
          )
        )
          event.stopImmediatePropagation();
      },
      true,
    );
    window.addEventListener(
      "click",
      (event) => {
        if (
          !event.isTrusted &&
          (event.target as Element)?.closest?.(
            "#ee-interaction-pause, .ee-why-quit-popup, .popup-container[data-visit-id]",
          )
        )
          event.stopImmediatePropagation();
      },
      true,
    );
  }, reactBreak);
  await page.goto(
    `/examples/generated/${name}/index.html?preview-deploy=https://easyeyes.app`,
    { waitUntil: "commit" },
  );
  const first = page.locator(
    reactBreak ? dialog : ".popup-container[data-visit-id]:visible",
  );
  await expect(first).toBeVisible({ timeout: 75000 });
  return first;
}

test("B6/B7: pause preserves the first visit and a recalibration restart discards the next one", async ({
  page,
}) => {
  const first = await openStudy(page);
  const id = await first.getAttribute("data-visit-id");
  await expect(first).toBeFocused();
  await page.evaluate(() => document.exitFullscreen());
  const resume = page.locator("#ee-interaction-pause [data-action=resume]");
  await expect(resume).toBeVisible();
  await expect(first).toHaveAttribute("data-ready", "true");
  await resume.click();
  await expect(first).toHaveAttribute("data-visit-id", id!);
  await page.keyboard.press("Enter");
  await expect(first).toHaveCount(0);
  await expect(first).toBeVisible({ timeout: 20000 });
  await expect(first).not.toHaveAttribute("data-visit-id", id!);
  const interrupted = await first.getAttribute("data-visit-id");
  await page.evaluate(() =>
    (window as any).__recalibrationHooks.onRecalibrateStart(),
  );
  await expect(first).toHaveAttribute("data-ready", "true");
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("data-visit-id", interrupted!, {
    timeout: 1000,
  });
  await page.evaluate(() =>
    (window as any).__recalibrationHooks.onRecalibrateEnd(),
  );
  await expect(first).toHaveCount(0);
  await expect(first).toBeVisible({ timeout: 25000 });
  const visits = await page.evaluate(() =>
    (window as any).__simEePopupVisits.map(({ kind, outcome }: any) => [
      kind,
      outcome ?? "open",
    ]),
  );
  expect(visits).toEqual([
    ["break", "completed"],
    ["break", "cancelled"],
    ["break", "open"],
  ]);
  expect(await page.evaluate(() => (window as any).__getBlockNumber())).toBe(1);
});

test("B4/B5/B11: quit on a break produces one termination row and releases the next key", async ({
  page,
}) => {
  await openStudy(page);
  const saves: string[] = [];
  page.on("download", (d) => saves.push(d.suggestedFilename()));
  await page.evaluate(() => document.exitFullscreen());
  await page.locator("#ee-interaction-pause [data-action=quit]").click();
  const download = page.waitForEvent("download", { timeout: 15000 });
  const feedback = page.locator(".ee-why-quit-popup");
  await page.locator(".ee-why-quit-confirm-btn").click();
  await expect(feedback).toHaveCount(0);
  const csv = readFileSync(await (await download).path(), "utf8");
  const rows = Papa.parse<Record<string, string>>(csv.trim(), {
    header: true,
  }).data;
  const quit = rows.filter((row) => row.error?.includes("fullscreenQuit"));
  expect(quit).toHaveLength(1);
  expect(quit[0].experimentCompleteBool).toBe("FALSE");
  await expect(page.locator(dialog)).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as any).__simEePopupVisits),
  ).toMatchObject([{ kind: "break", outcome: "cancelled" }]);
  expect(
    await page.evaluate(() =>
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", cancelable: true }),
      ),
    ),
  ).toBe(true);
  expect(saves.filter((file) => file.endsWith(".csv"))).toHaveLength(1);
});

test("V5/B7: a fresh legacy run discards the break when recalibration finishes", async ({
  page,
}) => {
  const active = await openStudy(page, false);
  await page.evaluate(() =>
    (window as any).__recalibrationHooks.onRecalibrateStart(),
  );
  await expect(active).toHaveAttribute("data-ready", "true");
  await page.keyboard.press("Enter");
  await expect(active).toBeVisible();
  await page.evaluate(() =>
    (window as any).__recalibrationHooks.onRecalibrateEnd(),
  );
  await expect(active).toHaveCount(0);
  await expect(active).toBeVisible({ timeout: 25000 });
  expect(
    await page.evaluate(() => (window as any).__simEePopupVisits),
  ).toMatchObject([
    { renderer: "legacy", kind: "break", outcome: "cancelled" },
    { renderer: "legacy", kind: "break" },
  ]);
  expect(await page.evaluate(() => (window as any).__getBlockNumber())).toBe(1);
});
