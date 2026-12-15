/**
 * Source contracts: a consumed trial skip must not outlive its trial pass.
 *
 * skipTrial() arms skipTrialOrBlock.skipTrial with (trialId, blockId) and
 * toShowCursor() matches those numbers. Nothing else cleared the flag, so
 * after a mid-experiment recalibration restart (which re-serves the same
 * trial numbers) a previously skipped trial was silently skipped again, and
 * a skip armed where no trial routine consumes it (e.g. the live counter on
 * the reading Q&A routine) lingered into the rerun. threshold.js cannot be
 * unit-imported, so the two resets are pinned at the source level.
 */
import { readFileSync } from "fs";
import * as path from "path";

const thresholdSrc = readFileSync(
  path.join(__dirname, "..", "threshold.js"),
  "utf8",
);

const blockImportBranch = () => {
  const start = thresholdSrc.indexOf('else if (snapshotType === "block")');
  expect(start).toBeGreaterThan(-1);
  return thresholdSrc.slice(
    start,
    thresholdSrc.indexOf("} else if", start + 1),
  );
};

const restartReset = () => {
  const start = thresholdSrc.indexOf("function resetBlockStateForRestart(");
  expect(start).toBeGreaterThan(-1);
  return thresholdSrc.slice(start, thresholdSrc.indexOf("\n  }\n", start));
};

describe("trial skip lifetime", () => {
  test("block start clears a stale skipTrial flag", () => {
    expect(blockImportBranch()).toContain("skipTrialOrBlock.skipTrial = false");
  });

  test("recalibration restart clears a stale skipTrial flag", () => {
    expect(restartReset()).toContain("skipTrialOrBlock.skipTrial = false");
  });
});
