import { type Download, expect, test } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import type { PopupVisitRecord } from "../../components/interaction/popupVisit";
import Papa from "papaparse";
import { ensureSimTableBuilt } from "../sim/e2e/helpers/runSimTable";
import { describeResponseTime, frameGaps } from "./helpers/breakTiming";

const name = "letter-repeated-breaks-sim";
test.beforeAll(() => ensureSimTableBuilt({ name }));
test.setTimeout(120_000);

for (const renderer of ["react", "legacy"]) {
  test(`V3: ${renderer} breaks with browser keyboard and pointer responses`, async ({
    page,
  }, testInfo) => {
    await page.addInitScript((pilot) => {
      const w = window as any;
      w.__SIM_SEED__ = 1;
      if (pilot) w.__SIM_OPTIONS__ = { reactBreak: true };
      // Use the simulator's choices, but let Playwright deliver trial input.
      w.choices = [];
      function intercept(event: Event, key: string, click: boolean) {
        if (
          event.isTrusted ||
          document.querySelector("#ee-state")?.getAttribute("data-phase") !==
            "response"
        )
          return;
        event.stopImmediatePropagation();
        event.preventDefault();
        w.choices.push({ key, click });
      }
      window.addEventListener(
        "keydown",
        (e) => {
          if (/^[a-d]$/i.test(e.key)) intercept(e, e.key, false);
        },
        true,
      );
      window.addEventListener(
        "click",
        (e) => {
          const el = (e.target as Element)?.closest?.(".characterSet");
          if (el) intercept(e, el.id, true);
        },
        true,
      );
    }, renderer === "react");
    const downloads: Download[] = [];
    page.on("download", (d) => {
      if (d.suggestedFilename().endsWith(".csv")) downloads.push(d);
    });
    await page.goto(
      `/examples/generated/${name}/index.html?preview-deploy=https://easyeyes.app`,
      { waitUntil: "commit" },
    );
    await page.waitForSelector("#ee-state", {
      state: "attached",
      timeout: 60000,
    });
    await page.evaluate(async () => {
      const w = window as any;
      const globals = "/components/global.js";
      const { letterTiming, showCharacterSetResponse, status } = await import(
        globals
      );
      w.framesMs = [];
      w.responses = [];
      function sample(time: number) {
        w.framesMs.push(time);
        w.frameRequest = requestAnimationFrame(sample);
      }
      w.frameRequest = requestAnimationFrame(sample);
      function record(event: Event, key: string) {
        if (!event.isTrusted) return;
        w.responses.push({
          block: status.block,
          trial: status.trial,
          input: event.type,
          key: key.toLowerCase(),
          requestedMs: letterTiming.targetRequestedTimestamp,
          confirmedMs: letterTiming.targetDrawnConfirmedTimestamp,
          startMs: letterTiming.targetStartSec * 1000,
          endMs: letterTiming.targetFinishSec * 1000,
          responseOnsetMs: showCharacterSetResponse.onsetTime,
          eventMs: event.timeStamp,
          receivedMs: performance.now(),
        });
      }
      window.addEventListener(
        "keydown",
        (e) => {
          if (/^[a-d]$/i.test(e.key)) record(e, e.key);
        },
        true,
      );
      window.addEventListener(
        "click",
        (e) => {
          const letter = (e.target as Element)?.closest?.(".characterSet");
          if (letter) record(e, letter.id.replace("clickableCharacter-", ""));
        },
        true,
      );
    });
    for (let index = 0; index < 10; index++) {
      const choice = await page.waitForFunction(
        (i) => (window as any).choices[i],
        index,
      );
      const { key, click } = await choice.jsonValue();
      if (click) await page.locator("#" + key).click();
      else await page.keyboard.press(key);
    }
    await expect.poll(() => downloads.length, { timeout: 15000 }).toBe(1);
    const csv = readFileSync(await downloads[0].path(), "utf8");
    const trials = Papa.parse<Record<string, string>>(csv.trim(), {
      header: true,
    }).data.filter((row) => row.currentFunction === "trialRoutineEnd");
    const { frames, responses, visits } = await page.evaluate(() => {
      const w = window as any;
      cancelAnimationFrame(w.frameRequest);
      return {
        frames: w.framesMs,
        responses: w.responses,
        visits: w.__simEePopupVisits,
      };
    });
    expect(trials).toHaveLength(10);
    expect(responses).toHaveLength(10);
    expect(visits.map((v: PopupVisitRecord) => v.renderer)).toEqual([
      renderer,
      renderer,
      "legacy",
      renderer,
      renderer,
      "legacy",
    ]);
    const report = trials.map((row, i) => {
      const timing = responses[i];
      return {
        ...timing,
        callbacks: frameGaps(frames, timing.startMs, timing.endMs),
        rawRt: row["key_resp.rt"],
        savedRtMs: describeResponseTime(row["key_resp.rt"]),
        savedDurationMs: Number(row.targetMeasuredDurationSec) * 1000,
        savedLatenessMs: Number(row.targetMeasuredLatenessSec) * 1000,
      };
    });
    const path = testInfo.outputPath("timing.json");
    writeFileSync(path, JSON.stringify({ visits, report }, null, 2));
    await testInfo.attach("break-timing-" + renderer, {
      path,
      contentType: "application/json",
    });
    for (const [i, timing] of report.entries()) {
      const row = trials[i];
      expect(timing.block).toBe(Number(row.block));
      expect(timing.trial).toBe(Number(row["trials.thisTrialN"]) + 1);
      expect(timing.input).toBe(i < 5 ? "keydown" : "click");
      expect(row["key_resp.keys"]).toBe(timing.key);
      expect(row["key_resp.corr"]).toBe("1");
      expect(timing.callbacks).not.toBeNull();
      expect(timing.savedDurationMs).toBeCloseTo(
        timing.endMs - timing.startMs,
        2,
      );
      expect(timing.savedLatenessMs).toBeCloseTo(
        timing.confirmedMs - timing.requestedMs,
        2,
      );
      expect(timing.receivedMs).toBeGreaterThanOrEqual(timing.eventMs);
      expect(timing.eventMs).toBeGreaterThan(timing.endMs);
      expect(timing.responseOnsetMs).toBeGreaterThan(0);
      expect(timing.eventMs).toBeGreaterThan(timing.responseOnsetMs);
      expect(timing.savedDurationMs).toBeGreaterThan(0);
      expect(timing.savedLatenessMs).toBeGreaterThan(0);
      const ratio =
        timing.savedDurationMs / (Number(row.targetDurationSec) * 1000);
      expect(Math.max(ratio, 1 / ratio)).toBeLessThanOrEqual(
        Number(row.thresholdAllowedDurationRatio),
      );
      expect(timing.savedLatenessMs).toBeLessThanOrEqual(
        Number(row.thresholdAllowedLatenessSec) * 1000,
      );
    }
    // Equivalence can hold even when both runs lack usable response times.
    // The device check requires usable times in every saved trial.
    const unusable = report.filter(
      (sample) => typeof sample.savedRtMs !== "number",
    );
    if (unusable.length) {
      const message =
        renderer +
        ": " +
        unusable.length +
        " saved response times missing or invalid";
      testInfo.annotations.push({
        type: "device verification blocked",
        description: message,
      });
      console.warn(message);
    }
    if (process.env.EE_REQUIRE_RESPONSE_TIMES === "1")
      expect(
        unusable,
        "Every trial must have a finite, non-negative key_resp.rt",
      ).toHaveLength(0);
  });
}
