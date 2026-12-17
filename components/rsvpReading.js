import { PsychoJS } from "../psychojs/src/core";
import { TextStim } from "../psychojs/src/visual";
import {
  font,
  letterConfig,
  readingConfig,
  readingFrequencyToWordArchive,
  readingUsedText,
  rsvpReadingTargetSets,
  rsvpReadingTiming,
  status,
  phraseIdentificationResponse,
  dummyStim,
  rsvpReadingResponse,
  rsvpSpeechRuntime,
  fontSize,
  keypad,
  targetEccentricityDeg,
  showTimingBarsBool,
} from "./global";
import { psychoJS } from "./globalPsychoJS";
import {
  endSoundBackground,
  setSoundBackgroundPhase,
} from "./soundBackground.js";
import {
  incrementTrialCompletedThisBlock,
  incrementTrialCorrectThisBlock,
} from "./trialCounter.js";
import {
  getEvenlySpacedValues,
  logger,
  sampleWithReplacement,
  shuffle,
  toFixedNumber,
  showCursor,
  drawTimingBars,
} from "./utils";
import {
  findReadingSize,
  getThisBlockPagesForAGivenCondition,
} from "./readingAddons";
import {
  canonical,
  prepareReadingQuestions,
  tokenizeWordsIndividually,
} from "./reading";

import {
  getPhraseIdentificationReactionTimes,
  noteStimulusOnsetForPhraseIdentification,
  showPhraseIdentification,
} from "./response";
import { colorRGBASnippetToRGBA } from "./utils";
import { getDrawnFont } from "./fontTransparency.ts";
import { defineTargetForCursorTracking } from "./cursorTracking";
import { paramReader } from "../parameters/paramReader.ts";
import { XYPxOfDeg } from "./multiple-displays/utils.ts";
import { isFontLTR, readFontDirection } from "./fontDirection.js";
import { readFontMetricsCharacterSet } from "../preprocess/fontPixiMetricsStringDefault";
import {
  getRsvpReadingQuestionResponseType,
  isRsvpReadingAutomaticSpeechResponseMode,
  isRsvpReadingExperimenterResponseMode,
  isRsvpReadingMatrixResponseMode,
} from "./rsvpSpeech/rsvpSpeechMode.ts";
import {
  RSVP_SPEECH_PARAMETER_NAMES,
  allowRsvpSpeechProviderFinalization,
  closeActiveRsvpSpeechTrial,
  injectRsvpSpeechTranscriptForSimulation,
  startRsvpSpeechCapture,
} from "./rsvpSpeech/rsvpSpeechRuntime.ts";
import { isGoogleRelayProvider } from "./speech/speechToken.ts";
import { registerRsvpSpeechResult } from "./rsvpSpeech/rsvpSpeechRegistrar.ts";
import { simulateActive } from "./simulatedState.ts";
import { rsvpSpeechFinishInstructions } from "./rsvpSpeech/rsvpSpeechPhrases";
import {
  centerRsvpSpeechResponseInstructions,
  updateRsvpSpeechTrialUi,
} from "./rsvpSpeech/rsvpSpeechUi";
import { getActiveRsvpSpeechDiagnosticTrial } from "./rsvpSpeech/rsvpSpeechDiagnostics";

export class RSVPReadingTargetSet {
  constructor(
    word,
    position,
    durationSec,
    orderNumber,
    foilWords,
    paramReader,
    BC,
    displayText,
    // Effective transparency of the text (see fontTransparency.ts).
    opacity = 1.0,
  ) {
    this.word = word;
    this.opacity = opacity;
    this.displayText = displayText || word;
    this.foilWords = foilWords;
    this.position = position;
    this.startTime = undefined; //durationSec * orderNumber;
    this.durationSec = durationSec;
    this.orderNumber = orderNumber;
    this.flankerCharacterSet = paramReader
      .read("rsvpReadingFlankerCharacterSet", BC)
      .split("");

    this.paramReader = paramReader;
    this.BC = BC;
    // For use if spacingRelationToSize === ratio
    this._heightPx = getRSVPReadingHeightPx(this.paramReader, this.BC);
    this._spacingPx = this._heightPx * letterConfig.spacingOverSizeRatio;

    this.flankerLettersUsed = [];

    this.stims = this.generateStims();
    this.stimsNominalPositions = [...this.stims.map((s) => s.getPos())];
    this.measuredDuration = undefined;
  }
  generateStims() {
    // Determine target and distractor strings
    const strings = this._generateStimStrings();
    // Create the stims for those strings
    switch (letterConfig.spacingRelationToSize) {
      case "ratio":
        return this._generateRatioStims(strings);
      case "typographic":
        return this._generateTypographicStims(strings);
      default:
        // TODO add compiler check to ensure spacingRelationToSize in [ratio, typographic] for rsvpReading
        console.error(
          `Unsupported spacingRelationToSize: ${letterConfig.spacingRelationToSize}`,
        );
        return this._generateRatioStims(strings);
    }
  }
  _generateStimStrings() {
    let strings = [];
    if (this.flankerCharacterSet.length > 0) {
      const lineLength = this.displayText.length + 2;
      strings.push(
        sampleWithReplacement(this.flankerCharacterSet, lineLength).join(""),
      );
      strings.push(
        sampleWithReplacement(this.flankerCharacterSet, 1).join("") +
          this.displayText +
          sampleWithReplacement(this.flankerCharacterSet, 1).join(""),
      );
      strings.push(
        sampleWithReplacement(this.flankerCharacterSet, lineLength).join(""),
      );
    } else {
      strings.push(this.displayText);
    }
    return strings;
  }
  _generateRatioStims(strings) {
    if (strings.length > 1) {
      const topRowPosition = [
        this.position[0],
        this.position[1] + this._spacingPx,
      ];
      const bottomRowPosition = [
        this.position[0],
        this.position[1] - this._spacingPx,
      ];
      const topRowFlankerLetters = _generateLetterStimsForWord(
        strings[0],
        topRowPosition,
        this._heightPx,
        this._spacingPx,
        `topFlanker-${this.orderNumber}`,
        this.BC,
        this.paramReader,
        this.opacity,
      );
      const targetRowLetters = _generateLetterStimsForWord(
        strings[1],
        this.position,
        this._heightPx,
        this._spacingPx,
        `middleRow-${this.orderNumber}`,
        this.BC,
        this.paramReader,
        this.opacity,
      );
      const bottomRowFlankerLetters = _generateLetterStimsForWord(
        strings[2],
        bottomRowPosition,
        this._heightPx,
        this._spacingPx,
        `bottomFlanker-${this.orderNumber}`,
        this.BC,
        this.paramReader,
        this.opacity,
      );
      return [
        ...topRowFlankerLetters,
        ...targetRowLetters,
        ...bottomRowFlankerLetters,
      ];
    } else {
      return _generateLetterStimsForWord(
        this.displayText,
        this.position,
        this._heightPx,
        this._spacingPx,
        `middleRow-${this.orderNumber}`,
        this.BC,
        this.paramReader,
        this.opacity,
      );
    }
  }

  _generateTypographicStims(strings) {
    const text = strings.join("\n");
    // Transparency is a linear-light mix with the screen color, drawn
    // opaque (see fontTransparency.ts).
    const drawnFont = getDrawnFont(
      font.colorRGBA,
      this.paramReader.read("screenColorRGBA", this.BC),
      this.opacity,
    );
    // TODO use Paragraph class
    const readingStim = new TextStim({
      name: `typographicReadingTarget-${this.orderNumber}}`,
      win: psychoJS.window,
      text: text,
      font: font.name,
      pos: this.position,
      units: "pix",
      height: this._heightPx,
      wrapWidth: window.innerWidth * 2,
      ori: 0.0,
      color: colorRGBASnippetToRGBA(drawnFont.colorRGBA),
      opacity: drawnFont.opacity,
      depth: 999999,
      padding: this.paramReader.read("fontPadding", this.BC),
      characterSet: readFontMetricsCharacterSet(this.paramReader, this.BC),
      language: font.language,
      direction: font.direction,
      kerning: font.kerning,
      textRendering: font.textRendering,
    });
    readingStim.setPadding(this.paramReader.read("fontPadding", this.BC));
    readingConfig.height = findReadingSize(
      this.paramReader.read("readingSetSizeBy", this.BC),
      this.paramReader,
      readingStim,
      "condition",
    );
    fontSize.current = readingConfig.height;
    readingStim.setHeight(readingConfig.height);
    readingStim.setText(text);
    if (font.letterSpacing) {
      readingStim.setLetterSpacingByProportion(font.letterSpacing);
    }
    return [readingStim];
  }
}

export class Category {
  constructor(targetWord, foils) {
    this.target = targetWord;
    this.foils = foils;
    // The list of all possible responses for each set, the target word mixed in with the foils.
    this.elements = shuffle([this.target, ...this.foils]);
  }
}

export class rsvpReadingTrialWords {
  constructor(
    sequence,
    responseOptions,
    wordsPerScreen = 1,
    testedPerScreen = 1,
  ) {
    this.sequence = sequence;
    const keys = tokenizeWordsIndividually(sequence);
    const sequenceParts = sequence.split(/\s/);
    const remainingResponseOptions = responseOptions.slice();

    const allOrderedOptions = keys.map((k, i) => {
      const targetWords = remainingResponseOptions.map(
        (responses) => responses[0],
      );
      const improperAddress = targetWords.indexOf(k.toLowerCase());
      let properOptions = remainingResponseOptions
        .splice(improperAddress, 1)
        .pop();
      properOptions = [sequenceParts[i], ...properOptions.slice(1)];
      return properOptions;
    });

    const numberOfScreens = Math.ceil(keys.length / wordsPerScreen);

    // Per-tested-word arrays (drive response/identification)
    this.targetWords = [];
    this.foils = [];
    this.responseOptions = [];
    this.displayTexts = [];
    // Per-screen array (drives stimulus display, one entry per screen)
    this.screens = [];

    for (let s = 0; s < numberOfScreens; s++) {
      const startIdx = s * wordsPerScreen;
      const endIdx = Math.min(startIdx + wordsPerScreen, keys.length);
      const screenSize = endIdx - startIdx;
      const displayText = sequenceParts.slice(startIdx, endIdx).join(" ");

      const allIndices = Array.from({ length: screenSize }, (_, i) => i);
      const testedLocalIndices = shuffle([...allIndices])
        .slice(0, Math.min(testedPerScreen, screenSize))
        .sort((a, b) => a - b);

      const nonTestedWords = allIndices
        .filter((i) => !testedLocalIndices.includes(i))
        .map((i) => sequenceParts[startIdx + i].toLowerCase());

      const screenTestedWords = [];
      const screenFoils = [];
      for (const localIdx of testedLocalIndices) {
        const globalIdx = startIdx + localIdx;
        const options = allOrderedOptions[globalIdx];
        const filteredFoils = options
          .slice(1)
          .filter((foil) => !nonTestedWords.includes(foil.toLowerCase()));

        this.targetWords.push(options[0]);
        this.foils.push(filteredFoils);
        this.responseOptions.push(shuffle([options[0], ...filteredFoils]));
        this.displayTexts.push(displayText);
        screenTestedWords.push(options[0]);
        screenFoils.push(filteredFoils);
      }

      this.screens.push({
        displayText,
        allWords: sequenceParts.slice(startIdx, endIdx),
        testedWords: screenTestedWords,
        testedFoils: screenFoils,
      });
    }
  }
}

export const getThisBlockRSVPReadingWords = (reader, block) => {
  const conditions = reader.conditions.filter((c) => c.block === block);
  const numTrialsPerConditionArr = reader.read("conditionTrials", block);

  const wordsPerCondition = {};
  conditions.forEach((c, i) => {
    const BC = c.block_condition;
    const numberOfWords = reader.read("rsvpReadingNumberOfWords", BC);
    const wordsPerScreen = reader.read("rsvpReadingWordsPerScreen", BC);
    const testedPerScreen = reader.read("rsvpReadingWordsTestedPerScreen", BC);
    const totalWordsPerSequence = numberOfWords;
    const numTrials = numTrialsPerConditionArr[i];

    const pages = getThisBlockPagesForAGivenCondition(
      reader,
      BC,
      dummyStim,
      1,
      numTrials,
      totalWordsPerSequence,
    );
    const trials = pages
      .flatMap((s) => s.split("\n"))
      .map((a) => a.replace(/\t/g, ""));

    const responseOptionsPerTrial = trials.map((trial) => {
      const individuallyTokenizedWords = tokenizeWordsIndividually(trial);
      const nQuestions = individuallyTokenizedWords.length;
      const nAnswers = reader.read("rsvpReadingNumberOfResponseOptions", BC);
      const readingCorpusFoils = reader.read("readingCorpusFoils", BC);
      const questions = prepareReadingQuestions(
        nQuestions,
        nAnswers,
        individuallyTokenizedWords,
        readingFrequencyToWordArchive[reader.read("readingCorpus", BC)],
        getRsvpReadingQuestionResponseType(
          rsvpReadingResponse.responseTypeForCurrentBlock[i],
        ),
        "rsvpReading",
        reader.read("rsvpReadingRequireUniqueWordsBool", BC),
        readingCorpusFoils,
        reader.read("readingCorpusFoilsExclude", BC),
        reader.read("readingCorpus", BC),
        reader.read("readingCorpusTargetsExclude", BC),
      );
      const responseOptions = questions.map((q) => [
        q.correctAnswer,
        ...q.foils,
      ]);
      const sortByArray = individuallyTokenizedWords.map((word) =>
        canonical(word, "individuallyTokenizedWords"),
      );
      responseOptions.sort(
        (a, b) =>
          sortByArray.indexOf(canonical(a[0], "responseOptions a[0]")) -
          sortByArray.indexOf(canonical(b[0], "responseOptions b[0]")),
      );
      return responseOptions;
    });

    wordsPerCondition[BC] = trials.map(
      (sequence, j) =>
        new rsvpReadingTrialWords(
          sequence,
          responseOptionsPerTrial[j],
          wordsPerScreen,
          testedPerScreen,
        ),
    );
  });
  return wordsPerCondition;
};

/**
 * @param {rsvpReadingTrialWords} wordsForThisTrial
 * @param {number} durationSec
 * @param {Reader} paramReader
 * @param {string} BC
 * @param {number} [fontOpacity=1] effective transparency of the text
 * @returns {{ displaySets: RSVPReadingTargetSet[], identificationSets: RSVPReadingTargetSet[] }}
 */
export const generateRSVPReadingTargetSets = (
  wordsForThisTrial,
  durationSec,
  paramReader,
  BC,
  fontOpacity = 1.0,
) => {
  const position = XYPxOfDeg(0, [
    targetEccentricityDeg.x,
    targetEccentricityDeg.y,
  ]);

  // One target set per screen, for sequential stimulus display
  const displaySets = wordsForThisTrial.screens.map(
    (screen, i) =>
      new RSVPReadingTargetSet(
        screen.testedWords[0] || screen.allWords[0],
        position,
        durationSec,
        i,
        screen.testedFoils[0] || [],
        paramReader,
        BC,
        screen.displayText,
        fontOpacity,
      ),
  );

  // One target set per tested word, for identification/response
  const identificationSets = wordsForThisTrial.targetWords.map(
    (targetWord, i) =>
      new RSVPReadingTargetSet(
        targetWord,
        position,
        durationSec,
        i,
        wordsForThisTrial.foils[i],
        paramReader,
        BC,
        wordsForThisTrial.displayTexts[i],
        fontOpacity,
      ),
  );

  return { displaySets, identificationSets };
};

const _generateLetterStimsForWord = (
  word,
  position,
  heightPx,
  spacingPx,
  name,
  BC,
  reader,
  opacity = 1.0,
) => {
  const letterOffsets = getEvenlySpacedValues(word.length, spacingPx);
  const letterPositions = letterOffsets.map((xOffset) => [
    position[0] + xOffset,
    position[1],
  ]);
  const nameBase = name
    ? `${name}-letterWordStim-${word}`
    : `letterWordStim-${word}`;
  const metricsCharacterSet = readFontMetricsCharacterSet(reader, BC);
  // Transparency is a linear-light mix with the screen color, drawn opaque
  // (see fontTransparency.ts).
  const drawnFont = getDrawnFont(
    font.colorRGBA,
    reader.read("screenColorRGBA", BC),
    opacity,
  );
  const letters = letterPositions.map((p, i) => {
    const s = new TextStim({
      name: nameBase + `-${word[i]}`,
      win: psychoJS.window,
      text: word[i],
      font: font.name,
      pos: p,
      units: "pix",
      height: heightPx,
      wrapWidth: undefined,
      ori: 0.0,
      color: colorRGBASnippetToRGBA(drawnFont.colorRGBA),
      opacity: drawnFont.opacity,
      depth: 999999,
      padding: reader.read("fontPadding", BC),
      characterSet: metricsCharacterSet,
      language: font.language,
      direction: font.direction,
      kerning: font.kerning,
      textRendering: font.textRendering,
    });
    s.setPadding(reader.read("fontPadding", BC));
    return s;
  });
  return letters;
};

let rsvpEndRoutineAtT;
let restInstructionsBool = true;
//new work
let start = undefined;
let rsvpDelayBeforeResponseStartT = undefined;
// TODO we need to return TRUE if t < delayBeforeStimOnsetSec
export const _rsvpReading_trialRoutineEachFrame = (
  t,
  frameN,
  instructions,
  language,
) => {
  const responseMode = rsvpReadingResponse.responseType;
  const automaticSpeech =
    isRsvpReadingAutomaticSpeechResponseMode(responseMode);
  const doneShowingStimuliBool =
    typeof rsvpReadingTargetSets.current === "undefined" &&
    rsvpReadingTargetSets.upcoming.length === 0;
  defineTargetForCursorTracking(
    doneShowingStimuliBool ? undefined : rsvpReadingTargetSets.current[0],
  );

  // Mark the onset of the first stimulus (to calculate response times later)
  if (typeof phraseIdentificationResponse.onsetTime === "undefined")
    noteStimulusOnsetForPhraseIdentification(t);

  // Skip this trial's targetSets, bc the participant failed to track when required
  if (rsvpReadingTargetSets.skippedDueToBadTracking) {
    // Set to 1 when tracking is lost
    if (rsvpReadingTargetSets.skippedDueToBadTracking === 1) {
      if (automaticSpeech) void closeActiveRsvpSpeechTrial();
      endSoundBackground();
      if (start !== undefined && rsvpReadingTargetSets.past.length > 0) {
        rsvpReadingTargetSets.past[
          rsvpReadingTargetSets.past.length - 1
        ].measuredDuration = t - start;
        start = undefined;
      }
      return true;
    }
    // Set to 2 when bad tracking feedback is done being shown
    rsvpReadingTargetSets.skippedDueToBadTracking = 0;
    rsvpDelayBeforeResponseStartT = undefined;
    return false;
  }

  const speechController = automaticSpeech
    ? rsvpSpeechRuntime.controller
    : undefined;
  const liveSpeech = automaticSpeech && !simulateActive;
  const microphoneUnavailable = liveSpeech && speechController?.hasInputFailure;
  if (microphoneUnavailable) updateRsvpSpeechTrialUi("unavailable");

  // Done showing stimuli
  if (doneShowingStimuliBool) {
    const listening =
      (rsvpSpeechRuntime.status === "capturing" ||
        rsvpSpeechRuntime.status === "finalizing") &&
      !speechController?.hasRequestedFinish &&
      !microphoneUnavailable;
    // Enforce a blank delay before showing the response screen,
    // to avoid backward masking of the last word.
    if (rsvpDelayBeforeResponseStartT === undefined) {
      rsvpDelayBeforeResponseStartT = t;
      setSoundBackgroundPhase("response");
    }
    const delaySec =
      paramReader.read(
        "rsvpReadingDelayBeforeResponseScreenSec",
        status.block_condition,
      ) ?? 1.0;
    if (t < rsvpDelayBeforeResponseStartT + delaySec) {
      if (
        liveSpeech &&
        !microphoneUnavailable &&
        speechController?.hasRequestedFinish
      )
        updateRsvpSpeechTrialUi("standby");
      return true;
    }

    if (restInstructionsBool) {
      instructions.tSTart = t;
      instructions.frameNStart = frameN;
      if (!isRsvpReadingMatrixResponseMode(responseMode)) {
        instructions.setText(
          speechController
            ? rsvpSpeechFinishInstructions(
                language,
                speechController.configuration.finishPhrase,
                true,
              )
            : "",
        );
        if (speechController && listening)
          centerRsvpSpeechResponseInstructions();
      }
      instructions.setAutoDraw(
        !automaticSpeech || Boolean(speechController && listening),
      );
      restInstructionsBool = false;
      if (!automaticSpeech) {
        addRevealableTargetWordsToAidSpokenScoring();
        if (keypad.handler && keypad.handler.inUse(status.block_condition)) {
          keypad.handler.start();
          if (isRsvpReadingMatrixResponseMode(responseMode)) {
            const firstTargetIndex = isFontLTR(
              readFontDirection(paramReader, status.block_condition),
            )
              ? 0
              : rsvpReadingTargetSets.identificationTargetSets.length - 1;
            const firstTargetSet =
              rsvpReadingTargetSets.identificationTargetSets[firstTargetIndex];
            const responseOptions = shuffle([
              firstTargetSet.word,
              ...firstTargetSet.foilWords,
            ]);
            keypad.handler.update(responseOptions);
          } else {
            keypad.handler.update(["up", "down"]);
          }
        }
      }
    }
    if (
      automaticSpeech &&
      simulateActive &&
      (rsvpSpeechRuntime.status === "capturing" ||
        rsvpSpeechRuntime.status === "finalizing")
    ) {
      const simulationTargets = rsvpReadingTargetSets.identificationTargetSets
        .map((targetSet) => targetSet.word)
        .join(" ");
      /** @type {Window & {__EASY_EYES_RSVP_SPEECH_TRANSCRIPT__?: string} | undefined} */
      const simulationWindow =
        typeof window !== "undefined" ? window : undefined;
      const injectedTranscript =
        typeof simulationWindow?.__EASY_EYES_RSVP_SPEECH_TRANSCRIPT__ ===
        "string"
          ? simulationWindow.__EASY_EYES_RSVP_SPEECH_TRANSCRIPT__
          : simulationTargets;
      injectRsvpSpeechTranscriptForSimulation(
        injectedTranscript,
        () => t * 1000,
      );
    }
    const automaticSpeechRegistration = automaticSpeech
      ? registerRsvpSpeechResult({
          targetWords: rsvpReadingTargetSets.identificationTargetSets.map(
            (targetSet) => targetSet.word,
          ),
          languageCode:
            paramReader.read("fontLanguage", status.block_condition) || "en",
          ignoreWordOrder: paramReader.read(
            RSVP_SPEECH_PARAMETER_NAMES.ignoreOrder,
            status.block_condition,
          ),
          finishPhrase:
            rsvpSpeechRuntime.controller?.configuration.finishPhrase,
        })
      : undefined;
    const responseComplete = automaticSpeech
      ? automaticSpeechRegistration?.status === "registered" ||
        automaticSpeechRegistration?.status === "invalid"
      : phraseIdentificationResponse.current.length >=
        rsvpReadingTargetSets.numberOfIdentifications;

    if (liveSpeech) {
      if (listening && !responseComplete) {
        updateRsvpSpeechTrialUi("responding", speechController?.inputRms);
      } else {
        if (instructions._autoDraw) instructions.setAutoDraw(false);
        if (!microphoneUnavailable) {
          updateRsvpSpeechTrialUi(
            speechController?.hasRequestedFinish && !responseComplete
              ? "finishing"
              : "standby",
          );
        }
      }
    }

    // Continue when enough responses have been registered, or when automatic
    // speech has reached a terminal technical state.
    if (responseComplete) {
      // Ensure a small delay after the last response, so the participant sees feedback for every response
      rsvpEndRoutineAtT ??= t + 0.5;
      if (t >= rsvpEndRoutineAtT) {
        if (isRsvpReadingExperimenterResponseMode(responseMode))
          removeScientistKeypressFeedback();
        if (
          !automaticSpeech ||
          automaticSpeechRegistration?.status === "registered"
        ) {
          updateTrialCounterNumbersForRSVPReading();
        }
        rsvpEndRoutineAtT = undefined;
        restInstructionsBool = true;
        rsvpDelayBeforeResponseStartT = undefined;
        return false;
      }
    }
    showCursor();
    // Show the response screen if response modality is clicking
    if (
      isRsvpReadingMatrixResponseMode(responseMode) &&
      !rsvpReadingResponse.displayStatus
    ) {
      showPhraseIdentification(rsvpReadingResponse.screen);
      rsvpReadingResponse.displayStatus = true;
    } else if (
      isRsvpReadingExperimenterResponseMode(responseMode) &&
      !rsvpReadingResponse.displayStatus
    ) {
      // Else create some subtle feedback that the scientist can use
      addScientistKeypressFeedback(
        rsvpReadingTargetSets.numberOfIdentifications,
      );
      rsvpReadingResponse.displayStatus = true;
    }
    return true;
  }

  // Draw current target set, given it's time and they're not yet drawn
  if (
    typeof rsvpReadingTargetSets.current !== "undefined" &&
    rsvpReadingTargetSets.current.stims.every(
      (s) => s.status === PsychoJS.Status.NOT_STARTED,
    )
  ) {
    const isFirstTargetSet = rsvpReadingTargetSets.past.length === 0;
    if (isFirstTargetSet && automaticSpeech) {
      const started = startRsvpSpeechCapture();
      if (
        !started &&
        isGoogleRelayProvider(
          rsvpSpeechRuntime.controller?.configuration.provider,
        )
      )
        return false;
    }
    // Mark start-time for this target set
    rsvpReadingTargetSets.current.startTime = t;
    rsvpReadingTargetSets.current.stims.forEach((s) => {
      // keep track of start time/frame for later
      s.tStart = t; // (not accounting for frame time here)
      s.frameNStart = frameN; // exact frame index
      s.setAutoDraw(true);
    });
    setSoundBackgroundPhase("stimulus");
    if (automaticSpeech) {
      const trace = getActiveRsvpSpeechDiagnosticTrial();
      if (trace) {
        const text = rsvpReadingTargetSets.current.displayText;
        psychoJS.window.callOnFlip(() => trace.word("on", text));
      }
      if (isFirstTargetSet && liveSpeech) {
        psychoJS.window.callOnFlip(() => {
          if (rsvpSpeechRuntime.controller?.hasInputFailure)
            updateRsvpSpeechTrialUi("unavailable");
          else if (rsvpSpeechRuntime.status === "capturing")
            updateRsvpSpeechTrialUi("recording");
        });
      }
    }
    // TODO this is no the confirmed drawn time, which should to be on the next frame
    // We have not tested if this frame or the next one is the more accurate measurement
    start = t;
    drawTimingBars(showTimingBarsBool.current, "target", true);
  }

  // If current target should be done, undraw it and update which is the current targetSet
  if (
    t >=
      rsvpReadingTargetSets.current.startTime +
        rsvpReadingTargetSets.current.durationSec && // rsvpReadingTargetSets.current.stopTime + phraseIdentificationResponse.onsetT <= t ???
    rsvpReadingTargetSets.current.stims.every(
      (s) => s.status === PsychoJS.Status.STARTED,
    )
  ) {
    rsvpReadingTargetSets.current.stims.forEach((s) => {
      s.setAutoDraw(false);
    });
    if (automaticSpeech) {
      const trace = getActiveRsvpSpeechDiagnosticTrial();
      if (trace) {
        const text = rsvpReadingTargetSets.current.displayText;
        psychoJS.window.callOnFlip(() => trace.word("off", text));
      }
    }
    drawTimingBars(showTimingBarsBool.current, "target", false);
    rsvpReadingTargetSets.past.push(rsvpReadingTargetSets.current);
    rsvpReadingTargetSets.current = rsvpReadingTargetSets.upcoming.shift();
    // TODO this is not the confirmed undrawn time, which should to be on the next frame
    // We have not tested if this frame or the next one is the more accurate measurement
    rsvpReadingTargetSets.past[
      rsvpReadingTargetSets.past.length - 1
    ].measuredDuration = t - start;
    start = undefined;
    rsvpReadingTargetSets.past[
      rsvpReadingTargetSets.past.length - 1
    ].stims.forEach((s) => (s.frameNFinishedConfirmed = frameN));
    if (
      typeof rsvpReadingTargetSets.current === "undefined" &&
      rsvpReadingTargetSets.upcoming.length === 0 &&
      automaticSpeech
    )
      allowRsvpSpeechProviderFinalization();
  }

  return true;
};

// Undraw every RSVP reading stim that might still be on screen.

export const undrawAllRSVPReadingStims = () => {
  const targetSetGroups = [
    rsvpReadingTargetSets.current ? [rsvpReadingTargetSets.current] : [],
    rsvpReadingTargetSets.upcoming || [],
    rsvpReadingTargetSets.past || [],
    rsvpReadingTargetSets.identificationTargetSets || [],
  ];
  targetSetGroups.forEach((group) => {
    group.forEach((targetSet) => {
      targetSet?.stims?.forEach((s) => {
        if (s && typeof s.setAutoDraw === "function") s.setAutoDraw(false);
      });
    });
  });
};

export const getRSVPReadingHeightPx = (reader, BC) => {
  // TODO make follow full specification, sizeIsHeight etc
  const sizeDeg = reader.read("targetSizeDeg", BC);
  const targetLocationDeg = [
    reader.read("targetEccentricityXDeg", BC),
    reader.read("targetEccentricityYDeg", BC),
  ];
  const heightPx = Math.round(
    Math.abs(
      XYPxOfDeg(0, [
        targetLocationDeg[0],
        targetLocationDeg[1] - sizeDeg / 2,
      ])[1] -
        XYPxOfDeg(0, [
          targetLocationDeg[0],
          targetLocationDeg[1] + sizeDeg / 2,
        ])[1],
    ),
  );
  return heightPx;
};

export const registerKeypressForRSVPReading = (keypresses) => {
  if (!keypresses.length) return;
  const feedbackCircles = getFeedbackCircles();
  const unresolvedCircles = getUnscoredFeedbackCircles();
  const currentCircleIndex =
    feedbackCircles.length - unresolvedCircles.length ?? 0;
  const k = keypresses[currentCircleIndex];
  if (!k || !k.name) return;
  const correct = k.name === "up" ? 1 : 0;

  phraseIdentificationResponse.clickTime.push(performance.now());
  phraseIdentificationResponse.current.push(k);
  phraseIdentificationResponse.correct.push(correct);

  updateScientistKeypressFeedback(correct);
  _highlightNextWordInRevealedKey();
};

export const addScientistKeypressFeedback = (numberOfResponsesExpected) => {
  // TODO move feedback based on the other things that might be there, eg trial counter
  const feedbackContainer = document.createElement("div");
  feedbackContainer.className = "scientist-feedback-circle-container";
  for (let i = 0; i < numberOfResponsesExpected; i++) {
    const feedbackCircle = document.createElement("div");
    feedbackCircle.className = "scientist-feedback-circle";
    feedbackContainer.appendChild(feedbackCircle);
  }
  document.body.appendChild(feedbackContainer);
  phraseIdentificationResponse.onsetTime = performance.now();
};

const updateScientistKeypressFeedback = (correctBool) => {
  const unresolvedCircles = getUnscoredFeedbackCircles();
  const nextCircle = unresolvedCircles.shift();
  nextCircle?.classList.add(
    correctBool
      ? "scientist-feedback-circle-correct"
      : "scientist-feedback-circle-incorrect",
  );
};

export const removeScientistKeypressFeedback = () => {
  const feedbackCircles = document.querySelector(
    ".scientist-feedback-circle-container",
  );
  if (feedbackCircles != null)
    feedbackCircles.parentNode.removeChild(feedbackCircles);
};

export const updateTrialCounterNumbersForRSVPReading = () => {
  incrementTrialCompletedThisBlock(status.block_condition);
  // Just for use with end-of-block feedback, QUEST actually interprets each response individually
  if (phraseIdentificationResponse.correct.every((bool) => bool))
    incrementTrialCorrectThisBlock(status.block_condition);
};

export const constrainRSVPReadingSpeed = (proposedLevel) => {
  // Show words for at most 10 seconds
  const maxDurationPerWord = 10;
  // Show words for at least some minimum duration, ie no more than 2000 word/min
  const minDurationPerWord = 60 / 2000;

  const proposedDuration = Math.pow(10, proposedLevel);
  const notTooLongDuration =
    proposedDuration > maxDurationPerWord
      ? (maxDurationPerWord / proposedDuration) * proposedDuration
      : proposedDuration;
  const constrainedDuration =
    notTooLongDuration < minDurationPerWord
      ? (minDurationPerWord / proposedDuration) * notTooLongDuration
      : notTooLongDuration;

  return Math.log10(constrainedDuration);
};

export const addRevealableTargetWordsToAidSpokenScoring = () => {
  const revealableTargetWordsKey = document.createElement("div");
  revealableTargetWordsKey.className = "rsvpReadingTargetWordsKey";
  revealableTargetWordsKey.id = "rsvpReadingTargetWordsKey";
  rsvpReadingTargetSets.identificationTargetSets.forEach((ts, i) => {
    const thisWordCue = document.createElement("div");
    thisWordCue.innerText = ts.word;
    thisWordCue.classList.add("rsvpReadingTargetWord");
    thisWordCue.classList.add(
      i === 0
        ? "rsvpReadingTargetWordCurrent"
        : "rsvpReadingTargetWordNotYetResponded",
    );
    revealableTargetWordsKey.appendChild(thisWordCue);
  });
  revealableTargetWordsKey.classList.add("hidden");
  document.body.appendChild(revealableTargetWordsKey);
  document.addEventListener("keydown", (e) => {
    if (e.shiftKey && rsvpReadingResponse.responseType === "spoken")
      revealableTargetWordsKey.classList.toggle("hidden");
  });
};

export const removeRevealableTargetWordsToAidSpokenScoring = () => {
  const scoringAid = document.querySelector("#rsvpReadingTargetWordsKey");
  if (scoringAid) scoringAid.parentNode.removeChild(scoringAid);
};

const _highlightNextWordInRevealedKey = () => {
  const previousWord = document.querySelector(".rsvpReadingTargetWordCurrent");
  if (previousWord)
    previousWord.classList.replace(
      "rsvpReadingTargetWordCurrent",
      "rsvpReadingTargetWordAlreadyResponded",
    );
  const nextWords = document.querySelectorAll(
    ".rsvpReadingTargetWordNotYetResponded",
  );
  const nextWord = [...nextWords].shift();
  if (nextWord)
    nextWord.classList.replace(
      "rsvpReadingTargetWordNotYetResponded",
      "rsvpReadingTargetWordCurrent",
    );
};

export const addRsvpReadingTrialResponsesToData = () => {
  reportRsvpReadingTargetDurations(rsvpReadingTargetSets);
  resetRsvpReadingTiming();

  const participantResponsesAvailable =
    rsvpReadingResponse.responseType === "silent" ||
    isRsvpReadingAutomaticSpeechResponseMode(rsvpReadingResponse.responseType);
  psychoJS.experiment.addData(
    "rsvpReadingParticipantResponses",
    participantResponsesAvailable
      ? phraseIdentificationResponse.current.toString()
      : "",
  );
  psychoJS.experiment.addData(
    "rsvpReadingTargetWords",
    rsvpReadingTargetSets.past.map((ts) => ts.word).toString(),
  );
  psychoJS.experiment.addData(
    "rsvpReadingDisplayTexts",
    rsvpReadingTargetSets.past.map((ts) => ts.displayText).toString(),
  );
  psychoJS.experiment.addData(
    "rsvpReadingTargetWordsForIdentification",
    rsvpReadingTargetSets.identificationTargetSets
      .map((ts) => ts.word)
      .toString(),
  );
  psychoJS.experiment.addData(
    "rsvpReadingResponseCorrectBool",
    phraseIdentificationResponse.correct
      .map((b) => (b ? "TRUE" : "FALSE"))
      .toString(),
  );
  psychoJS.experiment.addData(
    "rsvpReadingResponseTimesSec",
    getPhraseIdentificationReactionTimes()
      .map((t) => toFixedNumber(t, 2))
      .toString(),
  );
};

const getFeedbackCircles = () => [
  ...document.querySelectorAll(".scientist-feedback-circle"),
];
const getUnscoredFeedbackCircles = () => [
  ...getFeedbackCircles().filter(
    (e) =>
      !(
        [...e.classList].includes("scientist-feedback-circle-correct") ||
        [...e.classList].includes("scientist-feedback-circle-incorrect")
      ),
  ),
];

// TODO improve code by using a class, eg
class RsvpTimingReport {
  constructor() {
    this.startSec = undefined;
    this.finishSec = undefined;
    this.startMs = undefined;
    this.finishMs = undefined;
    this.drawnConfirmedTimestamp = undefined;
    this.undrawnConfirmedTimestamp = undefined;
    this.drawnConfirmedTimestampMs = undefined;
    this.undrawnConfirmedTimestampMs = undefined;
  }
}

// timing = rsvpReadingTiming
const reportRsvpReadingTargetDurations = (rsvpReadingTargetSets) => {
  const timingArray = rsvpReadingTargetSets.past.map((ts) => {
    return toFixedNumber(ts.measuredDuration, 3);
  });
  const timingString = timingArray.join(",");
  psychoJS.experiment.addData("targetMeasuredDurationSec", timingString);
};

const resetRsvpReadingTiming = () => {
  rsvpReadingTiming.current = {};
  rsvpReadingTiming.past = [];
};

export const generateSupplementalRsvpReadingWords = (reader, BC) => {
  const totalWordsPerSequence = reader.read("rsvpReadingNumberOfWords", BC);
  const rsvpReadingWordsPerScreen = reader.read(
    "rsvpReadingWordsPerScreen",
    BC,
  );
  const rsvpReadingWordsTestedPerScreen = reader.read(
    "rsvpReadingWordsTestedPerScreen",
    BC,
  );
  const nAnswers = reader.read("rsvpReadingNumberOfResponseOptions", BC);
  const corpus = reader.read("readingCorpus", BC);
  const freqToWords = readingFrequencyToWordArchive[corpus];
  const responseType = rsvpReadingResponse.responseTypeForCurrentBlock;
  const numTrials = reader.read("conditionTrials", BC);

  if (!freqToWords) {
    console.warn(`No frequency-to-words mapping found for corpus: ${corpus}`);
    return null;
  }

  const pagePerCondition = getThisBlockPagesForAGivenCondition(
    reader,
    BC,
    dummyStim,
    numTrials,
    1,
    totalWordsPerSequence,
    readingUsedText[corpus]?.get(BC)?.length || 0,
  );

  const sequences = pagePerCondition.map((s) =>
    s.split("\n").map((a) => a.replace(/\t/g, "")),
  );

  const trials = sequences[0];
  logger("[RSVP - generateNewRSVPWords] trials", trials);

  const wordsForTrials = trials
    .map((trial) => {
      const individuallyTokenizedWords = tokenizeWordsIndividually(trial);
      const questions = prepareReadingQuestions(
        totalWordsPerSequence,
        nAnswers,
        individuallyTokenizedWords,
        freqToWords,
        responseType,
        "rsvpReading",
        reader.read("rsvpReadingRequireUniqueWordsBool", BC),
        reader.read("readingCorpusFoils", BC),
        reader.read("readingCorpusFoilsExclude", BC),
        reader.read("readingCorpus", BC),
        reader.read("readingCorpusTargetsExclude", BC),
      );

      const responseOptions = questions.map((q) => [
        q.correctAnswer,
        ...q.foils,
      ]);
      const sequence = questions.map((q) => q.correctAnswer).join(" ");

      logger(`Generated RSVP words for trial: ${sequence}`);

      return new rsvpReadingTrialWords(
        sequence,
        responseOptions,
        rsvpReadingWordsPerScreen,
        rsvpReadingWordsTestedPerScreen,
      );
    })
    .shift();

  return wordsForTrials;
};
