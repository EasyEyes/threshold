/**
 * @jest-environment node
 *
 * Unsupported threshold parameters must not strand the experiment. The first
 * block has no letter stimulus path for targetSoundDBSPL, so each of its
 * attempts must warn and skipTrial; the second, valid spacing block must run.
 */
import { jest, expect, test } from "@jest/globals";
import { runSimTable } from "./helpers/runSimTable";
import { simE2EPort } from "./helpers/ports";

const RUN_E2E = process.env.RUN_E2E === "1";
const TABLE_NAME = "letter-two-thresholds-sim";

(RUN_E2E ? test : test.skip)(
  "unsupported trials skip with warnings and the valid block completes",
  async () => {
    const result = await runSimTable(
      { name: TABLE_NAME },
      {
        port: simE2EPort("letterTwoThresholds"),
        seed: 1,
        stuckTimeoutMs: 20_000,
        headless: true,
      },
    );
    expect(result.status).toBe("completed");
    expect(result.consoleErrors).toEqual([]);
    expect(result.trialsCompleted).toBeGreaterThanOrEqual(3);
    const resultsCsv = Object.values(result.csvFiles).join("\n");
    expect(resultsCsv).toMatch(
      /No letter target for thresholdParameter=targetSoundDBSPL/,
    );
  },
  180_000,
);
