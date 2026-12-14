/**
 * @jest-environment node
 *
 * Block start (`filterRoutineBegin`) copies RC distance into global/screen
 * geometry. A transient invalid RC value there must not poison block
 * instruction geometry (reading block instructions call XYPxOfDeg).
 * Opt in with RUN_E2E=1.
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
const NAME = "reading-invalid-block-distance-sim";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

(RUN_E2E ? test : test.skip)(
  "reading block start survives an invalid RC distance at filterRoutineBegin",
  async () => {
    ensureSimTableBuilt({
      name: NAME,
      resources: [
        { from: "texts/short-reading.txt", to: "texts/short-reading.txt" },
      ],
    });
    const port = simE2EPort("readingBlockDistance", 0);
    const stubPort = simE2EPort("readingBlockDistance", 1);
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
            setTimeout(install, 10);
            return;
          }
          const rc = w.__rc;
          const distance = { value: 45.6 };
          Object.defineProperty(rc, "viewingDistanceCm", {
            configurable: true,
            get: () => {
              if (w.__getStatus().currentFunction === "filterRoutineBegin") {
                w.__blockDistanceInvalidObserved = true;
                return { value: Infinity };
              }
              return distance;
            },
          });
          w.__blockDistanceHookInstalled = true;
        };
        install();
      });
      await page.goto(
        experimentIndexUrl(port, NAME, {
          "preview-deploy": `http://localhost:${stubPort}`,
        }),
      );
      for (let deadline = Date.now() + 120_000; ; ) {
        if (csvDownloads.length > 0) break;
        if (Date.now() > deadline) break;
        await sleep(500);
      }
      await Promise.all(csvReads).catch(() => {});
      const state = await page.evaluate(() => ({
        hookInstalled: (window as any).__blockDistanceHookInstalled === true,
        invalidObserved:
          (window as any).__blockDistanceInvalidObserved === true,
      }));
      const errors = consoleErrorsRaw.filter(
        (t) => isSimConsoleNoise(t, shortIoFailures) === false,
      );
      expect(state).toEqual({
        hookInstalled: true,
        invalidObserved: true,
      });
      expect(errors.join("\n")).not.toMatch(
        /XYPxOfDeg.*viewingDistanceCm.*Infinity/,
      );
      expect(errors.join("\n")).not.toMatch(
        /viewingDistanceCm must be a positive finite number/,
      );
      expect(csvDownloads.length).toBeGreaterThan(0);
      const rows = parseCsv(csvDownloads.at(-1) ?? "");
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
