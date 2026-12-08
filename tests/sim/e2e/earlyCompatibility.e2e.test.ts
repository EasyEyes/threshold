/**
 * @jest-environment node
 *
 * Wrong-browser rejection must precede camera interaction. Before the early
 * gate, this fixture ended at rc:noCameraDetected with an empty unmetNeeds
 * cell because camera selection preceded the browser/device evaluation.
 * RUN_E2E=1 npm test -- tests/sim/e2e/earlyCompatibility.e2e.test.ts
 */
import { jest, expect, describe, test } from "@jest/globals";
import { runSimTable } from "./helpers/runSimTable";
import { simE2EPort } from "./helpers/ports";
import { parseCsv } from "./helpers/csv";

const RUN_E2E = process.env.RUN_E2E === "1";
const itE2E = RUN_E2E ? test : test.skip;

const expectEarlyRejection = (result: any, expectedNeed: string) => {
  expect(result.status).toBe("completed");
  expect(result.trialsCompleted).toBe(0);
  expect(result.compatFactTexts.length).toBeGreaterThan(0);

  const csv = Object.values(result.csvFiles).find((text: string) =>
    /unmetNeeds/.test(text),
  );
  expect(csv).toBeDefined();
  const rows = parseCsv(csv!);
  const header = rows[0];
  const finalRow = rows
    .filter((row) => row.some((cell) => cell.length > 0))
    .at(-1)!;
  const cell = (name: string) => finalRow[header.indexOf(name)] ?? "";

  expect(cell("error")).toContain("incompatible");
  expect(cell("error")).not.toContain("rc:noCameraDetected");
  expect(cell("unmetNeeds")).toContain(expectedNeed);
  expect(cell("completionCodeEnglish")).toBe("deviceIncompatible");

  // Analyzer broadcasts the first nonempty fact across the attempt, so early
  // metadata may live on the diagnostic row rather than the termination row.
  for (const name of ["deviceType", "deviceSystem", "deviceBrowser"]) {
    const index = header.indexOf(name);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(rows.slice(1).some((row) => (row[index] ?? "").length > 0)).toBe(
      true,
    );
  }
  const dimensionsIndex = header.indexOf("psychojsWindowDimensions");
  const dimensions = rows
    .slice(1)
    .map((row) => row[dimensionsIndex] ?? "")
    .find((value) => value.length > 0);
  expect(dimensions).toBeDefined();
  const parsed = JSON.parse(dimensions!);
  expect(parsed).toHaveLength(2);
  expect(parsed.every((value: unknown) => Number(value) > 0)).toBe(true);
};

describe("e2e: early compatibility rejection", () => {
  itE2E(
    "wrong browser reaches the explanatory incompatible report before no-camera handling",
    async () => {
      const result = await runSimTable(
        { name: "early-compat-sim" },
        {
          port: simE2EPort("earlyCompatibility"),
          stuckTimeoutMs: 45_000,
          simOptions: { cameraScenario: "noDevices" },
        },
      );

      expectEarlyRejection(result, "_needBrowser");
    },
    90_000,
  );

  itE2E(
    "wrong device type also rejects before no-camera handling",
    async () => {
      const result = await runSimTable(
        { name: "early-device-compat-sim" },
        {
          port: simE2EPort("earlyCompatibility", 1),
          stuckTimeoutMs: 45_000,
          simOptions: { cameraScenario: "noDevices" },
        },
      );

      expectEarlyRejection(result, "_needDeviceType");
    },
    90_000,
  );
});
