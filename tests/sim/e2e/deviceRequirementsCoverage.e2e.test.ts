/**
 * @jest-environment node
 *
 * Real-browser coverage for the shared device evaluation: browser/OS
 * identity and screen geometry reject through the early gate with correct
 * CSV outcomes, and a compatible control's final report shows no ✗ rows.
 * RUN_E2E=1 npm test -- tests/sim/e2e/deviceRequirementsCoverage.e2e.test.ts
 */
import { jest, expect, describe, test } from "@jest/globals";
import { runSimTable } from "./helpers/runSimTable";
import { simE2EPort } from "./helpers/ports";
import { parseCsv } from "./helpers/csv";

const RUN_E2E = process.env.RUN_E2E === "1";
const itE2E = RUN_E2E ? test : test.skip;

const csvRows = (result: any) => {
  const csv = Object.values(result.csvFiles)[0] as string | undefined;
  expect(csv).toBeDefined();
  return parseCsv(csv!);
};

const finalRow = (rows: string[][]) =>
  rows.filter((row) => row.some((cell) => cell.length > 0)).at(-1)!;

const cell = (rows: string[][], row: string[], name: string) =>
  row[rows[0].indexOf(name)] ?? "";

const expectEarlyRejection = (
  result: any,
  expectedNeeds: string[],
  incompatibleFact: RegExp,
) => {
  expect(result.status).toBe("completed");
  expect(result.trialsCompleted).toBe(0);
  expect(result.compatFactTexts.length).toBeGreaterThan(0);
  expect(result.compatFactTexts.join("\n")).toMatch(incompatibleFact);
  expect(result.compatFactTexts.join("\n")).not.toContain(
    "rc:noCameraDetected",
  );

  const rows = csvRows(result);
  const last = finalRow(rows);
  expect(cell(rows, last, "error")).toContain("incompatible");
  expect(cell(rows, last, "completionCodeEnglish")).toBe("deviceIncompatible");
  const needs = cell(rows, last, "unmetNeeds")
    .split(",")
    .map((need) => need.trim())
    .filter(Boolean);
  for (const need of expectedNeeds) expect(needs).toContain(need);
  return { rows, last, needs };
};

const runCase = async (
  name: string,
  offset: number,
  compatibilityDevice: Record<string, unknown>,
) =>
  runSimTable(
    { name },
    {
      port: simE2EPort("deviceRequirementsCoverage", offset),
      stuckTimeoutMs: 45_000,
      simOptions: { cameraScenario: "noDevices", compatibilityDevice },
    },
  );

describe("e2e: identity and screen requirements reject through the real early gate", () => {
  itE2E(
    "Safari on Windows is rejected for Chrome,Edge + macOS with both needs recorded",
    async () => {
      const result = await runCase("early-browser-os-requirement-sim", 0, {
        hardwareConcurrency: 8,
        browser: "Safari",
        systemFamily: "Windows",
      });
      const { needs } = expectEarlyRejection(
        result,
        ["_needBrowser", "_needOperatingSystem"],
        /✗Browser: Safari/,
      );
      expect(needs).toEqual(["_needBrowser", "_needOperatingSystem"]);
      const rows = csvRows(result);
      const last = finalRow(rows);
      // Raw detected labels survive into the CSV.
      expect(cell(rows, last, "deviceBrowser")).toBe("Safari");
    },
    90_000,
  );

  itE2E(
    "a too-small screen records both screen needs and takes the recoverable path, not the early gate",
    async () => {
      // A 0.1° target needing 8 physical px demands ~3300 px at 40°; the
      // injected 1280×720 screen fails both axes. Screen-only failures are
      // recoverable (refresh/fullscreen), so the flow must NOT reject at the
      // early gate: it continues to the participant-assisted steps and the
      // needs survive into the final row alongside that step's own label.
      const result = await runCase("early-screen-requirement-sim", 1, {
        hardwareConcurrency: 8,
        screen: [1280, 720],
      });
      expect(result.status).toBe("completed");
      expect(result.trialsCompleted).toBe(0);
      const phases = result.events
        .filter((e: any) => e.e.type === "phase.entered")
        .map((e: any) => e.e.phase);
      expect(phases).toEqual([
        "loading",
        "compatibility",
        "instructions",
        "compatibility",
        "complete",
      ]);
      const rows = csvRows(result);
      const last = finalRow(rows);
      const needs = cell(rows, last, "unmetNeeds")
        .split(",")
        .map((need) => need.trim())
        .filter(Boolean);
      expect(needs).toEqual(["_needScreenWidthDeg", "_needScreenHeightDeg"]);
      expect(cell(rows, last, "error")).toContain("rc:noCameraDetected");
    },
    90_000,
  );

  itE2E(
    "a compatible device passes the gate and proceeds into the participant-assisted flow",
    async () => {
      const result = await runCase("early-browser-os-requirement-sim", 2, {
        hardwareConcurrency: 8,
        browser: "Chrome",
        systemFamily: "macOS",
      });
      // Compatible: the early gate passes, so the title and preview pages run
      // and the flow advances to camera selection (headless has no camera).
      // That is the observable boundary between a device rejection and a
      // compatible device: no device incompatibility is ever recorded.
      expect(result.status).toBe("completed");
      expect(result.trialsCompleted).toBe(0);
      const phases = result.events
        .filter((e: any) => e.e.type === "phase.entered")
        .map((e: any) => e.e.phase);
      expect(phases).toEqual([
        "loading",
        "compatibility",
        "instructions",
        "compatibility",
        "complete",
      ]);
      const rows = csvRows(result);
      const last = finalRow(rows);
      // The camera step (no devices in headless Chromium) ends the run with
      // its own specific label. That is the proof the device gate passed:
      // no device need is recorded and no "incompatible" classification is
      // attached to a compatible device.
      expect(cell(rows, last, "unmetNeeds")).toBe("");
      expect(cell(rows, last, "error")).toContain("rc:noCameraDetected");
      expect(cell(rows, last, "error")).not.toContain("incompatible");
      expect(cell(rows, last, "deviceBrowser")).toBe("Chrome");
      expect(cell(rows, last, "deviceSystemFamily")).toBe("macOS");
    },
    90_000,
  );
});
