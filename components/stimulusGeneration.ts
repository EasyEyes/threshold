import type { ParamReader } from "../parameters/paramReader";
import { restrictLevel } from "./bounding";
import {
  restrictLevelBeforeFixation,
  restrictLevelAfterFixation,
} from "./boundingNew";
import {
  restrictRepeatedLettersSpacing,
  generateRepeatedLettersStims,
} from "./repeatedLetters";
import { generateRSVPReadingTargetSets } from "./rsvpReading";
import { warning } from "./errorHandling";
import { getTargetStim } from "./letter";
import { beginAutoTrial, recordAutoRasterSec } from "./fontPreRenderAuto";
import { readTargetTask, requireValidViewingDistanceCm } from "./utils";
import { isFontLTR, readFontDirection } from "./fontDirection.js";
import { PsychoJS } from "../psychojs/src/core";
import type { TextStim } from "./types";
import type {
  State,
  PartOfTrial,
  StimulusResults,
  LetterState,
  RepeatedLettersState,
  RsvpReadingState,
  VernierState,
  LetterStimulusResults,
  RepeatedLettersStimulusResults,
  VernierStimulusResults,
  TextStimsLetter,
  CharactersLetter,
} from "./stimulus";
import { rc, viewingDistanceCm } from "./global";
import { Screens } from "./multiple-displays/globals";
import { updateNearestPointFromRc } from "./multiple-displays/utils";

/**
 * General entry-point for generating the stimuli for a given trial.
 * Specifically, this is the stimulus generation code that is dependent
 * on viewing distance and therefore might need to be rerun during a trial.
 * @param block_condition
 * @param reader
 * @param extraInfo
 * @returns
 */
// NOTE Might throw, use in a catch/try in threshold.js ie with onStimulusGenerated/onStimulusGenerationFailed
export const getStimulus = (
  block_condition: string,
  reader: ParamReader,
  extraInfo: State,
): StimulusResults => {
  const targetKind = reader.readString("targetKind", block_condition);
  if (!_isAllNecessaryStateProvided(extraInfo, targetKind)) {
    throw new Error("Failed to get stimulus, missing input parameters");
  }
  // Clamp proposedLevel by thresholdParameterMax, so that every stimulus
  // path respects the experimenter's configured maximum regardless of
  // whether getStimulus is called with the raw Quest value or the
  // constrained one.
  if ("proposedLevel" in extraInfo && extraInfo.proposedLevel !== undefined) {
    extraInfo.proposedLevel = Math.min(
      extraInfo.proposedLevel,
      Math.log10(reader.readNumber("thresholdParameterMax", block_condition)),
    );
  }
  updateNearestPointFromRc(0, rc);
  const nextViewingDistanceCm = requireValidViewingDistanceCm(
    rc.viewingDistanceCm,
    viewingDistanceCm.desired,
    viewingDistanceCm.max,
  );
  viewingDistanceCm.current = nextViewingDistanceCm;
  Screens[0].viewingDistanceCm = nextViewingDistanceCm;
  switch (targetKind) {
    case "letter":
      return getLettersStimulus(
        block_condition,
        reader,
        extraInfo as LetterState,
      );
    case "repeatedLetters":
      return getRepeatedLettersStimulus(
        block_condition,
        reader,
        extraInfo as RepeatedLettersState,
      );
    case "rsvpReading":
      return getRsvpReadingStimulus(
        block_condition,
        reader,
        extraInfo as RsvpReadingState,
      );
    case "vernier":
      return getVernierStimulus(
        block_condition,
        reader,
        extraInfo as VernierState,
      );
    default:
      throw new Error(
        `targetKind == ${targetKind} not yet supported by getStimulus`,
      );
  }
};

const getLettersStimulus = (
  block_condition: string,
  reader: ParamReader,
  extraInfo: LetterState,
): LetterStimulusResults => {
  const version: number = Number(
    reader.read("EasyEyesLettersVersion", block_condition),
  );

  let level, stimulusParameters, characterSetBoundingRect;
  if (version === 1) {
    const proposedLevel = extraInfo.proposedLevel;
    const characterSetBoundingRect = extraInfo.characterSetBoundingRect;
    ({ level, stimulusParameters } = getLettersStimulusV1(
      block_condition,
      reader,
      proposedLevel,
      characterSetBoundingRect,
    ));
  } else {
    ({ level, stimulusParameters, characterSetBoundingRect } =
      getLettersStimulusV2(
        block_condition,
        reader,
        extraInfo.characterSetBoundingRect,
        extraInfo.stage as PartOfTrial,
        extraInfo.characters,
        extraInfo.proposedLevel,
      ));
  }
  let letterTiming: any = {};
  const preRenderFrameN = extraInfo.frameN;
  // fontPreRender=auto: the beforeFixation generation is the trial's
  // INITIAL generation (trial begin); the gate's re-arms and the final
  // generation use afterFixation. Old-stim presence cannot mark this
  // boundary — the runtime keeps letterTextStims current across trials,
  // so every generation after trial 1 receives the previous trial's
  // stims (identity mismatch forces recreation anyway).
  if (extraInfo.stage === "beforeFixation") beginAutoTrial();
  const stims: TextStimsLetter = _getLetterTextStims(
    reader,
    block_condition,
    stimulusParameters,
    extraInfo.characters,
    extraInfo.textStims,
  );
  // Ready letter stims, by drawing at 0 opacity, and marking preRenderStartSec
  const autoMeasure = reader.read("fontPreRender", block_condition) === "auto";
  Object.entries(stims).forEach(([key, stim]: [string, TextStim]) => {
    if (key === "target") {
      letterTiming["preRenderStartSec"] = performance.now() / 1000;
    }
    if (autoMeasure) {
      // PIXI's Text raster is lazy (dirty flag until first draw); the
      // 0-opacity pre-render below would raster it in this frame's
      // render pass. Force it synchronously instead — same frame, same
      // block — so its cost is measurable. This measurement is the auto
      // re-arm decision's basis (fontPreRenderAuto.ts).
      const t0 = performance.now();
      (stim as any)._updateIfNeeded?.();
      recordAutoRasterSec((performance.now() - t0) / 1000);
    }
    // @ts-ignore
    stim.setOpacity(0);
    stim.setAutoDraw(true);
    stim.status = PsychoJS.Status.NOT_STARTED;
  });
  return {
    level,
    stimulusParameters,
    stims,
    characterSetBoundingRect,
    letterTiming,
    preRenderFrameN,
  };
};

// Post-bounding (which will depend on EasyEyesLetterVersion), get the actual PsychoJS::TextStim objects
const _getLetterTextStims = (
  reader: ParamReader,
  block_condition: string,
  stimulusParameters: any,
  characters: any,
  textStims: any,
) => {
  const stimsToReturn: any = {};
  switch (reader.read("thresholdParameter", block_condition)) {
    // ACUITY
    case "targetSizeDeg":
      stimsToReturn.target = getTargetStim(
        stimulusParameters,
        reader,
        block_condition,
        characters.target,
        textStims.target,
      );
      break;
    // SPACING
    case "spacingDeg":
      switch (reader.read("spacingRelationToSize", block_condition)) {
        case "none":
        case "ratio":
          stimsToReturn.target = getTargetStim(
            stimulusParameters,
            reader,
            block_condition,
            characters.target,
            textStims.target,
          );

          // flanker1 === outer flanker
          stimsToReturn.flanker1 = getTargetStim(
            stimulusParameters,
            reader,
            block_condition,
            characters.flanker1,
            textStims.flanker1,
            1,
          );
          // flanker2 === inner flanker
          stimsToReturn.flanker2 = getTargetStim(
            stimulusParameters,
            reader,
            block_condition,
            characters.flanker2,
            textStims.flanker2,
            2,
          );
          if (textStims.hasOwnProperty("flanker3"))
            stimsToReturn.flanker3 = getTargetStim(
              stimulusParameters,
              reader,
              block_condition,
              characters.flanker3,
              textStims.flanker3,
              3,
            );
          if (textStims.hasOwnProperty("flanker4"))
            stimsToReturn.flanker4 = getTargetStim(
              stimulusParameters,
              reader,
              block_condition,
              characters.flanker4,
              textStims.flanker4,
              4,
            );
          break;
        case "typographic":
          // ...include the flankers in the same string/stim as the target.
          const tripletCharacters =
            characters.flanker1 + characters.target + characters.flanker2;
          stimsToReturn.target = getTargetStim(
            stimulusParameters,
            reader,
            block_condition,
            tripletCharacters,
            textStims.target,
          );
          break;
      }
  }
  if (!stimsToReturn.target)
    throw new Error(
      `No letter target for thresholdParameter=${reader.read(
        "thresholdParameter",
        block_condition,
      )}. Letter blocks implement only spacingDeg and targetSizeDeg.`,
    );
  return stimsToReturn;
};

const getLettersStimulusV1 = (
  block_condition: string,
  reader: ParamReader,
  proposedLevel: number,
  characterSetBoundingRect: any,
): { level: number; stimulusParameters: any } => {
  const [level, stimulusParameters] = restrictLevel(
    proposedLevel,
    reader.read("thresholdParameter", block_condition),
    characterSetBoundingRect,
    reader.read("spacingDirection", block_condition),
    reader.read("spacingRelationToSize", block_condition),
    reader.read("spacingSymmetry", block_condition),
    reader.read("spacingOverSizeRatio", block_condition),
    reader.read("targetSizeIsHeightBool", block_condition),
    reader.read("spacingIsOuterBool", block_condition),
  );

  return { level, stimulusParameters };
};
const getLettersStimulusV2 = (
  block_condition: string,
  reader: ParamReader,
  characterSetBoundingRectOld: any,
  stage: PartOfTrial,
  characters?: CharactersLetter,
  proposedLevel?: number,
): {
  level: number;
  stimulusParameters: any;
  characterSetBoundingRect: any;
} => {
  if (stage === "afterFixation" && !(characters?.target && proposedLevel)) {
    throw new Error(
      `targetCharacter (${characters?.target}) and proposedLevel (${proposedLevel}) must be provided for afterFixation letter stimulus generation.`,
    );
  }
  let level, stimulusParameters, characterSetBoundingRect;

  if (stage === "beforeFixation") {
    // fontPreRender=buffer/auto: raster the REAL stimulus now, before
    // the fixation task, at the current fixation position. The tracking
    // window's regeneration then reuses it (setPos + renderScale in
    // getTargetStim) — the gate never rasterizes on the main thread.
    // (auto must pre-render the real stimulus too: its per-trial
    // decision basis is the measured cost of THIS raster.)
    // Offscreen at pre-render falls back to the placeholder, deferring
    // to the normal afterFixation handling.
    if (
      ["buffer", "auto"].includes(
        String(reader.read("fontPreRender", block_condition)),
      ) &&
      characters?.target &&
      proposedLevel !== undefined
    ) {
      [level, stimulusParameters] = restrictLevelAfterFixation(
        proposedLevel,
        reader.read("thresholdParameter", block_condition),
        characterSetBoundingRectOld,
        reader.read("spacingDirection", block_condition),
        reader.read("spacingRelationToSize", block_condition),
        reader.read("spacingSymmetry", block_condition),
        reader.read("spacingOverSizeRatio", block_condition),
        reader.read("targetSizeIsHeightBool", block_condition),
        reader.read("spacingIsOuterBool", block_condition),
        reader.readBoolean("showBoundingBoxBool", block_condition),
        isFontLTR(readFontDirection(reader, block_condition)),
        readTargetTask(block_condition),
        reader.read("targetKind", block_condition),
        characters.target,
        reader.readNumber("fontSizeReferencePx", block_condition),
      );
      characterSetBoundingRect = characterSetBoundingRectOld;
      if (level !== "target is offscreen")
        return {
          level: level as number,
          stimulusParameters,
          characterSetBoundingRect,
        };
    }
    let _levelSeemsToBeUnusedInBeforeFixationATM;
    [
      _levelSeemsToBeUnusedInBeforeFixationATM,
      stimulusParameters,
      characterSetBoundingRect,
    ] = restrictLevelBeforeFixation(
      readTargetTask(block_condition),
      reader.read("targetKind", block_condition),
      reader.read("thresholdParameter", block_condition),
      reader.read("spacingRelationToSize", block_condition),
      reader.read("spacingSymmetry", block_condition),
      reader.read("spacingOverSizeRatio", block_condition),
      isFontLTR(readFontDirection(reader, block_condition)),
      characterSetBoundingRectOld,
      String(reader.read("fontCharacterSet", block_condition)).split(""),
      reader.readString("spacingDirection", block_condition),
      reader.readBoolean("targetSizeIsHeightBool", block_condition),
      characters,
    );
  } else if (stage === "afterFixation") {
    [level, stimulusParameters] = restrictLevelAfterFixation(
      proposedLevel,
      reader.read("thresholdParameter", block_condition),
      characterSetBoundingRectOld,
      reader.read("spacingDirection", block_condition),
      reader.read("spacingRelationToSize", block_condition),
      reader.read("spacingSymmetry", block_condition),
      reader.read("spacingOverSizeRatio", block_condition),
      reader.read("targetSizeIsHeightBool", block_condition),
      reader.read("spacingIsOuterBool", block_condition),
      reader.readBoolean("showBoundingBoxBool", block_condition),
      isFontLTR(readFontDirection(reader, block_condition)),
      readTargetTask(block_condition),
      reader.read("targetKind", block_condition),
      characters?.target,
      reader.readNumber("fontSizeReferencePx", block_condition),
    );
    characterSetBoundingRect = characterSetBoundingRectOld;
    if (level === "target is offscreen") {
      const {
        targetLocationPx,
        targetEccentricityDeg,
        screenRectPx,
        screenRectDeg,
        fixationXYPX,
        viewingDistanceCm,
        screenWidthCm,
        screenHeightCm,
      } = stimulusParameters as any;
      throw new Error(
        `Target is off screen. Target location ${targetLocationPx} px, eccentricity ${targetEccentricityDeg} deg. Screen rect ${screenRectPx} px = ${screenRectDeg} deg. Fixation ${fixationXYPX} px. Screen size ${screenWidthCm}x${screenHeightCm} cm. Viewing distance ${viewingDistanceCm} cm.`,
      );
    }
  } else {
    throw new Error(`Invalid stage ${stage}`);
  }
  return { level: Number(level), stimulusParameters, characterSetBoundingRect };
};

const getRepeatedLettersStimulus = (
  block_condition: string,
  reader: ParamReader,
  extraInfo: RepeatedLettersState,
): RepeatedLettersStimulusResults => {
  if (reader.read("thresholdParameter", block_condition) !== "spacingDeg")
    throw new Error(
      "repeatedLetters implements QUEST-controlled spacingDeg only.",
    );
  // Replace = release the old + build the new: replacement without release
  // leaks the raster canvases (pixi keeps them until disposed).
  extraInfo.previousStims?.forEach((s) => s.release());

  // Restrict the proposed level to physical constraints
  const [level, stimulusParameters] = restrictRepeatedLettersSpacing(
    extraInfo.proposedLevel,
    [
      reader.read("targetEccentricityXDeg", block_condition),
      reader.read("targetEccentricityYDeg", block_condition),
    ],
    extraInfo.characterSetBoundingRect,
  ) as [number, any];

  // Generate the stimuli
  let stims = generateRepeatedLettersStims(stimulusParameters);

  // The stimuli and information there about
  const infoForRepeatedLettersConfig = {
    stims,
    level,
    stimulusParameters,
  };
  return infoForRepeatedLettersConfig;
};
const getRsvpReadingStimulus = (
  block_condition: string,
  reader: ParamReader,
  extraInfo: RsvpReadingState,
) => {
  const { displaySets, identificationSets } = generateRSVPReadingTargetSets(
    (extraInfo as RsvpReadingState).thisTrialWords,
    (extraInfo as RsvpReadingState).durationSec,
    reader,
    block_condition,
    (extraInfo as RsvpReadingState).fontOpacity ?? 1,
  );
  return { targetSets: displaySets, identificationSets };
};
const getVernierStimulus = (
  block_condition: string,
  reader: ParamReader,
  extraInfo: VernierState,
): VernierStimulusResults => {
  const vernier = extraInfo.vernier;
  vernier.update(
    reader,
    block_condition,
    Math.pow(10, extraInfo.proposedLevel),
  );

  return {
    vernier, // Include updated vernier instance
  };
};

// Fn that takes a js object and determines if it has all the
//  properties required by the State type for the given targetKind
const _isAllNecessaryStateProvided = (
  extraInfo: State,
  targetKind: string,
): boolean => {
  switch (targetKind) {
    case "letter":
      if (
        !(
          extraInfo.hasOwnProperty("proposedLevel") &&
          extraInfo.hasOwnProperty("characterSetBoundingRect")
        )
      ) {
        warning(
          `Missing information needed to generate letter stimuli, expected 'proposedLevel' and 'characterSetBoundingRect'. ${extraInfo.toString()}`,
        );
        return false;
      }
      break;
    case "repeatedLetters":
      if (
        !extraInfo.hasOwnProperty("proposedLevel") ||
        !extraInfo.hasOwnProperty("characterSetBoundingRect")
      ) {
        warning(
          `Missing information needed to generate repeated letter stimuli, expected 'proposedLevel' and 'characterSetBoundingRect'. ${extraInfo.toString()}`,
        );
        return false;
      }
      break;
    case "rsvpReading":
      if (
        !extraInfo.hasOwnProperty("thisTrialWords") ||
        !extraInfo.hasOwnProperty("durationSec")
      ) {
        warning(
          `Missing information needed to generate rsvpReading stimuli, expected 'thisTrialWords' and 'durationSec'. ${extraInfo.toString()}`,
        );
        return false;
      }
      break;
    case "vernier":
      if (
        !extraInfo.hasOwnProperty("proposedLevel") ||
        !extraInfo.hasOwnProperty("vernier")
      ) {
        warning(
          `Missing information needed to generate vernier stimuli, expected 'proposedLevel' and 'vernier'. ${extraInfo.toString()}`,
        );
        return false;
      }
      break;
    default:
      warning(
        `targetKind '${targetKind}' not supported by stimulusGeneration::_isAllNecessaryStateProvided.`,
      );
  }

  return true;
};
