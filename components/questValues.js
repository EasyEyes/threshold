import { defaultQuestGamma, questCriterionError } from "./questMath.ts";

// QUEST takes the log of the guess (a threshold in linear units) and needs a
// positive prior SD and steepness; the rest are probabilities.
const QUEST_RANGES = {
  thresholdGuess: [
    (v) => v > 0,
    "must be greater than 0, because QUEST uses the log of your guess",
  ],
  thresholdGuessLogSd: [(v) => v > 0, "must be greater than 0"],
  thresholdBeta: [(v) => v > 0, "must be greater than 0"],
  thresholdDelta: [
    (v) => v >= 0 && v < 1,
    "must be at least 0 and less than 1",
  ],
  thresholdGamma: [
    (v) => v >= 0 && v < 1,
    "must be at least 0 and less than 1",
  ],
  thresholdProportionCorrect: [
    (v) => v > 0 && v < 1,
    "must be greater than 0 and less than 1",
  ],
};

const requireQuestRanges = (cName, values) => {
  for (const name in values) {
    const [ok, requirement] = QUEST_RANGES[name];
    const v = Number(values[name]);
    if (!Number.isFinite(v) || !ok(v))
      throw new Error(
        `QUEST staircase parameter ${name} ${requirement}; condition ${cName} has ${values[name]}.`,
      );
  }
};

export const populateQuestDefaults = (conditionsList, reader, targetKind) => {
  if (!targetKind)
    throw new Error(
      "targetKind must be provided explicitly when computing QUEST gamma defaults.",
    );
  for (let i = 0; i < conditionsList.length; i++) {
    const condition = conditionsList[i];
    const cName = condition["block_condition"];

    const readerGamma = reader.read("thresholdGamma", cName);
    // If no gamma value is provided, calculate the default
    const gamma =
      readerGamma !== ""
        ? readerGamma
        : defaultQuestGamma(targetKind, reader.read("fontCharacterSet", cName));
    const questValues = {
      startVal: Math.log10(reader.read("thresholdGuess", cName)),
      startValSd: reader.read("thresholdGuessLogSd", cName),
      beta: reader.read("thresholdBeta", cName),
      delta: reader.read("thresholdDelta", cName),
      gamma: gamma,
      pThreshold: reader.read("thresholdProportionCorrect", cName),
      nTrials: reader.read("conditionTrials", cName),
    };
    // A bad prior would only surface mid-block, as an unhandled jsQUEST
    // "extrapolation is not supported" error, after trials have run.
    const criterionValues = {
      thresholdGuess: reader.read("thresholdGuess", cName),
      thresholdGuessLogSd: reader.read("thresholdGuessLogSd", cName),
      thresholdBeta: reader.read("thresholdBeta", cName),
      thresholdDelta: reader.read("thresholdDelta", cName),
      thresholdGamma: gamma,
      thresholdProportionCorrect: reader.read(
        "thresholdProportionCorrect",
        cName,
      ),
    };
    requireQuestRanges(cName, criterionValues);
    const criterionError = questCriterionError(
      Number(criterionValues.thresholdGamma),
      Number(criterionValues.thresholdDelta),
      Number(criterionValues.thresholdProportionCorrect),
    );
    if (criterionError)
      throw new Error(`${criterionError} Condition ${cName}.`);
    /*
      Other parameters specified for QuestHandler:
      - stopInterval
      - grain
      - method
    */
    for (const property in questValues) {
      conditionsList[i][property] = questValues[property];
    }
  }
  return conditionsList;
};
