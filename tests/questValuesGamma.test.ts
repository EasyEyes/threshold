/**
 * RED test: default QUEST gamma for letter targetKind with REPEATED letters
 * in fontCharacterSet.
 *
 * Spec (glossary, thresholdGamma):
 *   "In an identification task with n equally-probable possibilities, one
 *    should set gamma to 1/n ... if all the letters are unique, then
 *    n=length(fontCharacterSet) ... NOTE: You are allowed to have repeated
 *    letters in fontCharacterSet to give the letters unequal frequency. In
 *    that case, the default value of thresholdGamma is set to the probability
 *    of the most common letter being the right letter. For example, if
 *    fontCharacterSet='AAB', then the default value of thresholdGamma is 2/3."
 *
 * populateQuestDefaults (components/questValues.js) sorts the unique letters
 * by count DESCENDING, then pop()s the LAST element — the LEAST common
 * letter. So 'AAB' yields 1/3, not the specified 2/3. A wrong guess-rate
 * biases every QUEST threshold estimate in the block.
 *
 * @jest-environment node
 */

jest.mock("../components/utils", () => ({
  logger: jest.fn(),
}));

import { populateQuestDefaults } from "../components/questValues";
import { gammaOfCharacterSet } from "../components/questMath";

const makeReader = (values: Record<string, unknown>) => ({
  read: (name: string) => values[name],
});

const baseValues = {
  thresholdGamma: "", // empty → default computed from fontCharacterSet
  thresholdGuess: 1.2,
  thresholdGuessLogSd: 0.2,
  thresholdBeta: 3.5,
  thresholdDelta: 0.01,
  thresholdProportionCorrect: 0.75,
  conditionTrials: 40,
};

describe("populateQuestDefaults — default gamma (targetKind letter)", () => {
  it("unique letters: gamma = 1/n (control; currently correct)", () => {
    const conditions = [{ block_condition: "1_1" }];
    const reader = makeReader({
      ...baseValues,
      fontCharacterSet: "0123456789",
    });
    populateQuestDefaults(conditions, reader, "letter");
    expect(conditions[0].gamma).toBeCloseTo(0.1);
  });

  it("repeated letters 'AAB': gamma = probability of the MOST common letter (2/3)", () => {
    const conditions = [{ block_condition: "1_1" }];
    const reader = makeReader({ ...baseValues, fontCharacterSet: "AAB" });
    populateQuestDefaults(conditions, reader, "letter");
    // Spec example: fontCharacterSet='AAB' → 2/3
    expect(conditions[0].gamma).toBeCloseTo(2 / 3);
  });

  it("repeated letters 'ABBB': gamma = 3/4 (most common), not 1/4", () => {
    const conditions = [{ block_condition: "1_1" }];
    const reader = makeReader({
      ...baseValues,
      fontCharacterSet: "ABBB",
      // Criterion must exceed chance; the base value 0.75 would equal gamma.
      thresholdProportionCorrect: 0.8,
    });
    populateQuestDefaults(conditions, reader, "letter");
    expect(conditions[0].gamma).toBeCloseTo(3 / 4);
  });
});

describe("populateQuestDefaults — out-of-range QUEST parameters fail fast", () => {
  // A bad prior is otherwise accepted and only crashes mid-block, as an
  // unhandled jsQUEST "Query value NaN ... Extrapolation is not supported".
  const run = (overrides: Record<string, unknown>) => {
    const conditions = [{ block_condition: "1_1" }];
    const reader = makeReader({
      ...baseValues,
      fontCharacterSet: "0123456789",
      ...overrides,
    });
    return () => populateQuestDefaults(conditions, reader, "letter");
  };

  it("control: valid values pass and startVal is the log10 of the guess", () => {
    expect(run({ thresholdGuess: 100 })).not.toThrow();
  });

  it("thresholdGuess 0 or negative throws, naming the parameter and condition", () => {
    expect(run({ thresholdGuess: 0 })).toThrow(
      /thresholdGuess .*greater than 0.*1_1|1_1.*thresholdGuess/s,
    );
    expect(run({ thresholdGuess: -1 })).toThrow(/thresholdGuess/);
  });

  it("thresholdGuessLogSd 0 and thresholdBeta 0 throw", () => {
    expect(run({ thresholdGuessLogSd: 0 })).toThrow(/thresholdGuessLogSd/);
    expect(run({ thresholdBeta: 0 })).toThrow(/thresholdBeta/);
  });

  it("ADVERSARIAL: probabilities outside [0, 1) throw", () => {
    expect(run({ thresholdDelta: 1 })).toThrow(/thresholdDelta/);
    expect(run({ thresholdProportionCorrect: 1 })).toThrow(
      /thresholdProportionCorrect/,
    );
    expect(run({ thresholdGamma: 1 })).toThrow(/thresholdGamma/);
  });

  it.each([
    [{ thresholdGamma: 0.5, thresholdProportionCorrect: 0.4 }, "below chance"],
    [
      { thresholdGamma: 0.5, thresholdProportionCorrect: 0.999 },
      "above the lapse-limited maximum",
    ],
    [{ thresholdGamma: 0.8, thresholdProportionCorrect: 0.7 }, "below gamma"],
  ])("rejects a criterion %s", (override) => {
    expect(run(override)).toThrow(/thresholdProportionCorrect/);
  });

  it("rejects a single non-BMP response character instead of inventing gamma=0.5", () => {
    expect(run({ fontCharacterSet: "😀" })).toThrow(/thresholdGamma/);
  });

  it("uses gamma=0.5 for two distinct non-BMP response characters", () => {
    const conditions = [{ block_condition: "1_1" }];
    populateQuestDefaults(
      conditions,
      makeReader({ ...baseValues, fontCharacterSet: "😀😃" }),
      "letter",
    );
    expect(conditions[0].gamma).toBe(0.5);
  });

  it("requires an explicit targetKind so non-letter blocks cannot inherit letter gamma", () => {
    const conditions = [{ block_condition: "1_1" }];
    const reader = makeReader({
      ...baseValues,
      fontCharacterSet: "0123456789",
    });
    expect(() => populateQuestDefaults(conditions, reader)).toThrow(
      /targetKind/i,
    );
  });

  it("uses gamma=0.5 by default for a non-letter targetKind", () => {
    const conditions = [{ block_condition: "1_1" }];
    populateQuestDefaults(
      conditions,
      makeReader({ ...baseValues, fontCharacterSet: "0123456789" }),
      "rsvpReading",
    );
    expect(conditions[0].gamma).toBe(0.5);
  });

  it("ADVERSARIAL: a valid table still gets its startVal from the guess", () => {
    const conditions = [{ block_condition: "1_1" }];
    populateQuestDefaults(
      conditions,
      makeReader({
        ...baseValues,
        fontCharacterSet: "0123456789",
        thresholdGuess: 100,
      }),
      "letter",
    );
    expect(conditions[0].startVal).toBeCloseTo(2);
  });
});

describe("gammaOfCharacterSet — Unicode response alphabets", () => {
  it.each([
    ["😀", 1],
    ["😀😀", 1],
    ["😀😃", 0.5],
    ["😀😃😀", 2 / 3],
    ["😀A", 0.5],
  ])("%s: counts response characters, not UTF-16 code units", (text, gamma) => {
    expect(gammaOfCharacterSet(text)).toBeCloseTo(gamma);
  });
});
