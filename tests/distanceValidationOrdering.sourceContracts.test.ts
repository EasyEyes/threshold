/**
 * Source contracts for the late viewing-distance validation boundaries.
 *
 * threshold.js is a browser-only monolith that jest cannot import. These
 * tests pin where the new validated distance reads sit relative to the
 * side effects and bookkeeping of the routines that contain them.
 */
import { readFileSync } from "fs";
import * as path from "path";

const thresholdSrc = readFileSync(
  path.join(__dirname, "..", "threshold.js"),
  "utf8",
);
const trialCounterSrc = readFileSync(
  path.join(__dirname, "..", "components", "trialCounter.js"),
  "utf8",
);

const between = (startMarker: string, endMarker: string): string => {
  const start = thresholdSrc.indexOf(startMarker);
  expect(start).toBeGreaterThan(-1);
  const end = thresholdSrc.indexOf(endMarker, start);
  expect(end).toBeGreaterThan(start);
  return thresholdSrc.slice(start, end);
};

describe("late viewing-distance validation ordering", () => {
  test("trialRoutineBegin validates before it consumes a reading page or launches target setup", () => {
    const body = between(
      "function trialRoutineBegin(snapshot)",
      "function trialRoutineEachFrame(snapshot)",
    );
    const validationAt = body.indexOf(
      "trialRoutineBegin viewing-distance validation failed",
    );
    expect(validationAt).toBeGreaterThan(-1);
    // Skipping after these has already run loses a reading page and leaves
    // async sound/image preparation running past the skipped trial.
    expect(validationAt).toBeLessThan(
      body.indexOf("readingPageIndex.current++"),
    );
    expect(validationAt).toBeLessThan(body.indexOf("beginSoundBackground()"));
    expect(validationAt).toBeLessThan(
      body.indexOf("switchKind(targetKind.current"),
    );
  });

  test("trialRoutineEnd Q&A validation failure neither arms a skip nor returns mid-routine", () => {
    const body = between(
      "function trialRoutineEnd(snapshot)",
      "function resetBlockStateForRestart",
    );
    const qaRegion = body.slice(
      body.indexOf("// ! question and answer"),
      body.indexOf('logger("questionAndAnswer RESULT"'),
    );
    // Pure Q&A has no distance-dependent stimulus geometry. Arming a skip or
    // returning here loses the question and bypasses key_resp.stop(), timer
    // resets, and incrementTrialsCompleted/retryingThisTrialBool.
    expect(qaRegion).toContain("syncViewingDistanceCmFromRc();");
    expect(qaRegion).not.toContain("skipTrial()");
    expect(qaRegion).not.toMatch(/return Scheduler\.Event\.NEXT/);
  });

  test("the live counter is display-only and never arms a skip", () => {
    expect(trialCounterSrc).not.toMatch(/skipTrial/);
    expect(trialCounterSrc).toContain("distance display hidden");
  });

  test("non-stimulus distance writes keep the previous finite value and warn", () => {
    const helper = thresholdSrc.slice(
      thresholdSrc.indexOf("const syncViewingDistanceCmFromRc = () => {"),
      thresholdSrc.indexOf("async function colorPipelineTestPageRoutine()"),
    );
    expect(helper).toContain("requireValidViewingDistanceCm(");
    expect(helper).toContain("keeping previous finite value");
    expect(helper).toContain(
      "Screens[0].viewingDistanceCm = viewingDistanceCm.current",
    );

    const filter = between(
      "function filterRoutineBegin(snapshot)",
      "function filterRoutineEachFrame",
    );
    const recalibration = between(
      "updateDistanceState: () => {",
      "hideVideo: () => rc.showVideo(false)",
    );
    const experimentInit = between(
      "function experimentInit()",
      "addApparatusInfoToData(Screens[0], rc, psychoJS)",
    );
    const qaEnd = between(
      "function trialRoutineEnd(snapshot)",
      "function resetBlockStateForRestart",
    );
    expect(filter).toContain("syncViewingDistanceCmFromRc();");
    expect(recalibration).toContain("syncViewingDistanceCmFromRc();");
    expect(experimentInit).toContain("syncViewingDistanceCmFromRc();");
    expect(qaEnd).toContain("syncViewingDistanceCmFromRc();");
    expect(thresholdSrc).not.toContain("currentViewingDistanceCm(");
  });
});
