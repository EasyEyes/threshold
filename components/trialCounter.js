import { isAdjustmentCondition } from "./adjustmentKinds.ts";
import { rc, status, viewingDistanceCm } from "./global.js";
import { replacePlaceholders } from "./multiLang.js";
import { Screens } from "./multiple-displays/globals.ts";
import { updateNearestPointFromRc } from "./multiple-displays/utils.ts";
import { readi18nPhrases } from "./readPhrases.js";

export function getTrialInfoStr(
  L,
  showCounterBool,
  showViewingDistanceBool,
  currentTrialIndex,
  currentTrialLength,
  currentBlockIndex,
  blockCount,
  viewingDistanceCm_,
  taskKind,
) {
  let res = "";
  if (showCounterBool) {
    if (currentTrialIndex && currentTrialLength) {
      const phrase =
        taskKind === "reading"
          ? "T_counterReadingPageBlock"
          : "T_counterTrialBlock";
      res = replacePlaceholders(
        readi18nPhrases(phrase, L),
        currentTrialIndex,
        currentTrialLength,
        currentBlockIndex,
        blockCount,
      );
    } else {
      // On block instructions, just show block#
      res = replacePlaceholders(
        readi18nPhrases("T_counterBlock", L),
        currentBlockIndex,
        blockCount,
      );
    }
  }

  if (showViewingDistanceBool) {
    viewingDistanceCm.current = rc.viewingDistanceCm
      ? rc.viewingDistanceCm.value
      : viewingDistanceCm.desired;
    Screens[0].viewingDistanceCm = viewingDistanceCm.current;
    updateNearestPointFromRc(0, rc);

    res +=
      " " +
      replacePlaceholders(
        readi18nPhrases("T_counterCm", L),
        viewingDistanceCm.current?.toFixed(1) || viewingDistanceCm.current,
      );
  }

  return res;
}

// Wall-clock throttle: first call always paints, then at most once per
// periodMs, regardless of frame phase.
let lastUpdateMs = -Infinity;
const periodMs = 500;

// Force the next liveUpdateTrialCounter call to paint (call at block start).
export const resetTrialCounterThrottle = () => {
  lastUpdateMs = -Infinity;
};

/** Y override when a bottom question section would cover the page-turn hint. */
export const getReadingQuestionTinyHintY = (
  whereRaw,
  spareFractionRaw,
  height,
) => {
  // Match page placement: empty/invalid values mean "top".
  const where = ["top", "bottom", "left", "right"].includes(whereRaw)
    ? whereRaw
    : "top";
  if (where !== "top") return undefined;
  const f = Math.max(0, Math.min(1, Number(spareFractionRaw) || 0));
  return -height / 2 + f * height + 0.03 * height;
};

/** Position on first use, routine boundaries, resize, or hint-Y changes. */
export const createInstructionStimPositioner = (
  trialCounterStim,
  tinyHintStim,
) => {
  let lastWidth;
  let lastHeight;
  let lastTinyHintY;
  return (forceReposition = false, tinyHintY) => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const bottom = -height / 2;
    const nextTinyHintY = tinyHintY ?? bottom;
    if (
      !forceReposition &&
      width === lastWidth &&
      height === lastHeight &&
      nextTinyHintY === lastTinyHintY
    ) {
      return;
    }
    lastWidth = width;
    lastHeight = height;
    lastTinyHintY = nextTinyHintY;
    trialCounterStim.setPos([width / 2, bottom]);
    tinyHintStim.setPos([0, nextTinyHintY]);
  };
};

export const liveUpdateTrialCounter = (
  L,
  showCounterBool,
  showViewingDistanceBool,
  currentTrialIndex,
  currentTrialLength,
  currentBlockIndex,
  blockCount,
  viewingDistanceCm,
  taskKind,
  trialCounterStim,
) => {
  const nowMs = performance.now();
  if (nowMs - lastUpdateMs >= periodMs) {
    lastUpdateMs = nowMs;
    trialCounterStim.setText(
      getTrialInfoStr(
        L,
        showCounterBool,
        showViewingDistanceBool,
        currentTrialIndex,
        currentTrialLength,
        currentBlockIndex,
        blockCount,
        viewingDistanceCm,
        taskKind,
      ),
    );
  }
};

/// Increment block-level trial counters and their per-condition mirrors
/// (the mirrors feed the end-of-block percent-correct popup, which
/// aggregates only conditions with showPercentCorrectBool=TRUE).
export const incrementTrialCompletedThisBlock = (BC) => {
  status.trialCompleted_thisBlock++;
  status.nthTrialCompletedThisBlockByCondition.set(
    BC,
    status.nthTrialCompletedThisBlockByCondition.get(BC) + 1,
  );
};
export const incrementTrialCorrectThisBlock = (BC) => {
  status.trialCorrect_thisBlock++;
  status.nthTrialCorrectThisBlockByCondition.set(
    BC,
    status.nthTrialCorrectThisBlockByCondition.get(BC) + 1,
  );
};

/// Update trial counters
// Always called at the start of a trial,
// to increment our count of trials attempted.
export const incrementTrialsAttempted = (BC) => {
  const prev = status.nthTrialAttemptedByCondition.get(BC);
  status.nthTrialAttemptedByCondition.set(BC, prev + 1);
};
// Potentially called at the end of a trial, to increment
// our count of trials completed successfully,
// ie given to QUEST
export const incrementTrialsCompleted = (BC, paramReader) => {
  const prev = status.nthTrialByCondition.get(BC);
  status.nthTrialByCondition.set(BC, prev + 1);
  // These targetKinds count their own trials. An adjustment that is a kind
  // of trial of its own (adjustmentKinds.ts) does not, whatever its
  // targetKind cell says.
  // TODO can this !rsvp&!repeated clause be removed?
  if (
    isAdjustmentCondition(paramReader, BC) ||
    !["rsvpReading", "repeatedLetters", "image"].includes(
      paramReader.read("targetKind", BC),
    )
  )
    incrementTrialCompletedThisBlock(BC);
};
