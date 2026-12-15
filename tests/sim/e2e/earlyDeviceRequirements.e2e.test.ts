/**
 * @jest-environment node
 *
 * Expanded ColorRSVP requests 3–6: each device requirement rejects before
 * manual setup, and early CSVs retain metadata and estimated CPU cores.
 * RUN_E2E=1 npm test -- tests/sim/e2e/earlyDeviceRequirements.e2e.test.ts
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

const nonEmptyValues = (rows: string[][], name: string) => {
  const index = rows[0].indexOf(name);
  if (index < 0) return [];
  return rows
    .slice(1)
    .map((row) => row[index] ?? "")
    .filter((value) => value.length > 0);
};

const expectEarlyRejection = (result: any, expectedNeed: string) => {
  expect(result.status).toBe("completed");
  expect(result.trialsCompleted).toBe(0);
  expect(result.compatFactTexts.length).toBeGreaterThan(0);

  const rows = csvRows(result);
  const last = finalRow(rows);
  expect(cell(rows, last, "error")).toContain("incompatible");
  expect(cell(rows, last, "error")).not.toContain("rc:noCameraDetected");
  expect(cell(rows, last, "unmetNeeds")).toContain(expectedNeed);
  expect(cell(rows, last, "completionCodeEnglish")).toBe("deviceIncompatible");
  return rows;
};

const expectEarlyDeviceMetadata = (rows: string[][]) => {
  expect(nonEmptyValues(rows, "deviceType").length).toBeGreaterThan(0);
  expect(nonEmptyValues(rows, "deviceSystem").length).toBeGreaterThan(0);
  expect(nonEmptyValues(rows, "deviceBrowser").length).toBeGreaterThan(0);

  const dimensions = nonEmptyValues(rows, "psychojsWindowDimensions").at(-1);
  expect(dimensions).toBeDefined();
  const parsed = JSON.parse(dimensions!);
  expect(parsed).toHaveLength(2);
  expect(parsed.every((value: unknown) => Number(value) > 0)).toBe(true);

  // The effective core count must be present on the early row too: it is
  // computed AFTER the benchmark await in updateInfo(), so a close that
  // lands during that await must still carry whatever was knowable then.
  const cores = nonEmptyValues(rows, "hardwareConcurrency").at(-1);
  expect(cores).toBeDefined();
  expect(Number(cores)).toBeGreaterThan(0);
};

const runCase = async (
  name: string,
  offset: number,
  compatibilityDevice: Record<string, unknown>,
) =>
  runSimTable(
    { name },
    {
      port: simE2EPort("earlyDeviceRequirements", offset),
      stuckTimeoutMs: 45_000,
      simOptions: {
        cameraScenario: "noDevices",
        compatibilityDevice,
      },
    },
  );

describe("e2e: every named device requirement rejects before manual setup", () => {
  itE2E(
    "processor cores below the minimum reject and remain raw when positive",
    async () => {
      const result = await runCase("early-cores-requirement-sim", 0, {
        hardwareConcurrency: 1,
        computeRandomMHz: 100,
      });
      const rows = expectEarlyRejection(result, "_needProcessorCoresMinimum");
      // A positive API count wins over the huge timing estimate.
      expect(nonEmptyValues(rows, "hardwareConcurrency")).toContain("1");
    },
    90_000,
  );

  itE2E(
    "reported memory below the minimum rejects",
    async () => {
      const result = await runCase("early-memory-requirement-sim", 1, {
        hardwareConcurrency: 8,
        deviceMemory: 4,
      });
      const rows = expectEarlyRejection(result, "_needMemoryGB");
      expect(nonEmptyValues(rows, "deviceMemoryGB")).toContain("4");
    },
    90_000,
  );

  itE2E(
    "unsupported WebGL rejects before camera handling",
    async () => {
      const result = await runCase("early-webgl-requirement-sim", 2, {
        hardwareConcurrency: 8,
        webglSupported: false,
      });
      expectEarlyRejection(result, "_needWebGL");
    },
    90_000,
  );

  itE2E(
    "unsupported float16 rejects before camera handling",
    async () => {
      const result = await runCase("early-float16-requirement-sim", 3, {
        hardwareConcurrency: 8,
        float16Supported: false,
      });
      expectEarlyRejection(result, "_needColorFloat16Bool");
    },
    90_000,
  );

  itE2E(
    "missing API cores use the timing estimate in the verdict and CSV",
    async () => {
      const result = await runCase("early-estimated-cores-sim", 4, {
        hardwareConcurrency: 0,
        computeRandomMHz: 0.4,
      });
      const rows = expectEarlyRejection(result, "_needProcessorCoresMinimum");
      // round(2 * 0.4) = 1, below the required 2. This same effective value,
      // not the raw zero, must reach Analyzer's hardwareConcurrency column.
      expect(nonEmptyValues(rows, "computeRandomMHz")).toContain("0.4");
      expect(nonEmptyValues(rows, "hardwareConcurrency")).toContain("1");
      expect(result.compatFactTexts.join("\n")).toContain("≈1");
    },
    90_000,
  );
});

describe("e2e: a title-page close retains early device metadata", () => {
  itE2E(
    "device type, system, browser, and window dimensions precede title",
    async () => {
      const result = await runSimTable(
        { name: "early-metadata-sim" },
        {
          port: simE2EPort("earlyDeviceRequirements", 5),
          stuckTimeoutMs: 45_000,
          simOptions: {
            cameraScenario: "noDevices",
            closeAtTitlePage: true,
          },
        },
      );

      expect(result.status).toBe("completed");
      expect(result.trialsCompleted).toBe(0);
      const rows = csvRows(result);
      const last = finalRow(rows);
      expect(cell(rows, last, "error")).toContain(
        "participant:tabClosed:titlePage",
      );
      expect(cell(rows, last, "currentFunction")).toBe("titlePage");
      expectEarlyDeviceMetadata(rows);
    },
    90_000,
  );
});
