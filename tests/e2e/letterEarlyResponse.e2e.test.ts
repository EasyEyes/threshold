import { expect, type Page, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import Papa from "papaparse";
import { ensureSimTableBuilt } from "../sim/e2e/helpers/runSimTable";

const name = "letter-repeated-breaks-sim";
test.setTimeout(120_000);
test.beforeAll(() => ensureSimTableBuilt({ name }));

async function openStudy(page: Page, renderer: "react" | "legacy") {
  await page.addInitScript((pilot) => {
    const w = window as any;
    w.__SIM_SEED__ = 1;
    if (pilot) w.__SIM_OPTIONS__ = { reactBreak: true };
  }, renderer === "react");
  await page.goto(
    `/examples/generated/${name}/index.html?preview-deploy=https://easyeyes.app`,
    { waitUntil: "commit" },
  );
  const dialog = page.locator(
    renderer === "react"
      ? "#participant-ui-root [data-renderer=react]"
      : "body > .popup-container[data-visit-id]",
  );
  await expect(dialog).toBeVisible({ timeout: 75000 });
  return dialog;
}

async function readTrials(page: Page) {
  const download = await page.waitForEvent("download", { timeout: 60000 });
  const csv = readFileSync(await download.path(), "utf8");
  const rows = Papa.parse<Record<string, string>>(csv.trim(), {
    header: true,
  }).data.filter((r) => r.currentFunction === "trialRoutineEnd");
  expect(rows).toHaveLength(10);
  return rows;
}

test("E7: an early response after a break shortens the measured letter duration", async ({
  page,
}, testInfo) => {
  await openStudy(page, "react");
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
  const rows = await readTrials(page);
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

async function observeLetterDisplay(page: Page) {
  await page.evaluate(async () => {
    const globals = "/components/global.js";
    const engine = "/components/globalPsychoJS.js";
    const { letterTiming, status } = await import(globals);
    const { psychoJS } = await import(engine);
    const w = window as any;
    const bars =
      document.querySelector<HTMLCanvasElement>("#timingBarsCanvas")!;
    const ctx = bars.getContext("2d")!;
    // Centres of the bottom two bars, from drawTimingBars in utils.js.
    const height = 1.75 * 96;
    const step = (bars.height - height) / 3;
    const pixel = (y: number) => Array.from(ctx.getImageData(96, y, 1, 1).data);
    // Read the last rendered pixels, even when the dialog covers the canvas.
    // The draw list alone cannot tell us whether a frame was presented.
    const scene: HTMLCanvasElement = psychoJS.window._renderer.view;
    const crop = document.createElement("canvas");
    crop.width = Math.floor(scene.width * 0.45);
    crop.height = 64;
    const sample = crop.getContext("2d")!;
    w.readDisplay = () => {
      sample.drawImage(scene, 0, (crop.height - scene.height) / 2);
      const { data } = sample.getImageData(0, 0, crop.width, crop.height);
      return {
        letterPixels: data.some(
          (value, i) => i % 4 === 0 && value < 128 && data[i + 3] > 0,
        ),
        bars:
          bars.style.display === "none"
            ? null
            : [pixel(height / 2 + 2 * step), pixel(bars.height - height / 2)],
      };
    };
    w.showingLetter = (trial: number) =>
      status.block === 1 &&
      status.trial === trial &&
      letterTiming.targetStartSec !== undefined &&
      letterTiming.targetFinishSec === undefined &&
      performance.now() - letterTiming.targetStartSec * 1000 >= 80;
    w.atKey = {};
    window.addEventListener(
      "keydown",
      (event) => {
        // Capture the first summary before the simulator's Return dismisses it.
        const visit = w.__simEePopupVisits.at(-1);
        if (
          event.key === "Enter" &&
          visit?.kind === "summary" &&
          visit.readyAtMs &&
          !visit.outcome
        ) {
          w.atSummary ??= w.readDisplay();
        }
        if (event.isTrusted && w.showingLetter(status.trial))
          w.atKey[status.trial] = w.readDisplay();
      },
      true,
    );
  });
}

// Block 1 has a dark letter triplet to the left of fixation. The timing
// markers and the actual stimulus are on different canvases.
for (const [renderer, timingBars] of [
  ["react", true],
  ["legacy", true],
  ["legacy", false],
] as const) {
  test(`T1–T4: ${renderer} break and summary after early responses (bars ${timingBars})`, async ({
    page,
  }, testInfo) => {
    if (timingBars) {
      await page.route("**/conditions/block_1.csv", async (route) => {
        const response = await route.fetch();
        const { data } = Papa.parse<Record<string, string>>(
          await response.text(),
          {
            header: true,
            skipEmptyLines: true,
          },
        );
        expect(data).toHaveLength(1);
        data[0].showTimingBarsBool = "TRUE";
        await route.fulfill({ response, body: Papa.unparse(data) });
      });
    }
    const dialog = await openStudy(page, renderer);
    const first = await dialog.getAttribute("data-visit-id");
    await observeLetterDisplay(page);
    const black = [0, 0, 0, 255];
    const white = [255, 255, 255, 255];
    const absent = {
      letterPixels: false,
      bars: timingBars ? [black, black] : null,
    };
    const visible = {
      letterPixels: true,
      bars: timingBars ? [white, white] : null,
    };
    const display = () => page.evaluate(() => (window as any).readDisplay());
    const respondEarly = async (trial: number, key: string) => {
      await page.waitForFunction(
        (n) => (window as any).showingLetter(n),
        trial,
        {
          timeout: 15000,
        },
      );
      await page.keyboard.press(key);
      expect(
        await page.evaluate((n) => (window as any).atKey[n], trial),
      ).toEqual(visible);
    };
    expect(await display()).toEqual(absent);
    await respondEarly(4, "c");
    await expect(dialog).toBeVisible();
    await expect(dialog).not.toHaveAttribute("data-visit-id", first!);
    const atBreak = await display();
    await testInfo.attach("break-after-early-response", {
      body: await page.screenshot(),
      contentType: "image/png",
    });
    expect(atBreak).toEqual(absent);
    await respondEarly(5, "d");
    const summary = await page.waitForFunction(
      () => (window as any).atSummary,
      null,
      { timeout: 15000 },
    );
    expect(await summary.jsonValue()).toEqual(absent);
    const rows = await readTrials(page);
    for (const [i, key] of [
      [3, "c"],
      [4, "d"],
    ] as const) {
      expect(rows[i]).toMatchObject({
        block: "1",
        "trials.thisTrialN": String(i),
        "key_resp.keys": key,
        "key_resp.corr": "1",
        trialGivenToQuest: "TRUE",
      });
      expect(Number(rows[i]["key_resp.rt"])).toBeGreaterThan(0);
      expect(Number(rows[i].targetMeasuredDurationSec)).toBeGreaterThan(0);
      expect(Number(rows[i].targetMeasuredDurationSec)).toBeLessThan(
        Number(rows[i].targetDurationSec),
      );
    }
  });
}
