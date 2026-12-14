/**
 * @jest-environment node
 *
 * Pure Q&A has no distance-dependent stimulus geometry. A transient invalid
 * RC distance during its end-of-trial refresh must not skip the question,
 * abort trialRoutineEnd, or lose answer data. Opt in with RUN_E2E=1.
 */
import { expect, test } from "@jest/globals";
import { spawn } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import { chromium, type Browser } from "playwright";
import { ensureSimTableBuilt } from "./helpers/runSimTable";
import { experimentIndexUrl } from "../../../server/simulate";
import {
  killProcessTree,
  spawnDevServer,
  stopDevServer,
} from "../../../server/devServer";
import { isSimConsoleNoise } from "../../../server/simNoiseFilter";
import { simE2EPort } from "./helpers/ports";
import { csvColumn, parseCsv } from "./helpers/csv";

const RUN_E2E = process.env.RUN_E2E === "1";
const ROOT = path.resolve(__dirname, "../../..");
const NAME = "qa-invalid-distance-sim";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

(RUN_E2E ? test : test.skip)(
  "pure Q&A survives an invalid RC frame at trialRoutineEnd with both answers intact",
  async () => {
    ensureSimTableBuilt({ name: NAME });
    const port = simE2EPort("qaViewingDistance", 0);
    const stubPort = simE2EPort("qaViewingDistance", 1);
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
    const server = spawnDevServer({ port, experimentName: NAME, cwd: ROOT });
    let browser: Browser | undefined;
    try {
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
      for (let deadline = Date.now() + 120_000; ; ) {
        try {
          const r = await fetch(`http://localhost:${port}`);
          if (r.status < 500) break;
        } catch {}
        if (Date.now() > deadline) throw new Error("dev server did not start");
        await sleep(1000);
      }

      browser = await chromium.launch({ headless: true });
      const page = await browser.newPage({
        viewport: { width: 1920, height: 1080 },
      });
      const consoleErrorsRaw: string[] = [];
      const shortIoFailures = new Set<number>();
      const csvDownloads: string[] = [];
      const csvReads: Promise<void>[] = [];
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
      page.on("download", (download) => {
        if (!download.suggestedFilename().endsWith(".csv")) return;
        csvReads.push(
          download.path().then((p) => {
            if (p) csvDownloads.push(fs.readFileSync(p, "utf8"));
          }),
        );
      });
      await page.addInitScript(() => {
        (window as any).__SIM_SEED__ = 1;
        const install = () => {
          const w = window as any;
          if (!w.__rc || !w.__getStatus) {
            setTimeout(install, 50);
            return;
          }
          const rc = w.__rc;
          const simulated = rc.calibrationSimulatedBool;
          const failThisFrame = () =>
            w.__getStatus().currentFunction === "trialRoutineEnd" &&
            !w.__invalidQaDistanceObserved;
          Object.defineProperty(rc, "calibrationSimulatedBool", {
            configurable: true,
            get: () => (failThisFrame() ? false : simulated),
          });
          const existingDistance = rc.viewingDistanceCm;
          const distance = existingDistance ?? { value: 45.6 };
          if (!existingDistance)
            Object.defineProperty(rc, "viewingDistanceCm", {
              configurable: true,
              get: () => distance,
            });
          const finiteDistance = Number.isFinite(distance.value)
            ? distance.value
            : 45.6;
          Object.defineProperty(distance, "value", {
            configurable: true,
            get: () => {
              if (failThisFrame()) {
                w.__invalidQaDistanceObserved = true;
                return Infinity;
              }
              return finiteDistance;
            },
          });
          w.__qaDistanceHookInstalled = true;
        };
        install();
      });
      await page.goto(
        experimentIndexUrl(port, NAME, {
          "preview-deploy": `http://localhost:${stubPort}`,
        }),
      );
      for (let deadline = Date.now() + 180_000; ; ) {
        if (csvDownloads.length > 0) break;
        if (Date.now() > deadline)
          throw new Error("Q&A run did not produce a results CSV");
        await sleep(500);
      }
      await Promise.all(csvReads);

      const state = await page.evaluate(() => ({
        completed:
          document.getElementById("ee-state")?.getAttribute("data-phase") ===
          "complete",
        hookInstalled: (window as any).__qaDistanceHookInstalled === true,
        invalidObserved: (window as any).__invalidQaDistanceObserved === true,
      }));
      expect(state).toEqual({
        completed: true,
        hookInstalled: true,
        invalidObserved: true,
      });
      expect(
        consoleErrorsRaw.filter(
          (t) =>
            isSimConsoleNoise(t, shortIoFailures) === false &&
            // errorHandling intentionally ignores empty browser error events;
            // Sentry still reports that handling via console.error.
            !t.startsWith(
              "Skipping empty onerror Error: Unknown error (falsy value)",
            ),
        ),
      ).toEqual([]);

      const rows = parseCsv(csvDownloads.at(-1) ?? "");
      const questionIndex = rows[0].indexOf("questionAndAnswerQuestion");
      const responseIndex = rows[0].indexOf("questionAndAnswerResponse");
      const qaRows = rows
        .slice(1)
        .filter((row) => (row[questionIndex] ?? "") !== "");
      expect(qaRows.map((row) => row[questionIndex])).toEqual(
        expect.arrayContaining(["Favorite fruit?", "Favorite city?"]),
      );
      expect(qaRows).toHaveLength(2);
      // Empty free-form text is a valid answer; both question rows must still
      // reach the response-recording stage.
      expect(responseIndex).toBeGreaterThanOrEqual(0);
      expect(qaRows.every((row) => row.length > responseIndex)).toBe(true);
      expect(qaRows.some((row) => (row[responseIndex] ?? "") !== "")).toBe(
        true,
      );
      expect(csvColumn(rows, "error").join("\n")).not.toMatch(
        /_crash|Infinity/,
      );
      expect(csvColumn(rows, "warning").join("\n")).not.toMatch(
        /skipping trial/i,
      );
      expect(csvColumn(rows, "warning").join("\n")).toMatch(
        /Live viewing distance invalid; keeping previous finite value for non-stimulus layout/,
      );
    } finally {
      await browser?.close().catch(() => {});
      await stopDevServer(server, port);
      if (stub.pid) await killProcessTree(stub.pid, { graceMs: 1000 });
    }
  },
  240_000,
);
