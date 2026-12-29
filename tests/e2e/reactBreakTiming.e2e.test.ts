import { type Download, expect, test } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import type { PopupVisitRecord } from "../../components/interaction/popupVisit";
import Papa from "papaparse";
import { ensureSimTableBuilt } from "../sim/e2e/helpers/runSimTable";
import { describeResponseTime, frameGaps } from "./helpers/breakTiming";

const name = "letter-repeated-breaks-sim";
test.beforeAll(() => ensureSimTableBuilt({ name }));
test.setTimeout(120_000);

for (const { renderer, clickOnly } of [
  { renderer: "react", clickOnly: false },
  { renderer: "legacy", clickOnly: false },
  { renderer: "legacy", clickOnly: true },
]) {
  const mode = clickOnly ? "click-only" : "mixed";
  test(`V3: ${renderer} breaks with keyboard and ${mode} responses`, async ({
    page,
  }, testInfo) => {
    if (clickOnly) {
      // R2: block 1 starts the driver for the session. In block 2 disable
      // both typing and the per-condition simulation override in canType().
      await page.route("**/conditions/block_2.csv", async (route) => {
        const response = await route.fetch();
        const { data } = Papa.parse<Record<string, string>>(
          await response.text(),
          { header: true, skipEmptyLines: true },
        );
        expect(data).toHaveLength(1);
        data[0].responseTypedBool = "FALSE";
        data[0].simulateParticipantBool = "FALSE";
        await route.fulfill({ response, body: Papa.unparse(data) });
      });
    }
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
      // A key's clock resets on the flip, after the click origin is set.
      // Observe that reset without using the response or changing the clock.
      const keyboard = "/psychojs/src/core/Keyboard.js";
      const { Keyboard } = await import(keyboard);
      const start = Keyboard.prototype.start;
      let keyboardOnsetMs: number;
      Keyboard.prototype.start = function () {
        keyboardOnsetMs = performance.now() - this.clock.getTime() * 1000;
        return start.call(this);
      };
      w.framesMs = [];
      w.responses = [];
      function sample(time: number) {
        w.framesMs.push(time);
        w.frameRequest = requestAnimationFrame(sample);
      }
      w.frameRequest = requestAnimationFrame(sample);
      function record(event: Event, key: string) {
        if (!event.isTrusted) return;
        const response = {
          block: status.block,
          trial: status.trial,
          keyboardOnsetMs,
          input: event.type,
          key: key.toLowerCase(),
          requestedMs: letterTiming.targetRequestedTimestamp,
          confirmedMs: letterTiming.targetDrawnConfirmedTimestamp,
          startMs: letterTiming.targetStartSec * 1000,
          endMs: letterTiming.targetFinishSec * 1000,
          responseOnsetMs:
            event.type === "keydown"
              ? keyboardOnsetMs
              : showCharacterSetResponse.onsetTime,
          eventMs: event.timeStamp,
          receivedMs: performance.now(),
          bubbledMs: NaN,
        };
        w.responses.push(response);
        // Register during capture so the bubble listener runs after both
        // the character's click handler and PsychoJS's window key listener.
        window.addEventListener(
          event.type,
          (e) => {
            if (e === event) response.bubbledMs = performance.now();
          },
          { once: true },
        );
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
      if (clickOnly && index >= 5) {
        // The simulator normally starts each trial with Space. This block
        // requires a real click on the stationary central fixation.
        await page
          .locator(
            '#ee-state[data-phase="fixation"][data-current-function="trialInstructionRoutineEachFrame"]',
          )
          .waitFor({ state: "attached", timeout: 15000 });
        const { width, height } = page.viewportSize()!;
        await page.mouse.click(width / 2, height / 2);
      }
      const choice = await page.waitForFunction(
        (i) => (window as any).choices[i],
        index,
        { timeout: 30000 },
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
        browserRtMs: timing.eventMs - timing.responseOnsetMs,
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
      const previousInputMs = i ? report[i - 1].eventMs : 0;
      expect(timing.responseOnsetMs).toBeGreaterThan(previousInputMs);
      expect(timing.keyboardOnsetMs > previousInputMs).toBe(
        i < 5 || !clickOnly,
      );
      expect(timing.eventMs).toBeGreaterThan(timing.responseOnsetMs);
      // R1/R2. Bound the saved input by capture and bubbling, allowing
      // 0.1 ms for browser timer precision and clock conversion.
      expect(typeof timing.savedRtMs, "Missing or invalid key_resp.rt").toBe(
        "number",
      );
      const savedInputMs = timing.responseOnsetMs + timing.savedRtMs;
      expect(savedInputMs).toBeGreaterThanOrEqual(timing.receivedMs - 0.1);
      expect(savedInputMs).toBeLessThanOrEqual(timing.bubbledMs + 0.1);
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
  });
}
