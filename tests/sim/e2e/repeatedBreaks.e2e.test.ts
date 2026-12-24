import type { SimulateResult } from "../../../server/simulate";
import { expect, test } from "@jest/globals";
import { readFileSync } from "node:fs";
import Papa from "papaparse";
import { runSimTable } from "./helpers/runSimTable";
import { simE2EPort } from "./helpers/ports";

(process.env.RUN_E2E === "1" ? test : test.skip)(
  "repeated breaks and summaries have distinct visits and preserve trial rows",
  async () => {
    const name = "letter-repeated-breaks-sim";
    const run = (reactBreak: boolean) =>
      runSimTable(
        { name },
        {
          port: simE2EPort("repeatedBreaks"),
          seed: 1,
          simOptions: { reactBreak },
        },
      );
    const pilot = await run(true);
    const pilotRows = verifyRun(pilot, true);
    const legacy = await run(false);
    const legacyRows = verifyRun(legacy, false);
    expect(pilot.events.map(({ e }) => e)).toEqual(
      legacy.events.map(({ e }) => e),
    );
    expect(pilot.loopTrail).toEqual(legacy.loopTrail);
    expect(pilotRows).toEqual(legacyRows);
    expect(
      readFileSync(`examples/generated/${name}/index.html`, "utf8"),
    ).toContain('id="participant-ui-root"');
  },
  360_000,
);

function verifyRun(result: SimulateResult, reactBreak: boolean) {
  expect(result.consoleErrors).toEqual([]);
  expect(result.status).toBe("completed");
  const visits = result.eePopupVisits;
  expect(visits.map((v) => v.kind)).toEqual([
    "break",
    "break",
    "summary",
    "break",
    "break",
    "summary",
  ]);
  expect(new Set(visits.map((v) => v.id)).size).toBe(6);
  for (const visit of visits) {
    expect(visit.renderer).toBe(
      reactBreak && visit.kind === "break" ? "react" : "legacy",
    );
    expect(visit.outcome).toBe("completed");
    expect(visit.disposedAtMs).toBeGreaterThanOrEqual(visit.readyAtMs!);
    if (visit.kind === "break") {
      // Allow for browser timer resolution.
      expect(visit.readyAtMs! - visit.openedAtMs).toBeGreaterThanOrEqual(495);
    }
  }
  const csv = Object.values(result.csvFiles)[0];
  const rows = Papa.parse<Record<string, string>>(csv.trim(), {
    header: true,
  }).data;
  expect(rows).toHaveLength(15);
  const trials = rows.filter(
    (row) => row.currentFunction === "trialRoutineEnd",
  );
  // Baseline 63ac4b78: the break returns before the retry field write.
  // The resulting 250% summary needs a separate bookkeeping investigation.
  const levels = [
    0.577043312, 0.577043312, -0.212339731, -0.76084797, -1.124083791,
  ];
  for (const block of ["1", "2"]) {
    const blockTrials = trials.filter((row) => row.block === block);
    const loop = result.loopTrail.filter((step) => step.bc === `${block}_1`);
    expect(loop.map((step) => step.thisTrialN)).toEqual([-1, 0, 1, 2, 3]);
    expect(loop.map((step) => step.nRemaining)).toEqual([4, 3, 2, 1, 0]);
    expect(blockTrials).toHaveLength(levels.length);
    blockTrials.forEach((row, i) => {
      // R4: elapsed times vary by run, but both paths must save each one.
      const rt = row["key_resp.rt"];
      expect(rt?.trim()).toBeTruthy();
      expect(Number.isFinite(Number(rt))).toBe(true);
      expect(Number(rt)).toBeGreaterThanOrEqual(0);
      // These fields were only recorded for the block with clicks.
      for (const duration of [
        row.trialRoutineDurationFromBeginSec,
        row.trialRoutineDurationFromPreviousEndSec,
      ]) {
        if (block === "1") expect(duration).toBe("");
        else expect(Number(duration)).toBeGreaterThan(0);
      }
      expect(row["key_resp.corr"]).toBe("1");
      expect(row.trialGivenToQuest).toBe("TRUE");
      expect(Number(row.levelProposedByQUEST)).toBeCloseTo(levels[i], 7);
    });
    expect(blockTrials.map((row) => row.retryingThisTrialBool)).toEqual([
      "TRUE",
      "",
      "FALSE",
      "",
      "FALSE",
    ]);
    expect(blockTrials.map((row) => row["key_resp.keys"])).toEqual(
      block === "1" ? ["c", "a", "b", "c", "d"] : ["c", "c", "a", "d", "d"],
    );
  }
  const fields = [
    "block",
    "block_condition",
    "conditionName",
    "currentFunction",
    "levelProposedByQUEST",
    "level",
    "questMeanBeforeThisTrialResponse",
    "questSDBeforeThisTrialResponse",
    "questQuantileOfQuantileOrderBeforeThisTrialResponse",
    "trials.response",
    "trialGivenToQuest",
    "questTrialCountAtEndOfTrial",
    "key_resp.keys",
    "key_resp.corr",
    "retryingThisTrialBool",
    "questMeanAtEndOfTrialsLoop",
    "questSDAtEndOfTrialsLoop",
    "questQuantileOfQuantileOrderAtEndOfTrialsLoop",
  ];
  for (const field of fields) expect(rows[0]).toHaveProperty([field]);
  return rows.map((row) =>
    Object.fromEntries(fields.map((field) => [field, row[field]])),
  );
}
