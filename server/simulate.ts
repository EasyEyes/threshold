/**
 * External Playwright-based simulation CLI.
 *
 * Observer-only: does NOT drive the experiment. The in-browser
 * simulatedParticipant.ts is the single source of truth — this script only
 * starts a dev server, opens the page, and reports what happened via the
 * #ee-state DOM element + console messages.
 *
 * Usage:
 *   npm run simulate -- <experimentName> [--seed=N] [--headless]
 *                                        [--json] [--screenshots]
 *                                        [--port=N] [--stuck-timeout-ms=N]
 *                                        [--interactive]
 *
 * Defaults: headless=on, seed=1, json=off, screenshots=off.
 * Output (text mode): token-efficient key=value lines for LLM consumption.
 * Output (json mode): one JSON object with the full SimulateResult.
 *
 * This module is NOT imported by threshold.js or any browser code.
 */

import { chromium } from "@playwright/test";
import type { Page, BrowserContext } from "@playwright/test";
import type { EventEnvelope } from "./diffEvents";
import { mkdirSync, appendFileSync, readFileSync } from "fs";
import * as path from "path";
import * as os from "os";
// Value imports carry the .ts extension: this module is loaded by Node's
// --experimental-strip-types (drill/simulate CLIs), which resolves no
// extensionless specifier. tsc rejects the extension (TS5097).
// @ts-expect-error extension required at runtime
import { isSimConsoleNoise } from "./simNoiseFilter.ts";
import {
  findFreePort,
  pollUrl,
  spawnDevServer,
  stopDevServer,
  // @ts-expect-error extension required at runtime
} from "./devServer.ts";
// @ts-expect-error extension required at runtime
import { EVAL_FETCH_EVENTS, unmarkNonFinite } from "./nonfiniteMark.ts";
import {
  COVERAGE_STORAGE_KEY,
  coverageDirFor,
  coverageEnabled,
  harvestBrowserCoverage,
  installCoveragePersister,
  parseCoverageJson,
  // @ts-expect-error extension required at runtime
} from "./coverage/harvest.ts";

// @ts-expect-error extension required at runtime
export { killProcessTree } from "./devServer.ts";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SimulateOptions {
  headless?: boolean;
  port?: number;
  seed?: number;
  /** Extra query params appended to the experiment URL (e.g. { chaos: "3" }). */
  urlParams?: Record<string, string>;
  stuckTimeoutMs?: number;
  /** Hard wall-clock cap on the observation loop. Reaching it ends the run
   *  with status "timeout" (a runaway trial loop can otherwise poll for many
   *  minutes). Unset = no cap. */
  deadlineMs?: number;
  /** Page-ready budget (ms). Fuzz/drill tiers raise it: under load the 60 s
   *  default turns a slow first paint into a phantom timeout finding. */
  startupTimeoutMs?: number;
  /** Force istanbul harvesting even when EE_COVERAGE is unset (fuzz tier). */
  coverageBool?: boolean;
  screenshotDir?: string;
  /**
   * Screenshot every distinct screen (phase/trial/dialog/instruction-text
   * change) into screenshotDir, named NN-phase-trial.png. Default false:
   * screenshot only first sight of each response/reading trial.
   */
  screenshotOnChangeBool?: boolean;
  /** Working directory for the dev server (default: process.cwd()). The A/B
   * harness (server/abSimulate.ts) uses this to run a git worktree of a ref. */
  cwd?: string;
  /** JSONL event log file path. Always on; pass /dev/null to disable. */
  jsonlPath?: string;
  /** Record the whole run as a .webm screen recording (saved next to
   * screenshotDir when set, else OS temp). Path lands in result.videoPath. */
  video?: boolean;
  /** Injected in-page as window.__SIM_OPTIONS__ before any script runs.
   * Consumed by simulatedParticipant stubs (soundOutputPolicy, deviceScript,
   * simNoSinkSupport). */
  simOptions?: Record<string, unknown>;
  /** Directory for browser coverage dumps. Defaults to EE_COVERAGE_DIR or
   * <cwd>/coverage/browser; only used when EE_COVERAGE=1. */
  coverageDir?: string;
}

export interface SimulateResult {
  /** "timeout" = the caller-supplied deadlineMs cap stopped the run. */
  status: "completed" | "failed" | "incomplete" | "timeout";
  /** Dev-server port actually used (auto-picked when the caller gave none). */
  port: number;
  trialsCompleted: number;
  trialsTotal: number;
  responseStrategy: "typed" | "clicked" | "keypad";
  consoleErrors: string[];
  sweetAlertPopups: string[];
  /** Title texts of custom EasyEyes popups (#threshold-container) seen. */
  eePopupTitles: string[];
  /** One record per popup, including repeated titles and interrupted visits. */
  eePopupVisits: Array<{
    id: number;
    kind: "break" | "summary";
    openedAtMs: number;
    readyAtMs?: number;
    outcome?: "completed" | "cancelled" | "failed";
    disposedAtMs?: number;
  }>;
  /** Visible compatibility-report ✓/✗ checklist contents (report page). */
  compatFactTexts: string[];
  /** Full texts of Swal popups, recorded in-page by the simulated participant. */
  swalPopupTexts: string[];
  /** Texts of visible instruction overlays (.ee-html-text-stim), recorded in-page. */
  instructionTexts: string[];
  /** Instruction-overlay text → fontFamily at show time, recorded in-page. */
  instructionFonts: Record<string, string>;
  warnings: string[];
  /** Downloaded data files (filename → content), e.g. the results CSV. */
  csvFiles: Record<string, string>;
  /** Ground truth: setSinkId calls recorded in-page
   * ({target, deviceId, label, tMs since boot}). */
  sinkCalls: Array<Record<string, unknown>>;
  /** Ground truth: HTMLMediaElement.play calls ({src, id, tMs}). */
  mediaPlays: Array<Record<string, unknown>>;
  /** Per-trial MultiStairHandler/QuestHandler internals recorded in-page at
   * every letter trialRoutineEnd (components/loopTrailSnapshot.ts), for
   * iterator-safety invariant checks in e2e tests. Empty when not simulating. */
  loopTrail: Array<Record<string, unknown>>;
  /** Ground truth: sim driver actions on the sound-output step
   * (select / test-button / quit / proceed). */
  soundOutputActions: Array<Record<string, unknown>>;
  /** Path to the .webm screen recording when options.video was set. */
  videoPath: string | null;
  /** The __eeEvents event stream fetched at run end (empty when not
   * simulated or the run died before boot). Envelope order = seq. */
  events: EventEnvelope[];
  /** Browser coverage dump written when EE_COVERAGE=1, else null. */
  coverageFile?: string | null;
  /** Merged istanbul counters for this run (coverageBool tier), else absent. */
  coverage?: Record<string, unknown>;
  seed: number;
  durationMs: number;
}

interface EEState {
  phase: string | null;
  /** Completion seen in the event log (authoritative; see readEEState). */
  eeComplete: boolean;
  /** First error.reported message from the event log, if any. */
  eeError: string | null;
  trial: string | null;
  trialTotal: string | null;
  block: string | null;
  responseTyped: boolean;
  validCharsTyped: string;
  responseClicked: boolean;
  validCharsClicked: string;
  keypadUrl: string | null;
  correctResponse: string | null;
  simulationModel: string | null;
  trialLevel: string | null;
  simulationThreshold: string | null;
  simulationBeta: string | null;
  simulationDelta: string | null;
  thresholdProportionCorrect: string | null;
  // One-shot boot metadata (publishBootEvent).
  experimentName: string | null;
  blockCount: string | null;
  conditionCount: string | null;
  language: string | null;
  seed: string | null;
  // Per-block metadata (publishBlockBegin).
  blockCondition: string | null;
  enabled: string | null;
  blockTotal: string | null;
  // Per-trial condition metadata (threshold.js condition-level read).
  conditionName: string | null;
  targetKind: string | null;
  targetTask: string | null;
  // Function-trace + error surfaces.
  currentFunction: string | null;
  error: string | null;
  // Summary (publishSummary on completion).
  trialsCompleted: string | null;
  trialsTotal: string | null;
  blocksSkipped: string | null;
  warnings: string | null;
  /** Persistent completion flag (window.__SIM_COMPLETE__). Survives page reloads. */
  simComplete?: boolean;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function readEEState(page: Page): Promise<EEState> {
  // Evaluated as a STRING so the source reaches the page verbatim under any
  // Node loader: tsx's CJS transform wraps named inner arrows (const get = …)
  // with a __name helper that is undefined inside the browser.
  return (await page.evaluate(`(() => {
    const s = document.getElementById("ee-state");
    const get = (k) => (s ? s.getAttribute(k) : null);
    // Event-sourced completion/error: the event log is authoritative — the
    // attribute mirror may lag or vanish (element recreation, teardown).
    const evs = window.__eeEvents || [];
    let eeComplete = false;
    let eeError = null;
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i] && evs[i].e;
      if (e && e.type === "phase.entered" && e.phase === "complete") eeComplete = true;
      if (e && e.type === "error.reported" && eeError === null)
        eeError = String(e.message == null ? "<no message>" : e.message);
    }
    return {
      eeComplete: eeComplete,
      eeError: eeError,
      phase: get("data-phase"),
      trial: get("data-trial"),
      trialTotal: get("data-trial-total"),
      block: get("data-block"),
      responseTyped: get("data-response-typed") === "true",
      validCharsTyped: get("data-valid-chars-typed") == null ? "" : get("data-valid-chars-typed"),
      responseClicked: get("data-response-clicked") === "true",
      validCharsClicked: get("data-valid-chars-clicked") == null ? "" : get("data-valid-chars-clicked"),
      keypadUrl: get("data-keypad-url"),
      correctResponse: get("data-correct-response"),
      simulationModel: get("data-simulation-model"),
      trialLevel: get("data-trial-level"),
      simulationThreshold: get("data-simulation-threshold"),
      simulationBeta: get("data-simulation-beta"),
      simulationDelta: get("data-simulation-delta"),
      thresholdProportionCorrect: get("data-threshold-proportion-correct"),
      experimentName: get("data-experiment-name"),
      blockCount: get("data-block-count"),
      conditionCount: get("data-condition-count"),
      language: get("data-language"),
      seed: get("data-seed"),
      blockCondition: get("data-block-condition"),
      enabled: get("data-enabled"),
      blockTotal: get("data-block-total"),
      conditionName: get("data-condition-name"),
      targetKind: get("data-target-kind"),
      targetTask: get("data-target-task"),
      currentFunction: get("data-current-function"),
      error: get("data-error"),
      trialsCompleted: get("data-trials-completed"),
      trialsTotal: get("data-trials-total"),
      blocksSkipped: get("data-blocks-skipped"),
      warnings: get("data-warnings"),
      simComplete:
        window.__SIM_COMPLETE__ === true ||
        sessionStorage.getItem("__SIM_COMPLETE__") === "1",
    };
  })()`)) as EEState;
}

/** Iteration budget for the simulate loop. `trialTotal` is BLOCK-local and
 * per-trial iteration cost varies by block type (reading pages, Q&A
 * questions), so a fixed estimate cannot bound the whole experiment.
 * Budget instead for remaining work on top of progress so far; the
 * stuck-detector (not this cap) is the runaway guard. */
export const iterationBudget = (
  iterSoFar: number,
  remainingBlocks: number,
  trialsTotal: number,
): number =>
  Math.max(
    iterSoFar + 600,
    iterSoFar +
      100 +
      Math.max(remainingBlocks, 0) * Math.max(trialsTotal, 0) * 5,
  );

export const deadlineRemainingMs = (
  deadlineMs: number | undefined,
  startedAt: number,
  now = Date.now(),
): number =>
  deadlineMs === undefined ? Infinity : deadlineMs - (now - startedAt);

/** A startup wait must consume the same budget as the observation loop. */
export const cappedWaitMs = (
  configuredMs: number,
  startedAt: number,
  deadlineMs: number | undefined,
  now = Date.now(),
): number =>
  Math.max(
    1,
    Math.min(configuredMs, deadlineRemainingMs(deadlineMs, startedAt, now)),
  );

// ---------------------------------------------------------------------------
// Main simulation
// ---------------------------------------------------------------------------

// Navigate directly to the generated example's index.html with
// ?preview-deploy so the runtime fetches glossary/phrases from production:
// the bare-localhost navigation 302-redirects (dropping query params), and
// the localhost:8888 netlify-dev probe can hang when no such server runs.
export function experimentIndexUrl(
  port: number,
  experimentName: string,
  urlParams: Record<string, string> = {},
): string {
  const base = `http://localhost:${port}/examples/generated/${experimentName}/index.html`;
  const usp = new URLSearchParams({
    "preview-deploy": "https://easyeyes.app",
    ...urlParams,
  });
  return `${base}?${usp.toString()}`;
}

export async function simulate(
  experimentName: string,
  options: SimulateOptions = {},
): Promise<SimulateResult> {
  const {
    headless = true,
    port: requestedPort,
    seed = 1,
    stuckTimeoutMs = 20000,
    deadlineMs,
    startupTimeoutMs,
    coverageBool = false,
    screenshotDir,
    screenshotOnChangeBool = false,
    cwd,
    jsonlPath,
    video = false,
    simOptions,
    coverageDir,
    urlParams,
  } = options;

  const coverageOut =
    coverageDir ??
    (coverageBool || coverageEnabled()
      ? coverageDirFor(cwd ?? process.cwd())
      : null);
  // No explicit port → a free one: the caller (or a person) may well have a dev
  // server on 5500 that must not be killed.
  const port = requestedPort ?? (await findFreePort());

  if (screenshotDir) mkdirSync(screenshotDir, { recursive: true });

  const consoleErrors: string[] = [];
  const sweetAlertPopups: string[] = [];
  const eePopupTitles: string[] = [];
  const compatFactTexts: string[] = [];
  const swalPopupTexts: string[] = [];
  const instructionTexts: string[] = [];
  const instructionFonts: Record<string, string> = {};
  const warnings: string[] = [];
  let trialsCompleted = 0;
  let trialsTotal = 0;
  let responseStrategy: "typed" | "clicked" | "keypad" = "typed";
  const startedAt = Date.now();

  const server = spawnDevServer({
    port,
    experimentName,
    cwd: cwd ?? process.cwd(),
    logFile: "/tmp/simulate-server.log",
    // Only an explicitly requested port is reclaimed; an auto-picked one is
    // by definition free, and killing a stranger's server is not acceptable.
    reclaimPort: requestedPort !== undefined,
  });

  const result: SimulateResult = {
    status: "failed",
    port,
    trialsCompleted: 0,
    trialsTotal: 0,
    responseStrategy: "typed",
    consoleErrors,
    sweetAlertPopups,
    eePopupTitles,
    eePopupVisits: [],
    compatFactTexts,
    swalPopupTexts,
    instructionTexts,
    instructionFonts,
    warnings,
    csvFiles: {},
    sinkCalls: [],
    mediaPlays: [],
    loopTrail: [],
    soundOutputActions: [],
    events: [],
    videoPath: null,
    seed,
    durationMs: 0,
  };

  // --enable-precise-memory-info: Playwright's bundled Chromium freezes
  // performance.memory at one stale value (unlike real Chrome), which makes
  // the experiment's heap CSVs (`heapUsedBeforeDrawing (MB)`) constant.
  const browser = await chromium.launch({
    headless,
    args: ["--enable-precise-memory-info"],
  });
  const videoDir = screenshotDir
    ? path.join(screenshotDir, "_video")
    : path.join(os.tmpdir(), "easyeyes-sim", "video");
  if (video) mkdirSync(videoDir, { recursive: true });
  const context: BrowserContext = await browser.newContext(
    video ? { recordVideo: { dir: videoDir } } : {},
  );

  // Inject __SIM_SEED__ before any page script runs.
  // (FFmpeg.wasm uses the vite-served local @ffmpeg/core automatically on
  // localhost — see getFFmpeg in imageAndVideoGeneration.js.)
  await context.addInitScript((s: number) => {
    (window as any).__SIM_SEED__ = s;
  }, seed);
  // Accumulate istanbul coverage across navigations; only when instrumented.
  if (coverageOut) {
    await context.addInitScript(installCoveragePersister, COVERAGE_STORAGE_KEY);
  }
  if (simOptions) {
    await context.addInitScript((o: Record<string, unknown>) => {
      (window as any).__SIM_OPTIONS__ = o;
    }, simOptions);
  }
  // Deterministic device facts for early-compatibility E2E. These are
  // test-only browser overrides; production RC/device detection is unchanged.
  const compatibilityDevice = (simOptions as any)?.compatibilityDevice;
  if (compatibilityDevice) {
    await context.addInitScript((device: Record<string, unknown>) => {
      if ("deviceMemory" in device) {
        Object.defineProperty(navigator, "deviceMemory", {
          configurable: true,
          get: () => device.deviceMemory,
        });
      }
      // Screen geometry and a deterministic user agent, so browser/OS
      // identity and screen-size requirements can be exercised for real.
      if (device.screen && Array.isArray(device.screen)) {
        const [width, height] = device.screen as [number, number];
        Object.defineProperty(window.screen, "width", {
          configurable: true,
          get: () => width,
        });
        Object.defineProperty(window.screen, "height", {
          configurable: true,
          get: () => height,
        });
      }
      if (typeof device.userAgent === "string") {
        Object.defineProperty(navigator, "userAgent", {
          configurable: true,
          get: () => device.userAgent,
        });
      }
      if (
        device.webglSupported === false ||
        device.float16Supported === false
      ) {
        const proto = HTMLCanvasElement.prototype as any;
        const original = proto.getContext;
        const webglKinds = ["webgl2", "webgl", "experimental-webgl"];
        proto.getContext = function (kind: string, ...args: unknown[]) {
          if (device.webglSupported === false && webglKinds.includes(kind))
            return null;
          const context = original.call(this, kind, ...args);
          if (
            context &&
            device.float16Supported === false &&
            webglKinds.includes(kind)
          ) {
            // Hide the two capabilities used by the production float16 probe.
            Object.defineProperty(context, "drawingBufferStorage", {
              configurable: true,
              value: undefined,
            });
            Object.defineProperty(context, "RGBA16F", {
              configurable: true,
              value: undefined,
            });
          }
          return context;
        };
      }
    }, compatibilityDevice);
  }
  // Sim option improvedDistanceTrackingNearestXYPx: [xPx, yPx] in rc's own
  // convention (top-left origin, y down). Installed as an init script (not in
  // simulatedParticipant.ts) so it works identically on any ref — the A/B
  // harness runs old code at --ref where repo-side hooks don't exist.
  const ndt = (simOptions as any)?.improvedDistanceTrackingNearestXYPx;
  if (Array.isArray(ndt)) {
    await context.addInitScript((nearestXYPx: number[]) => {
      const apply = () => {
        const rc = (window as any).RemoteCalibrator;
        if (rc) rc.improvedDistanceTrackingData = { nearestXYPx };
        else setTimeout(apply, 100);
      };
      apply();
    }, ndt);
  }

  const page = await context.newPage();
  // CSV download detection — the most reliable completion signal. PsychoJS
  // triggers a data-file download when the experiment finishes. This fires
  // even if the page reloads immediately after, unlike ee-state polling.
  let downloadDetected = false;
  const csvFiles: Record<string, string> = {};
  // Settle these before browser.close(): download.path() resolves only after
  // the file lands, and closing first can orphan the read (empty csvFiles).
  const csvReads: Promise<void>[] = [];
  page.on("download", (download) => {
    // Only the experiment's final CSV save signals completion. Other
    // downloads (e.g. the consent/debrief PDF a real-study table displays)
    // must not be mistaken for the end of the experiment.
    if (download.suggestedFilename().endsWith(".csv")) downloadDetected = true;
    csvReads.push(
      download
        .path()
        .then((p) => {
          if (p && download.suggestedFilename().endsWith(".csv")) {
            csvFiles[download.suggestedFilename()] = readFileSync(p, "utf8");
          }
        })
        .catch(() => {}),
    );
  });

  // Console + page-error listeners. Filter out vite HMR noise and CDN
  // warnings that aren't experiment errors. Console text is URL-blind, so
  // short.io 402/403 failures count as noise only when that exact status
  // was observed from api.short.io (see server/simNoiseFilter.ts).
  const shortIoFailures = new Set<number>();
  page.on("response", (response) => {
    if (
      [402, 403].includes(response.status()) &&
      response.url().includes("api.short.io")
    ) {
      shortIoFailures.add(response.status());
    }
  });
  const isNoise = (text: string): boolean =>
    isSimConsoleNoise(text, shortIoFailures);

  page.on("console", (msg) => {
    const t = msg.type();
    const text = msg.text();
    if (isNoise(text)) return;
    if (t === "error") consoleErrors.push(text);
    if (jsonlPath) {
      appendFileSync(
        jsonlPath,
        JSON.stringify({ ts: Date.now(), kind: "console", level: t, text }) +
          "\n",
      );
    }
  });
  page.on("pageerror", (err) => {
    const msg = `pageerror: ${err.message}`;
    consoleErrors.push(msg);
    if (jsonlPath) {
      appendFileSync(
        jsonlPath,
        JSON.stringify({
          ts: Date.now(),
          kind: "error",
          text: msg,
          stack: err.stack?.split("\n").slice(0, 6).join("\n"),
        }) + "\n",
      );
    }
  });

  // JSONL event logger: appends one JSON object per line for every state change.
  let lastLoggedKey = "";
  const logStateEvent = (state: EEState) => {
    if (!jsonlPath) return;
    const key = `${state.phase}:${state.trial}:${state.currentFunction ?? ""}`;
    if (key === lastLoggedKey) return;
    lastLoggedKey = key;
    appendFileSync(
      jsonlPath,
      JSON.stringify({ ts: Date.now(), kind: "state", ...state }) + "\n",
    );
  };
  if (jsonlPath) {
    appendFileSync(
      jsonlPath,
      JSON.stringify({
        ts: Date.now(),
        kind: "run-start",
        seed,
        headless,
      }) + "\n",
    );
  }

  try {
    await pollUrl(
      `http://localhost:${port}`,
      100,
      cappedWaitMs(30000, startedAt, deadlineMs),
    );
    // 'commit' returns as soon as the first HTTP response is received,
    // avoiding waits for slow CDN scripts (Sentry, 51degrees, peer.easyeyes.app…)
    await page.goto(experimentIndexUrl(port, experimentName, urlParams), {
      waitUntil: "commit",
      timeout: cappedWaitMs(30000, startedAt, deadlineMs),
    });

    // Wait until ee-state exists and has a non-loading phase (budget is
    // configurable — the fuzz/drill tiers raise it against load flakes).
    await page.waitForFunction(
      () => {
        const s = document.getElementById("ee-state");
        const phase = s?.getAttribute("data-phase");
        return !!phase && phase !== "loading";
      },
      null,
      {
        timeout: cappedWaitMs(startupTimeoutMs ?? 60000, startedAt, deadlineMs),
        polling: 300,
      },
    );

    // Observer-only loop. Watch state transitions until "complete" or stuck.
    let lastPhase: string | null = null;
    let lastTrial: string | null = null;
    let lastFunction: string | null = null;
    let stuckSince: number | null = null;
    const screenshottedKeys = new Set<string>();
    let lastChangeScreenshotSig = "";
    let changeScreenshotN = 0;
    let maxIter = 600;
    let iter = 0;

    while (iter++ < maxIter) {
      // Mid-navigation (HMR reload, post-completion reload) destroys the
      // execution context — skip the tick instead of crashing the run.
      let state: EEState;
      try {
        state = await readEEState(page);
      } catch (e) {
        if (process.env.SIM_DEBUG)
          console.log(
            `[sim] iter=${iter} readEEState threw: ${String(e).slice(0, 150)}`,
          );
        await page.waitForTimeout(100);
        continue;
      }
      logStateEvent(state);
      const phase = state.phase;

      if (process.env.SIM_DEBUG && iter % 20 === 0)
        console.log(
          `[sim] iter=${iter} phase=${phase} trial=${state.trial} ` +
            `err=${state.error ?? ""} complete=${state.simComplete ?? false}`,
        );

      if (state.trialTotal) {
        trialsTotal = parseInt(state.trialTotal) || 0;
      }
      if (state.trial) {
        trialsCompleted = parseInt(state.trial) || 0;
      }
      // `trialTotal` is BLOCK-local; extend the budget by the remaining
      // blocks' estimated work on top of progress so far, so multi-block
      // tables don't exhaust the loop mid-experiment.
      const blockCount = parseInt(state.blockCount ?? "") || 0;
      const block = parseInt(state.block ?? "1") || 1;
      maxIter = iterationBudget(
        iter,
        Math.max(blockCount - block + 1, 1),
        trialsTotal,
      );

      // Error takes priority over completion — a crash is not a success.
      if (state.error || state.eeError) {
        result.status = "failed";
        consoleErrors.push(`Experiment error: ${state.error ?? state.eeError}`);
        break;
      }

      if (
        state.simComplete ||
        phase === "complete" ||
        state.eeComplete ||
        downloadDetected
      ) {
        result.status = "completed";
        if (trialsCompleted === 0 && trialsTotal > 0) {
          trialsCompleted = trialsTotal;
        }
        break;
      }

      if (deadlineMs && Date.now() - startedAt > deadlineMs) {
        result.status = "timeout";
        warnings.push(
          `deadline exceeded after ${Math.round(
            (Date.now() - startedAt) / 1000,
          )}s at phase=${phase} trial=${state.trial ?? "?"} ` +
            `(${trialsCompleted}/${trialsTotal} trials)`,
        );
        break;
      }

      // Stuck detection. currentFunction participates: long sub-flows that
      // stay in one phase (the ~30 s Huggins check) publish per-trial
      // function progress, which must reset the stuck clock.
      if (
        phase === lastPhase &&
        state.trial === lastTrial &&
        state.currentFunction === lastFunction
      ) {
        if (!stuckSince) stuckSince = Date.now();
        else if (Date.now() - stuckSince > stuckTimeoutMs) {
          warnings.push(`Stuck at phase=${phase}, trial=${state.trial}`);
          // Self-diagnosing hangs: dump the visible DOM text so the run log
          // shows WHAT the participant was looking at (popup text, button
          // labels) without a human re-running with --interactive.
          try {
            const visText: string = await page.evaluate(() => {
              const vis = (el: Element) =>
                (el as HTMLElement).offsetParent !== null;
              const parts: string[] = [];
              const swal = document.querySelector(".swal2-popup");
              if (swal && vis(swal))
                parts.push("[Swal] " + (swal.textContent || "").trim());
              const ee = document.getElementById("threshold-container");
              if (ee && vis(ee))
                parts.push("[EE-popup] " + (ee.textContent || "").trim());
              parts.push(
                "[body] " +
                  (document.body.innerText || "").trim().slice(0, 500),
              );
              return parts.join("\n");
            });
            if (visText)
              warnings.push(`Stuck screen: ${visText.slice(0, 700)}`);
          } catch {}
          result.status = "incomplete";
          break;
        }
      } else {
        stuckSince = null;
        lastPhase = phase;
        lastTrial = state.trial;
        lastFunction = state.currentFunction;
      }

      // Optional screenshot at first sight of each new trial/response
      if (screenshotDir && (phase === "response" || phase === "reading")) {
        const key = `${state.trial ?? iter}`;
        if (!screenshottedKeys.has(key)) {
          screenshottedKeys.add(key);
          const p = path.join(
            screenshotDir,
            `trial-${String(key).padStart(3, "0")}.png`,
          );
          try {
            const buf = await page.screenshot();
            (await import("fs")).writeFileSync(p, buf);
          } catch (e) {
            warnings.push(`Screenshot failed (trial ${key}): ${e}`);
          }
        }
      }

      // Optional screenshot of every DISTINCT screen: fires when the phase,
      // trial, visible instruction-overlay text, or visible Swal text changes.
      // Used by the A/B harness (server/abSimulate.ts) to capture comparable
      // screens across two versions of the code.
      if (screenshotDir && screenshotOnChangeBool) {
        try {
          const [instrText, swalText]: string[] = await page.evaluate(() => {
            const visible = (el: Element) =>
              (el as HTMLElement).offsetParent !== null;
            const instr = Array.from(
              document.querySelectorAll(".ee-html-text-stim"),
            )
              .filter(visible)
              .map((e) => e.textContent?.trim() ?? "")
              .join("|");
            const swal = document.querySelector(".swal2-popup");
            const swalText =
              swal && visible(swal) ? swal.textContent?.trim() ?? "" : "";
            return [instr, swalText];
          });
          const sig = `${phase}:${state.trial}:${instrText}:${swalText}`;
          if (sig !== lastChangeScreenshotSig) {
            lastChangeScreenshotSig = sig;
            changeScreenshotN++;
            // Let fade-in animations (Swal showClass: "fade-in") finish so
            // the captured screen is fully opaque.
            await page.waitForTimeout(400);
            const slug = [phase, state.trial ? `t${state.trial}` : ""]
              .filter(Boolean)
              .join("-")
              .replace(/[^a-zA-Z0-9_-]/g, "_");
            const p = path.join(
              screenshotDir,
              `${String(changeScreenshotN).padStart(2, "0")}-${slug}.png`,
            );
            const buf = await page.screenshot();
            (await import("fs")).writeFileSync(p, buf);
          }
        } catch (e) {
          warnings.push(`Change-screenshot failed: ${e}`);
        }
      }

      // Detect SweetAlert popups — record but don't act (simulator handles them).
      try {
        const popup = page.locator(".swal2-popup");
        if (await popup.isVisible({ timeout: 100 })) {
          const text = (await popup.textContent()) ?? "";
          if (!sweetAlertPopups.includes(text.trim())) {
            sweetAlertPopups.push(text.trim());
          }
        }
      } catch {}

      // Detect custom EasyEyes popups (popup.js: #threshold-container), e.g.
      // the end-of-block percent-correct or take-a-break popup. The popup
      // may open and close between observer polls, so the authoritative
      // record is window.__simEePopupTitles, written by the in-page
      // simulated participant (read after the loop); this is a fallback.
      try {
        const eePopup = page.locator("#threshold-container");
        if (await eePopup.isVisible({ timeout: 100 })) {
          const text =
            (await page.locator("#threshold-title").textContent()) ?? "";
          if (text.trim() && !eePopupTitles.includes(text.trim())) {
            eePopupTitles.push(text.trim());
          }
        }
      } catch {}

      // Response strategy tracking (informational only)
      if (phase === "response") {
        if (state.responseClicked) responseStrategy = "clicked";
        else if (state.responseTyped) responseStrategy = "typed";
      }

      await page.waitForTimeout(100);
    }

    if (result.status === "failed" && trialsCompleted > 0) {
      result.status = "incomplete";
    }

    // Authoritative popup record: written in-page by the simulated
    // participant, which sees every popup regardless of observer polling.
    try {
      result.eePopupVisits = await page.evaluate(
        () => (window as any).__simEePopupVisits ?? [],
      );
      const titles: string[] = await page.evaluate(
        () => (window as any).__simEePopupTitles ?? [],
      );
      for (const t of titles) {
        if (t && !eePopupTitles.includes(t)) eePopupTitles.push(t);
      }
      const factTexts: string[] = await page.evaluate(
        () => (window as any).__simCompatFactTexts ?? [],
      );
      for (const t of factTexts) {
        if (t && !compatFactTexts.includes(t)) compatFactTexts.push(t);
      }
      const swalTexts: string[] = await page.evaluate(
        () => (window as any).__simSwalPopupTexts ?? [],
      );
      for (const t of swalTexts) {
        if (t && !swalPopupTexts.includes(t)) swalPopupTexts.push(t);
      }
      const instrTexts: string[] = await page.evaluate(
        () => (window as any).__simInstructionTexts ?? [],
      );
      for (const t of instrTexts) {
        if (t && !instructionTexts.includes(t)) instructionTexts.push(t);
      }
      const instrFonts: Record<string, string> = await page.evaluate(
        () => (window as any).__simInstructionFonts ?? {},
      );
      Object.assign(instructionFonts, instrFonts);
      // Sound-output ground truth (installAudioOutputStub in
      // simulatedParticipant.ts). Sink/media timelines + driver actions.
      try {
        const gt = await page.evaluate(
          () => (window as any).__simGroundTruth?.() ?? null,
        );
        if (gt) {
          // Single pull at end-of-run: assign wholesale. (The previous
          // content-dedupe collapsed two same-ms barks/sink calls into one —
          // timestamps are not unique keys.)
          result.sinkCalls = gt.sinkCalls ?? [];
          result.mediaPlays = gt.mediaPlays ?? [];
          result.soundOutputActions = gt.soundOutputActions ?? [];
        }
      } catch {}
      // Camera-scenario ground truth (simulatedParticipant act loop):
      // every Swal click the simulated participant made in the camera
      // pipeline (permission Proceed, no-camera Try Again/OK …).
      try {
        const swalClicks = await page.evaluate(
          () => (window as any).__simSwalClicks ?? [],
        );
        if (Array.isArray(swalClicks))
          (result as any).swalClicks = swalClicks as never[];
      } catch {}
      // Loop-internals trail (components/loopTrailSnapshot.ts), recorded
      // at every letter trialRoutineEnd by threshold.js when simulating.
      try {
        const trail = await page.evaluate(
          () => (window as any).__simLoopTrail ?? [],
        );
        if (Array.isArray(trail)) result.loopTrail = trail;
      } catch {}
      // Event stream (components/eventStream/eventLog.ts) — the substrate
      // for determinism drills and diff:events. Fetched as a STRING with a
      // non-finite marker replacer: Playwright's JSON boundary would turn
      // NaN/Infinity into null and blind the non-finite oracle.
      try {
        const raw = await page.evaluate(EVAL_FETCH_EVENTS);
        const events = unmarkNonFinite(JSON.parse(String(raw)));
        if (Array.isArray(events)) result.events = events;
      } catch {}
    } catch {}
  } finally {
    // Capture the video path BEFORE closing: the file materializes at
    // context close, but page.video() must be queried while page lives.
    if (video) {
      try {
        // page.video().path() is sync in Playwright's typings and returns the
        // eventual save location — safe to read before the context closes.
        const p = page.video()?.path();
        result.videoPath = p ? await p : null;
      } catch {}
    }
    await Promise.allSettled(csvReads);
    if (coverageOut) {
      try {
        const harvested = await page.evaluate(
          (key: string) => ({
            live: (window as any).__coverage__ ?? {},
            stored: window.sessionStorage.getItem(key),
          }),
          COVERAGE_STORAGE_KEY,
        );
        const { file, merged } = harvestBrowserCoverage(
          coverageOut,
          experimentName,
          harvested.live as any,
          parseCoverageJson(harvested.stored),
        );
        result.coverageFile = file;
        if (merged) result.coverage = merged;
      } catch {}
    }
    await browser.close();
    await stopDevServer(server, port);
  }

  result.trialsCompleted = trialsCompleted;
  result.trialsTotal = trialsTotal;
  result.responseStrategy = responseStrategy;
  result.durationMs = Date.now() - startedAt;
  result.csvFiles = csvFiles;
  return result;
}

// ---------------------------------------------------------------------------
// CLI helpers (exported for unit testing)
// ---------------------------------------------------------------------------

export interface CliArgs {
  /** One or more experiment table names (positional args). */
  experimentNames: string[];
  headless: boolean;
  seed: number;
  json: boolean;
  screenshots: boolean;
  interactive: boolean;
  /** Base port; unset = each run picks a free one (never kills 5500). */
  port?: number;
  stuckTimeoutMs: number;
  /** Max parallel tables (default: all, capped at 4 by caller). */
  jobs: number;
  /** Skip auto-build phase. */
  noBuild: boolean;
  /** Exit non-zero if any warnings were recorded (stuck trials, etc.). */
  failOnWarnings: boolean;
  /** Record a .webm screen recording per run. */
  video: boolean;
  /** Parsed --sim-opt=KEY=VALUE pairs → window.__SIM_OPTIONS__. */
  simOptions: Record<string, unknown>;
}

export function parseArgs(argv: string[]): CliArgs {
  const positional = argv.slice(2).filter((a) => !a.startsWith("--"));
  const flags = new Set(
    argv.filter((a) => a.startsWith("--")).map((a) => a.split("=")[0]),
  );
  const getNum = (name: string, def: number) => {
    const found = argv.find((a) => a.startsWith(`--${name}=`));
    return found ? parseInt(found.split("=")[1], 10) : def;
  };
  const getOptNum = (name: string): number | undefined => {
    const found = argv.find((a) => a.startsWith(`--${name}=`));
    if (!found) return undefined;
    const n = parseInt(found.split("=")[1], 10);
    return Number.isFinite(n) ? n : undefined;
  };
  // Strip optional .csv suffix from each positional so the user can pass
  // either `myTable` or `myTable.csv`.
  const experimentNames = positional.map((p) =>
    p.endsWith(".csv") ? p.slice(0, -4) : p,
  );
  return {
    experimentNames,
    headless: flags.has("--headless") ? true : !flags.has("--no-headless"),
    seed: getNum("seed", 1),
    json: flags.has("--json"),
    screenshots: flags.has("--screenshots"),
    interactive: flags.has("--interactive"),
    port: getOptNum("port"),
    stuckTimeoutMs: getNum("stuck-timeout-ms", 20000),
    // Default: 4 parallel tables. Each spawns vite + chromium (~300MB
    // each); 4 keeps total under 1.5GB on typical dev laptops. Override
    // with --jobs=N.
    jobs: getNum("jobs", 4),
    noBuild: flags.has("--no-build"),
    failOnWarnings: flags.has("--fail-on-warnings"),
    video: flags.has("--video"),
    simOptions: parseSimOpts(argv),
  };
}

/** Parse repeatable --sim-opt=KEY=VALUE into an options object. JSON values
 * stay structured; bare strings/numbers/booleans are coerced. */
function parseSimOpts(argv: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const a of argv) {
    if (!a.startsWith("--sim-opt=")) continue;
    const kv = a.slice("--sim-opt=".length);
    const eq = kv.indexOf("=");
    if (eq <= 0) continue;
    const key = kv.slice(0, eq);
    const raw = kv.slice(eq + 1);
    let value: unknown = raw;
    try {
      value = JSON.parse(raw);
    } catch {
      /* keep raw string */
    }
    out[key] = value;
  }
  return out;
}

/**
 * Compute the JSONL event-log path for a given experiment + seed.
 * Writes to OS temp dir (NOT project tree) to avoid Vite HMR reload loops.
 */
export function jsonlPathFor(experimentName: string, seed: number): string {
  return path.join(
    os.tmpdir(),
    "easyeyes-sim",
    experimentName,
    `events-${seed}.jsonl`,
  );
}
