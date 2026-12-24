import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import Papa from "papaparse";
import { ensureSimTableBuilt } from "../sim/e2e/helpers/runSimTable";

const name = "letter-repeated-breaks-sim";
test.beforeAll(() => ensureSimTableBuilt({ name }));

test("E7: an early response after a break shortens the measured letter duration", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const w = window as any;
    w.__SIM_SEED__ = 1;
    w.__SIM_OPTIONS__ = { reactBreak: true };
  });
  await page.goto(
    `/examples/generated/${name}/index.html?preview-deploy=https://easyeyes.app`,
    { waitUntil: "commit" },
  );
  await page
    .locator("#participant-ui-root [data-renderer=react]")
    .first()
    .waitFor({ state: "visible", timeout: 75000 });
  // The first break follows trial 2. Type the third seeded answer before
  // the simulator acts. Record when Chromium delivered it relative to onset.
  await page.evaluate(async () => {
    const globals = "/components/global.js";
    const { letterTiming, status } = await import(globals);
    const w = window as any;
    w.elapsedMs = () =>
      status.block === 1 &&
      status.trial === 3 &&
      letterTiming.targetStartSec &&
      letterTiming.targetFinishSec === undefined
        ? performance.now() - letterTiming.targetStartSec * 1000
        : undefined;
    window.addEventListener(
      "keydown",
      (event) => {
        if (event.isTrusted && event.key === "b") w.inputMs = w.elapsedMs();
      },
      true,
    );
  });
  await page.waitForFunction(() => (window as any).elapsedMs() >= 80, null, {
    timeout: 15000,
  });
  await page.keyboard.press("b");
  const inputMs = await page.evaluate(() => (window as any).inputMs);
  expect(inputMs).toBeGreaterThanOrEqual(80);
  const download = await page.waitForEvent("download", { timeout: 60000 });
  const csv = readFileSync(await download.path(), "utf8");
  const rows = Papa.parse<Record<string, string>>(csv.trim(), {
    header: true,
  }).data.filter((r) => r.currentFunction === "trialRoutineEnd");
  expect(rows).toHaveLength(10);
  const trial = rows[2];
  const durationMs = Number(trial.targetMeasuredDurationSec) * 1000;
  const rtMs = Number(trial["key_resp.rt"]) * 1000;
  const nextDurationMs = Number(rows[3].targetMeasuredDurationSec) * 1000;
  await testInfo.attach("early-letter-timing", {
    body: JSON.stringify({ inputMs, durationMs, rtMs, nextDurationMs }),
    contentType: "application/json",
  });
  expect(trial.block).toBe("1");
  expect(trial["trials.thisTrialN"]).toBe("2");
  expect(trial["key_resp.keys"]).toBe("b");
  expect(trial["key_resp.corr"]).toBe("1");
  expect(trial.trialGivenToQuest).toBe("TRUE");
  expect(durationMs).toBeGreaterThanOrEqual(inputMs - 0.1);
  expect(durationMs).toBeLessThan(Number(trial.targetDurationSec) * 1000);
  expect(rtMs).toBeGreaterThan(0);
  expect(rtMs).toBeLessThan(Number(trial.targetDurationSec) * 1000);
  expect(nextDurationMs).toBeGreaterThan(durationMs);
});
