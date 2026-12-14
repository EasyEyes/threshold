/**
 * @jest-environment node
 *
 * Context-loss trial invalidation — cross-kind coverage.
 *
 * The letter scenario (letterTrackingThrash.e2e.test.ts) proves the
 * addResponseIfTolerableError gate (rendererIntact check) and the letter
 * offset latch. This suite proves the SAME invariant through the other
 * wiring paths:
 *
 *   vernier — inline `isTrialGood` flip in trialRoutineEnd's staircase
 *             branch + the vernier `endRendererLossWindow()` offset site
 *             (trialKind reads bad+practice/trial there).
 *   rsvp    — the composed gate in _rsvpReading_trialRoutineEnd
 *             (`validForQuest && !rendererLostDuringTrial()`); no
 *             trialKind column, so the proof is trialGivenToQuest +
 *             questMean.
 *
 * All staircase kinds write questMeanBeforeThisTrialResponse (via
 * addTrialStaircaseSummariesToData) BEFORE addResponse, so an unchanged
 * QUEST pdf shows as IDENTICAL questMean on the bad row and the next
 * row of the same (single-condition) staircase.
 *
 * Loss trigger: a synthetic webglcontextlost dispatched on the live
 * canvas at the FIRST response phase (published from trialRoutineBegin
 * — after beginRendererLossWindow, ≥500 ms before the simulated
 * participant responds), i.e. deterministically inside trial 1's
 * stimulus window. Recovery stays enabled: the real rebuildRenderer runs
 * mid-trial and the run must still complete.
 *
 * OFF by default under `npm test`. Opt in with RUN_E2E=1.
 */

import { expect, describe, test } from "@jest/globals";
import { spawn } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import { chromium, type Browser } from "playwright";
import { ensureSimTableBuilt, type SimTableSpec } from "./helpers/runSimTable";
import { experimentIndexUrl } from "../../../server/simulate";
import {
  killProcessTree,
  spawnDevServer,
  stopDevServer,
} from "../../../server/devServer";
import { isSimConsoleNoise } from "../../../server/simNoiseFilter";
import { simE2EPort } from "./helpers/ports";
import { parseCsv, csvColumn } from "./helpers/csv";

const RUN_E2E = process.env.RUN_E2E === "1";
const ROOT = path.resolve(__dirname, "../../..");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface ScenarioOutcome {
  completed: boolean;
  lossDispatched: boolean;
  rendererRebuilt: boolean;
  invalidDistanceObserved: boolean;
  validDistanceAfterInvalidObserved: boolean;
  nonFiniteGeometryObserved: boolean;
  csv: string | null;
  consoleErrors: string[];
}

async function runLossInvalidationScenario(
  spec: SimTableSpec,
  /** Observable phase inside the trial window: "response" for most
   * kinds; reading/rsvpReading overwrite it with "reading" in the same
   * sync block of trialRoutineBegin (both run after
   * beginRendererLossWindow — either is deterministically in-window). */
  dispatchPhase: "response" | "reading" = "response",
  distanceFailureStage?: "stimulus" | "instruction" | "trialBegin",
): Promise<ScenarioOutcome> {
  const port = simE2EPort("ctxLossInvalidation", 0);
  const stubPort = simE2EPort("ctxLossInvalidation", 1);
  ensureSimTableBuilt(spec);
  // Outage immunity: serve phrases/glossary locally when the deployed
  // backend is down (same pattern as the other stub-backed suites).
  const stub = spawn(
    "node",
    ["tests/sim/e2e/helpers/backendStubServer.mjs", String(stubPort)],
    {
      cwd: ROOT,
      detached: true,
      stdio: "ignore",
      env: {
        ...process.env,
        EE_PHRASES_CACHE: path.join(ROOT, "examples/.cache/phrases.json"),
        EE_GLOSSARY_CACHE: path.join(ROOT, "examples/.cache/glossary.json"),
      },
    },
  );
  for (let i = 0; i < 30; i++) {
    try {
      const r = await fetch(
        `http://localhost:${stubPort}/.netlify/functions/phrases?pinned=x/y`,
      );
      if (r.ok) break;
    } catch {}
    if (i === 29) throw new Error("backend stub did not start");
    await sleep(500);
  }
  const server = spawnDevServer({
    port,
    experimentName: spec.name,
    cwd: ROOT,
  });
  let browser: Browser | undefined;
  const consoleErrorsRaw: string[] = [];
  const shortIoFailures = new Set<number>();
  const csvDownloads: string[] = [];
  try {
    for (let deadline = Date.now() + 120_000; ; ) {
      try {
        const r = await fetch(`http://localhost:${port}`);
        if (r.status < 500) break;
      } catch {}
      if (Date.now() > deadline)
        throw new Error(`dev server did not start (${spec.name})`);
      await sleep(1000);
    }
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
    });
    const page = await context.newPage();
    page.on("download", async (download) => {
      if (!download.suggestedFilename().endsWith(".csv")) return;
      const p = await download.path().catch(() => undefined);
      if (p) csvDownloads.push(fs.readFileSync(p, "utf8"));
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrorsRaw.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrorsRaw.push(String(err)));
    page.on("response", (res) => {
      if (
        res.url().includes("api.short.io") &&
        [402, 403].includes(res.status())
      )
        shortIoFailures.add(res.status());
      else if (res.status() >= 400)
        consoleErrorsRaw.push(`HTTP ${res.status()} ${res.url()}`);
    });
    await page.addInitScript((seed: number) => {
      window.__SIM_SEED__ = seed;
    }, 1);
    // Synthetic loss at the first dispatchPhase observation
    // (trialRoutineBegin publishes it after beginRendererLossWindow
    // opened the window).
    await page.addInitScript(
      ({
        phaseName,
        failureStage,
      }: {
        phaseName: string;
        failureStage?: "stimulus" | "instruction" | "trialBegin";
      }) => {
        let fired = false;
        const check = () => {
          const ph =
            document.getElementById("ee-state")?.getAttribute("data-phase") ??
            "";
          if (!fired && ph === phaseName) {
            fired = true;
            const w = window as any;
            const view = w.__eePsychoJS?.window?._renderer?.view;
            try {
              view?.dispatchEvent(new Event("webglcontextlost"));
              w.__lossDispatched = true;
              if (failureStage) {
                const observeGeometry = () => {
                  const value = w.__getViewingDistanceCm?.();
                  if (
                    value !== undefined &&
                    (typeof value !== "number" ||
                      !Number.isFinite(value) ||
                      value <= 0)
                  )
                    w.__nonFiniteGeometryObserved = true;
                  setTimeout(observeGeometry, 10);
                };
                observeGeometry();

                // The initial compatibility probe has already passed. Force
                // only the rebuild's renderer creation to fall back to 2D,
                // matching ShortBlackWhale077, while rebuildRenderer itself
                // still runs for real.
                const canvasPrototype = HTMLCanvasElement.prototype as any;
                const originalGetContext = canvasPrototype.getContext;
                canvasPrototype.getContext = function (
                  type: string,
                  ...args: any[]
                ) {
                  if (["webgl", "webgl2", "experimental-webgl"].includes(type))
                    return null;
                  return originalGetContext.call(this, type, ...args);
                };

                // Replay the field sequence: the NEXT trial sees a transient
                // divergent RC frame, then later trials receive valid data.
                const invalidTrial = Number(w.__getStatus().trial) + 1;
                const rc = w.__rc;
                if (failureStage === "trialBegin") {
                  // _instructionSetup overwrites currentFunction before the
                  // late distance read. Catch the synchronous state write
                  // that marks entry to trialRoutineBegin instead.
                  const originalSetAttribute = Element.prototype.setAttribute;
                  Element.prototype.setAttribute = function (
                    name: string,
                    value: string,
                  ) {
                    if (
                      this.id === "ee-state" &&
                      name === "data-current-function" &&
                      value === "trialRoutineBegin"
                    )
                      w.__trialBeginEntered = true;
                    return originalSetAttribute.call(this, name, value);
                  };
                }
                if (failureStage === "instruction") {
                  const simulated = rc.calibrationSimulatedBool;
                  Object.defineProperty(rc, "calibrationSimulatedBool", {
                    configurable: true,
                    get: () =>
                      Number(w.__getStatus().trial) === invalidTrial
                        ? false
                        : simulated,
                  });
                }
                const distance = (rc.viewingDistanceCm ??= { value: 45.6 });
                const finiteDistance = Number.isFinite(distance.value)
                  ? distance.value
                  : 45.6;
                Object.defineProperty(distance, "value", {
                  configurable: true,
                  get: () => {
                    const trial = Number(w.__getStatus().trial);
                    const lateTrialBegin =
                      failureStage === "trialBegin" &&
                      w.__trialBeginEntered === true;
                    if (
                      trial === invalidTrial &&
                      (failureStage !== "trialBegin" || lateTrialBegin)
                    ) {
                      w.__invalidDistanceObserved = true;
                      return Infinity;
                    }
                    if (trial > invalidTrial && w.__invalidDistanceObserved)
                      w.__validDistanceAfterInvalidObserved = true;
                    return finiteDistance;
                  },
                });
                const tracking = (rc.improvedDistanceTrackingData ??= {});
                const finiteNearest = tracking.nearestXYPx;
                Object.defineProperty(tracking, "nearestXYPx", {
                  configurable: true,
                  get: () =>
                    Number(w.__getStatus().trial) === invalidTrial
                      ? null
                      : finiteNearest,
                });
              }
            } catch (e) {
              w.__lossError = String(e);
            }
            return; // one-shot
          }
          setTimeout(check, 100);
        };
        check();
      },
      {
        phaseName: dispatchPhase,
        failureStage: distanceFailureStage,
      },
    );
    await page.goto(
      experimentIndexUrl(port, spec.name, {
        "preview-deploy": `http://localhost:${stubPort}`,
      }),
    );

    let completed = false;
    for (let deadline = Date.now() + 300_000; ; ) {
      if (Date.now() > deadline) break;
      completed = await page
        .evaluate(
          () =>
            document.getElementById("ee-state")?.getAttribute("data-phase") ===
            "complete",
        )
        .catch(() => false);
      if (completed) break;
      await sleep(500);
    }
    const lossDispatched = await page
      .evaluate(() => (window as any).__lossDispatched === true)
      .catch(() => false);
    const rendererRebuilt = await page
      .evaluate(() => (window as any).__rendererRebuilt === true)
      .catch(() => false);
    const invalidDistanceObserved = await page
      .evaluate(() => (window as any).__invalidDistanceObserved === true)
      .catch(() => false);
    const validDistanceAfterInvalidObserved = await page
      .evaluate(
        () => (window as any).__validDistanceAfterInvalidObserved === true,
      )
      .catch(() => false);
    const nonFiniteGeometryObserved = await page
      .evaluate(() => (window as any).__nonFiniteGeometryObserved === true)
      .catch(() => false);
    for (let deadline = Date.now() + 90_000; ; ) {
      if (Date.now() > deadline) break;
      if (csvDownloads.length > 0) break;
      await sleep(1000);
    }
    return {
      completed,
      lossDispatched,
      rendererRebuilt,
      invalidDistanceObserved,
      validDistanceAfterInvalidObserved,
      nonFiniteGeometryObserved,
      csv: csvDownloads.at(-1) ?? null,
      consoleErrors: consoleErrorsRaw.filter(
        (t) => !isSimConsoleNoise(t, shortIoFailures),
      ),
    };
  } finally {
    await browser?.close().catch(() => {});
    await stopDevServer(server, port);
    if (stub.pid) await killProcessTree(stub.pid, { graceMs: 1000 });
  }
}

/** Shared assertions: exactly one invalid trial, it is the FIRST served
 *  trial, QUEST's pdf never saw it (identical questMean into the next
 *  row of the same staircase), and the invalidation is named in a
 *  warning. Returns the parsed rows for kind-specific follow-ups. */
const assertInvalidation = (
  out: ScenarioOutcome,
  what: string,
): { rows: string[][]; given: string[]; badIdx: number } => {
  expect(out.completed).toBe(true);
  expect(out.lossDispatched).toBe(true);
  expect(out.rendererRebuilt).toBe(true);
  expect(out.csv).not.toBeNull();
  const rows = parseCsv(out.csv!);
  const given = csvColumn(rows, "trialGivenToQuest").map((c) =>
    c.toUpperCase(),
  );
  expect(given.filter((c) => c === "FALSE")).toHaveLength(1);
  const thisN = csvColumn(rows, "trials.thisN");
  const badIdx = given.findIndex((c) => c === "FALSE");
  const firstTrialN = Math.min(
    ...thisN.filter((n) => n !== "").map((n) => Number(n)),
  );
  expect(thisN[badIdx]).toBe(String(firstTrialN));
  // QUEST pdf untouched: the mean the next same-staircase row inherits
  // is bit-identical to the bad row's (a pdf update would move it).
  const questMean = csvColumn(rows, "questMeanBeforeThisTrialResponse");
  const nextIdx = given.findIndex((c, i) => i > badIdx && c === "TRUE");
  expect(nextIdx).toBeGreaterThan(-1);
  expect(questMean[nextIdx]).toBe(questMean[badIdx]);
  // Never silent: a warning names the invalidation.
  const warnings = csvColumn(rows, "warning").join("\n");
  expect(warnings).toMatch(/stimulus window/i);
  expect(warnings).not.toMatch(/Renderer rebuild failed/);
  expect(out.consoleErrors).toEqual([]);
  process.stdout.write(
    `CTXLOSS-INVALIDATION ${what} given=${JSON.stringify(given)} ` +
      `questMean=${JSON.stringify([questMean[badIdx], questMean[nextIdx]])} ` +
      `consoleErrs=${out.consoleErrors.length}\n`,
  );
  return { rows, given, badIdx };
};

const invalidDistanceSpec: SimTableSpec = {
  name: "rsvpReading-context-loss-distance-sim",
  resources: [
    {
      from: "texts/short-reading.txt",
      to: "texts/short-reading.txt",
    },
  ],
};

const assertInvalidDistanceReplay = (
  out: ScenarioOutcome,
  what: string,
): void => {
  const { rows, given, badIdx } = assertInvalidation(out, what);
  expect(out.invalidDistanceObserved).toBe(true);
  expect(out.validDistanceAfterInvalidObserved).toBe(true);
  expect(out.nonFiniteGeometryObserved).toBe(false);
  expect(given.filter((value) => value === "TRUE")).toHaveLength(3);
  const predictedDistances = csvColumn(rows, "viewingDistancePredictedCm");
  // The bad trial is retried, not silently served with desired/last-known cm.
  expect(predictedDistances[badIdx + 1]).toBe("");
  expect(csvColumn(rows, "canvasContextTypeAfterRebuild")).toContain("2d");
  const savedDistances = predictedDistances.filter(Boolean).map(Number);
  expect(savedDistances.length).toBeGreaterThan(0);
  expect(
    savedDistances.every((value) => Number.isFinite(value) && value > 0),
  ).toBe(true);
  const warnings = csvColumn(rows, "warning").join("\n");
  expect(warnings).toMatch(/viewingDistanceCm.*Infinity/);
  expect(warnings).toMatch(/skipping trial/i);
  expect(warnings).toMatch(/nearestXYPx null/);
  expect(csvColumn(rows, "error").join("\n")).not.toMatch(
    /_crash|validatePositiveFinite/,
  );
  expect(
    csvColumn(rows, "retryingThisTrialBool").some(
      (value) => value.toUpperCase() === "TRUE",
    ),
  ).toBe(true);
};

(RUN_E2E ? describe : describe.skip)(
  "context-loss trial invalidation across target kinds",
  () => {
    test("vernier (inline isTrialGood gate + offset latch)", async () => {
      const out = await runLossInvalidationScenario({
        name: "vernier-identify-sim",
      });
      const { rows, given, badIdx } = assertInvalidation(out, "vernier");
      // The inline staircase branches mark the row via trialKind
      // (bad + practice/trial — practice when the table runs
      // practice-until-correct, like this one's first serve).
      const kind = csvColumn(rows, "trialKind");
      expect(kind[badIdx]).toMatch(/^bad(practice|trial)$/);
      expect(given).toContain("TRUE");
    }, 420_000);

    test("rsvpReading (composed validForQuest gate)", async () => {
      const out = await runLossInvalidationScenario(
        {
          name: "rsvpReading-identify-sim",
          resources: [
            {
              from: "texts/short-reading.txt",
              to: "texts/short-reading.txt",
            },
          ],
        },
        "reading",
      );
      assertInvalidation(out, "rsvpReading");
    }, 420_000);

    test("rsvpReading field replay: invalid RC distance at stimulus generation skips, then recovers", async () => {
      const out = await runLossInvalidationScenario(
        invalidDistanceSpec,
        "reading",
        "stimulus",
      );
      assertInvalidDistanceReplay(out, "rsvp-invalid-distance-stimulus");
    }, 420_000);

    test("rsvpReading adversarial: invalid RC distance first appearing at trialRoutineBegin must not poison geometry", async () => {
      const out = await runLossInvalidationScenario(
        invalidDistanceSpec,
        "reading",
        "trialBegin",
      );
      assertInvalidDistanceReplay(out, "rsvp-invalid-distance-trial-begin");
    }, 420_000);

    test("rsvpReading field replay: invalid RC distance at instruction setup skips, then recovers", async () => {
      const out = await runLossInvalidationScenario(
        invalidDistanceSpec,
        "reading",
        "instruction",
      );
      assertInvalidDistanceReplay(out, "rsvp-invalid-distance-instruction");
    }, 420_000);
  },
);
