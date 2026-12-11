import { describe, expect, test } from "@jest/globals";
import { allowedAttempts } from "../../../server/fuzz/tableParams";
import type { GlossarySpec } from "../../../server/fuzz/glossaryAdapter";

const param = (name: string, type: string, def: string) => ({
  name,
  scope: "condition",
  type,
  obsolete: false,
  default: def,
  categories: [],
  example: "",
});

const spec: GlossarySpec = {
  version: "1.0",
  params: [
    param("conditionTrials", "integer", ""),
    param("thresholdAllowedTrialRatio", "numerical", "1.5"),
    param("targetKind", "categorical", "letter"),
  ],
  obsolete: [],
};

const table = (...rows: string[][]) => [
  ["_about", "t"],
  ["block", "", ...rows[0].slice(2)],
  ...rows.slice(1),
];

describe("allowedAttempts (glossary: maxTrials = ratio × conditionTrials)", () => {
  test("single condition: explicit ratio", () => {
    expect(
      allowedAttempts(
        table(
          ["block", "", "1"],
          ["conditionTrials", "", "30"],
          ["thresholdAllowedTrialRatio", "", "2"],
        ),
        spec,
      ),
    ).toBe(60);
  });

  test("blank ratio falls back to the glossary default; sum then ceil like the runtime", () => {
    expect(
      allowedAttempts(
        table(["block", "", "1"], ["conditionTrials", "", "3"]),
        spec,
      ),
    ).toBe(5); // ceil(1.5 × 3)
    // Two conditions in one block: ceil(3×1.5 + 3×2) = 11, not 5 + 6.
    expect(
      allowedAttempts(
        table(
          ["block", "", "1", "1"],
          ["conditionTrials", "", "3", "3"],
          ["thresholdAllowedTrialRatio", "", "", "2"],
        ),
        spec,
      ),
    ).toBe(11);
  });

  test("multi-block tables use the loosest block (the observer's counts are block-local)", () => {
    expect(
      allowedAttempts(
        table(["block", "", "1", "2"], ["conditionTrials", "", "3", "10"]),
        spec,
      ),
    ).toBe(15);
  });

  test("ADVERSARIAL: unknown cap yields undefined, never a guessed bound", () => {
    // No conditionTrials row at all.
    expect(allowedAttempts(table(["block", "", "1"]), spec)).toBeUndefined();
    // Non-numeric trials.
    expect(
      allowedAttempts(
        table(["block", "", "1"], ["conditionTrials", "", "many"]),
        spec,
      ),
    ).toBeUndefined();
    // Reading blocks ignore conditionTrials (glossary): counts are not trials.
    expect(
      allowedAttempts(
        table(
          ["block", "", "1"],
          ["conditionTrials", "", "3"],
          ["targetKind", "", "reading"],
        ),
        spec,
      ),
    ).toBeUndefined();
  });
});

describe("scheduledTrials — how long a table will take to run", () => {
  // A 20-block × 10-trial memory-baseline table costs 18 minutes against the
  // 240 s per-run cap: it can only ever produce a "deadline exceeded" finding,
  // and it starves the batch. Estimate the work up front and skip it.
  const { scheduledTrials } = require("../../../server/fuzz/tableParams");

  test("sums conditionTrials across blocks", () => {
    const rows = [
      ["block", "", "1", "1", "2"],
      ["conditionTrials", "", "10", "5", "7"],
    ];
    expect(scheduledTrials(rows)).toBe(22);
  });

  test("ignores blank and non-numeric cells", () => {
    const rows = [
      ["block", "", "1", "", "2"],
      ["conditionTrials", "", "10", "9", ""],
    ];
    expect(scheduledTrials(rows)).toBe(10);
  });

  test("no conditionTrials row → undefined (unknown, not zero)", () => {
    expect(scheduledTrials([["block", "", "1"]])).toBeUndefined();
  });
});

describe("heavyTable — skip the tables that cannot finish", () => {
  const {
    isHeavyTable,
    MAX_SCHEDULED_TRIALS,
  } = require("../../../server/fuzz/tableParams");

  const table = (trials: string) => [
    ["block", "", "1"],
    ["conditionTrials", "", trials],
  ];

  test("a normal table is not heavy", () => {
    expect(isHeavyTable(table("30"))).toBe(false);
  });

  test("a 200-trial table is heavy", () => {
    expect(isHeavyTable(table("200"))).toBe(true);
  });

  test("unknown size is not heavy (do not skip what we cannot measure)", () => {
    expect(isHeavyTable([["block", "", "1"]])).toBe(false);
  });

  test("the cap is generous enough for a 20-block experiment", () => {
    expect(MAX_SCHEDULED_TRIALS).toBeGreaterThanOrEqual(60);
  });
});

describe("requiresContinuousTracking — a gate the simulator cannot satisfy", () => {
  // responseMustTrackContinuouslyBool=TRUE demands a real pointer that keeps
  // up with the moving crosshair. A synthetic click/keypress can never do it,
  // so every such table stalls at phase=response — no information about the
  // experiment, only about the simulator.
  const {
    requiresContinuousTracking,
  } = require("../../../server/fuzz/tableParams");

  test("TRUE in any condition", () => {
    expect(
      requiresContinuousTracking([
        ["block", "", "1", "2"],
        ["responseMustTrackContinuouslyBool", "", "FALSE", "TRUE"],
      ]),
    ).toBe(true);
  });

  test("FALSE everywhere", () => {
    expect(
      requiresContinuousTracking([
        ["block", "", "1", "2"],
        ["responseMustTrackContinuouslyBool", "", "FALSE", "FALSE"],
      ]),
    ).toBe(false);
  });

  test("absent → false", () => {
    expect(requiresContinuousTracking([["block", "", "1"]])).toBe(false);
  });
});
