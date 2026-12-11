import { random } from "./rng";
import {
  clickedContinue,
  fixationConfig,
  instructionFont,
  modalButtonTriggeredViaKeyboard,
  targetKind,
  status,
  fontCharacterSet,
} from "./global.js";
import { cleanFontName } from "./fonts.js";
import { replacePlaceholders } from "./multiLang.js";
import { _onlyClick } from "./response.js";
import { hideCursor, logger, cursorNearFixation } from "./utils.js";
import { warning } from "./errorHandling";
import { psychoJS } from "./globalPsychoJS.js";
import { readi18nPhrases } from "./readPhrases.js";
import { colorCALReadyForBlock } from "./photometry.js";
import { Screens } from "./multiple-displays/globals.ts";
import { computeFixationPosNow } from "./fixation.ts";
import { readRsvpSpeechPhrase } from "./rsvpSpeech/rsvpSpeechPhrases";
export const returnOrClickProceed = (L, responseType, prev = "") => {
  switch (responseType) {
    case 0:
      return prev + readi18nPhrases("T_continueHitReturn", L);
    case 1:
      return prev + readi18nPhrases("T_continueClickProceed", L);
    case 3:
      return prev + readi18nPhrases("T_continueHitReturn", L);
    case 4:
      return prev + readi18nPhrases("T_continueHitReturn", L);
    case 5:
      return prev + readi18nPhrases("T_continueHitReturnOrClickProceed", L);
    case 6:
      return prev + readi18nPhrases("T_continueHitReturnOrClickProceed", L);
    default:
      return prev + readi18nPhrases("T_continueHitReturnOrClickProceed", L);
  }
};

export const spaceOrCrosshair = (L, responseType, prev = "") => {
  if (targetKind.current === "repeatedLetters") {
    switch (responseType) {
      case 0:
        return prev + readi18nPhrases("T_readyPressSpaceRepeatedLetters", L);
      case 1:
        return (
          prev + readi18nPhrases("T_readyClickCrosshairRepeatedLetters", L)
        );
      case 3:
        return (
          prev + readi18nPhrases("T_readyTrackCrosshairRepeatedLetters", L)
        );
      default:
        return (
          prev +
          readi18nPhrases("T_readyPressSpaceOrClickCrosshairRepeatedLetters", L)
        );
    }
  } else if (targetKind.current === "rsvpReading") {
    switch (responseType) {
      case 0:
        return prev + readi18nPhrases("T_readyPressSpaceRsvpReading", L);
      case 1:
        return prev + readi18nPhrases("T_readyClickCrosshairRsvpReading", L);
      case 3:
        return prev + readi18nPhrases("T_readyTrackCrosshairRsvpReading", L);
      default:
        return (
          prev +
          readi18nPhrases("T_readyPressSpaceOrClickCrosshairRsvpReading", L)
        );
    }
  } else {
    switch (responseType) {
      case 0:
        return prev + readi18nPhrases("T_readyPressSpace", L);
      case 1:
        return prev + readi18nPhrases("T_readyClickCrosshair", L);
      case 3:
        return prev + readi18nPhrases("T_readyTrackCrosshair", L);
      case 4:
        return prev + readi18nPhrases("T_readyPressSpace", L);
      case 5:
        return prev + readi18nPhrases("T_readyClickCrosshair", L);
      default:
        return prev + readi18nPhrases("T_readyPressSpaceOrClickCrosshair", L);
    }
  }
};
const _timingInitialByThresholdParam = (
  L,
  responseType = 1,
  trialsThisBlock = 0,
) => {
  const extraSpace =
    readi18nPhrases("EE_LanguageUsesSpacesBool", L) === "TRUE" ? " " : "";
  let text;
  if (targetKind.current === "rsvpReading") {
    text = replacePlaceholders(
      readi18nPhrases("T_thresholdRsvpReadingBeginBlock", L),
      trialsThisBlock,
    );
    logger("responseType", responseType);
    switch (responseType) {
      case 0:
        text +=
          extraSpace +
          `${readi18nPhrases("T_typeRsvpReading", L)} ${readi18nPhrases(
            "T_escapeToQuit",
            L,
          )} ${readi18nPhrases("T_continueHitReturn", L)}\n\n`;
        break;
      case 1:
        text +=
          extraSpace +
          `${readi18nPhrases("T_clickingWordRsvpReading", L)} ${readi18nPhrases(
            "T_escapeToQuit",
            L,
          )} ${readi18nPhrases("T_continueClickProceed", L)}\n\n`;
        break;
      case 2:
        text +=
          extraSpace +
          `${readi18nPhrases("T_clickingWordRsvpReading", L)} ${readi18nPhrases(
            "T_escapeToQuit",
            L,
          )} ${readi18nPhrases("T_continueHitReturnOrClickProceed", L)}\n\n`;
        break;
    }
  }
  return text;
};

const rsvpReadingAutomaticSpeechResponse = (L) => {
  const instruction = readRsvpSpeechPhrase("T_rsvpSpeechReadingInstruction", L);
  if (instruction) return `${instruction}\n\n`;
  const extraSpace =
    readi18nPhrases("EE_LanguageUsesSpacesBool", L) === "TRUE" ? " " : "";
  return extraSpace + `${readi18nPhrases("T_speakRsvpReading", L)}\n\n`;
};

const rsvpReadingAutomaticSpeechBegin = (
  L,
  responseType = 1,
  trialsThisBlock = 0,
) => {
  const legacyBegin = readi18nPhrases("T_thresholdRsvpReadingBeginBlock", L);
  const hasNewInstruction = readRsvpSpeechPhrase(
    "T_rsvpSpeechReadingInstruction",
    L,
  );
  const firstLine = legacyBegin.split(/\r?\n/, 1)[0];
  const introduction = hasNewInstruction
    ? /\[\[(xxx|n11)\]\]/i.test(firstLine)
      ? `${replacePlaceholders(firstLine, trialsThisBlock)}\n`
      : ""
    : replacePlaceholders(legacyBegin, trialsThisBlock);
  return (
    introduction +
    rsvpReadingAutomaticSpeechResponse(L) +
    `${readi18nPhrases("T_escapeToQuit", L)} ${returnOrClickProceed(
      L,
      responseType,
    )}\n\n`
  );
};

/** Vernier uses its alignment wording; other letter-family tasks use the
 * generic single-target wording. */
const _thresholdParameterFallbackKey = () =>
  targetKind.current === "vernier" ? "targetOffsetDeg" : "targetSizeDeg";

/**
 * Instruction pages precede trial generation. Generic target-kind wording is
 * only a conduit to the generation guard, which warns and skipTrial()s an
 * unsupported parameter; it is never used to present that stimulus.
 */
const instructionByThresholdParameter =
  (map, fallbackKey, label) =>
  (thresholdParameter, ...args) => {
    const byParameter = map();
    const text = byParameter[thresholdParameter]?.(...args);
    if (typeof text === "string" && text.length > 0) return text;
    const key = typeof fallbackKey === "function" ? fallbackKey() : fallbackKey;
    const fallback = byParameter[key]?.(...args);
    if (typeof fallback === "string" && fallback.length > 0) return fallback;
    throw new Error(
      `No ${label} instruction text for thresholdParameter ${String(
        thresholdParameter,
      )} or generic ${key} (targetKind ${String(targetKind.current)}).`,
    );
  };

const applyThresholdParameterText = instructionByThresholdParameter(
  () => instructionsText._initialByThresholdParameterText,
  "targetSizeDeg",
  "block",
);

export const instructionsText = {
  initialByThresholdParameter: applyThresholdParameterText,
  initial: (L) => {
    return readi18nPhrases("T_thresholdSoundCheck", L) + `\n\n`;
  },
  vocoderPhraseBegin: (L) => {
    return readi18nPhrases("T_soundPhraseBlock", L) + "\n\n";
  },
  soundBegin: (L) => {
    return readi18nPhrases("T_thresholdSoundBeginBlock", L) + "\n\n";
  },
  speechInNoiseBegin: (L) => {
    return (
      readi18nPhrases("T_sentenceProcedure", L) +
      "\n\n" +
      readi18nPhrases("T_sentenceGuessingGame", L) +
      "\n\n"
    );
  },
  rsvpReadingAutomaticSpeechBegin,
  rsvpReadingAutomaticSpeechResponse,
  imageBegin: (L, totalTrialsThisBlock = 0, targetTaskValue = "") => {
    if (targetTaskValue === "adjust") {
      return readi18nPhrases("T_adjustImageEccentricity", L);
    }
    return (
      readi18nPhrases("T_imageDemo", L) +
      "\n\n" +
      readi18nPhrases("T_imageTask", L).replace(
        "[[N11]]",
        totalTrialsThisBlock,
      ) +
      "\n\n"
    );
  },
  vernierBegin: (L, responseType = 2, trialsThisBlock = 0) => {
    const extraSpace =
      readi18nPhrases("EE_LanguageUsesSpacesBool", L) === "TRUE" ? " " : "";
    let text = replacePlaceholders(
      readi18nPhrases("T_thresholdVenierBeginBlock", L),
      trialsThisBlock,
    );
    switch (responseType) {
      case 0:
        text += extraSpace + `${readi18nPhrases("T_type", L)}\n\n`;
        break;
      case 1:
        text += extraSpace + `${readi18nPhrases("T_clickingLetter", L)}\n\n`;
        break;
      default:
        text += extraSpace + `${readi18nPhrases("T_typeOrClickLetter", L)}\n\n`;
        break;
    }
    return text;
  },
  /** Block-start wording by thresholdParameter — private: reach it
   *  through initialByThresholdParameter, which rejects unsupported tasks. */
  _initialByThresholdParameterText: {
    spacingDeg: (L, responseType = 2, trialsThisBlock = 0) => {
      const extraSpace =
        readi18nPhrases("EE_LanguageUsesSpacesBool", L) === "TRUE" ? " " : "";
      let text;
      if (targetKind.current === "repeatedLetters") {
        text = replacePlaceholders(
          readi18nPhrases("T_thresholdRepeatedLettersBeginBlock1", L),
          trialsThisBlock,
        );
        switch (responseType) {
          case 0:
            text +=
              extraSpace + `${readi18nPhrases("T_typeRepeatedLetters", L)}\n\n`;
            break;
          case 1:
            text +=
              extraSpace +
              `${readi18nPhrases("T_clickingLetterRepeatedLetters", L)}\n\n`;
            break;
          default:
            text +=
              extraSpace +
              `${readi18nPhrases("T_typeOrClickRepeatedLetters", L)}\n\n`;
            break;
        }
      } else {
        text = replacePlaceholders(
          readi18nPhrases("T_thresholdMiddleLetterBeginBlock", L),
          trialsThisBlock,
        );
        switch (responseType) {
          case 0:
            text += extraSpace + `${readi18nPhrases("T_type", L)}\n\n`;
            break;
          case 1:
            text +=
              extraSpace + `${readi18nPhrases("T_clickingLetter", L)}\n\n`;
            break;
          default:
            text +=
              extraSpace + `${readi18nPhrases("T_typeOrClickLetter", L)}\n\n`;
            break;
        }
      }
      return text;
    },
    targetSizeDeg: (L, responseType = 2, trialsThisBlock = 0) => {
      const extraSpace =
        readi18nPhrases("EE_LanguageUsesSpacesBool", L) === "TRUE" ? " " : "";
      let text;
      if (targetKind.current === "repeatedLetters") {
        text = replacePlaceholders(
          readi18nPhrases("T_thresholdRepeatedLettersBeginBlock1", L),
          trialsThisBlock,
        );
        switch (responseType) {
          case 0:
            text +=
              extraSpace + `${readi18nPhrases("T_typeRepeatedLetters", L)}\n\n`;
            break;
          case 1:
            text +=
              extraSpace +
              `${readi18nPhrases("T_clickingLetterRepeatedLetters", L)}\n\n`;
            break;
          default:
            text +=
              extraSpace +
              `${readi18nPhrases("T_typeOrClickRepeatedLetters", L)}\n\n`;
            break;
        }
      } else {
        text = replacePlaceholders(
          readi18nPhrases("T_thresholdLetterBeginBlock", L),
          trialsThisBlock,
        );
        switch (responseType) {
          case 0:
            text += extraSpace + `${readi18nPhrases("T_type", L)}\n\n`;
            break;
          case 1:
            text +=
              extraSpace + `${readi18nPhrases("T_clickingLetter", L)}\n\n`;
            break;
          case 3:
            text += extraSpace + `${readi18nPhrases("T_type", L)}\n\n`;
            break;
          case 4:
            text += extraSpace + `${readi18nPhrases("T_type", L)}\n\n`;
            break;
          case 5:
            text +=
              extraSpace + `${readi18nPhrases("T_clickingLetter", L)}\n\n`;
            break;
          default:
            text +=
              extraSpace + `${readi18nPhrases("T_typeOrClickLetter", L)}\n\n`;
            break;
        }
      }
      return text;
    },
    timing: _timingInitialByThresholdParam,
    targetDurationSec: _timingInitialByThresholdParam,
  },
  initialEnd: (L, responseType = 2) => {
    let t = readi18nPhrases("T_guessingGame", L) + " ";
    if (_onlyClick(responseType))
      t += "\n\n" + readi18nPhrases("T_whyClick", L) + "\n\n";
    const T_escapeToQuit = readi18nPhrases("T_escapeToQuit", L);
    if (T_escapeToQuit) {
      t += T_escapeToQuit + " ";
    }
    return returnOrClickProceed(L, responseType, t);
  },
  vernierInitialEnd: (L, responseType = 2) => {
    let t = readi18nPhrases("T_guessingGameVernier", L) + " ";
    if (_onlyClick(responseType))
      t += "\n\n" + readi18nPhrases("T_whyClick", L) + "\n\n";
    const T_escapeToQuit = readi18nPhrases("T_escapeToQuit", L);
    if (T_escapeToQuit) {
      t += T_escapeToQuit + " ";
    }
    return returnOrClickProceed(L, responseType, t);
  },
  edu: instructionByThresholdParameter(
    () => instructionsText._eduText,
    _thresholdParameterFallbackKey,
    "demonstration",
  ),
  _eduText: {
    spacingDeg: (L) => {
      return readi18nPhrases("T_middleLetterDemoWithStimulus", L);
    },
    targetSizeDeg: (L) => {
      return readi18nPhrases("T_letterDemo", L);
    },
    targetOffsetDeg: (L) => {
      return readi18nPhrases("T_VernierDemo", L);
    },
  },
  trial: {
    fixate: {
      vocoderPhrase: (L) => {
        return readi18nPhrases("T_soundPhraseTrial", L);
      },
      sound: (L) => {
        return readi18nPhrases("T_thresholdSoundNewTrial", L);
      },
      spacingDeg: (L, responseType = 2) => {
        return spaceOrCrosshair(L, responseType, "");
      },
      image: (L, responseType = 2, targetTaskValue = "") => {
        if (targetTaskValue === "adjust") {
          return readi18nPhrases("T_adjustImageEccentricity", L);
        }
        return spaceOrCrosshair(L, responseType, "");
      },
    },
    respond: instructionByThresholdParameter(
      () => instructionsText.trial._respondText,
      _thresholdParameterFallbackKey,
      "response",
    ),
    _respondText: {
      rsvpReading: (L, responseType) => {
        if (responseType === 0) {
          return readi18nPhrases("T_identifyPressItRsvpReading", L);
        } else {
          return readi18nPhrases("T_identifyClickItRsvpReading", L);
        }
      },
      vocoderPhrase: (L) => {
        return readi18nPhrases("T_soundPhraseResponse", L);
      },
      sound: (L) => {
        let up = "🔼";
        let down = "🔽";
        if (fontCharacterSet.current && fontCharacterSet.current.length > 0) {
          if (fontCharacterSet.current[0] !== "\ud83d") {
            up = fontCharacterSet.current[0];
            down = fontCharacterSet.current[1];
          } else {
            up = fontCharacterSet.current[0] + fontCharacterSet.current[1];
            down = fontCharacterSet.current[2] + fontCharacterSet.current[3];
          }
        }
        return readi18nPhrases("T_thresholdSoundResponse", L)
          .replace("🔼", up)
          .replace("🔽", down);
      },
      speechInNoise: (L) => {
        return readi18nPhrases("T_sentenceIdentifyClick", L);
      },
      spacingDeg: (L, responseType = 2) => {
        if (targetKind.current === "repeatedLetters") {
          switch (responseType) {
            case 0:
              return readi18nPhrases("T_identifyPressItRepeatedLetters", L);
            case 1:
              return readi18nPhrases("T_identifyRepeatedLettersClickIt", L);
            case 4:
              return readi18nPhrases("T_identifyPressItRepeatedLetters", L);
            default:
              return readi18nPhrases(
                "T_identifyPressItOrClickItRepeatedLetters",
                L,
              );
          }
        } else {
          switch (responseType) {
            case 0:
              return readi18nPhrases("T_identifyMiddleLetterPressIt", L);
            case 1:
              return readi18nPhrases("T_identifyMiddleLetterClickIt", L);
            case 4:
              return readi18nPhrases("T_identifyMiddleLetterPressIt", L);
            default:
              return readi18nPhrases(
                "T_identifyMiddleLetterPressItOrClickIt",
                L,
              );
          }
        }
      },
      targetSizeDeg: (L, responseType = 2) => {
        if (targetKind.current === "repeatedLetters") {
          switch (responseType) {
            case 0:
              return readi18nPhrases("T_identifyPressItRepeatedLetters", L);
            case 1:
              return readi18nPhrases("T_identifyRepeatedLettersClickIt", L);
            case 4:
              return readi18nPhrases("T_identifyPressItRepeatedLetters", L);
            default:
              return readi18nPhrases(
                "T_identifyPressItOrClickItRepeatedLetters",
                L,
              );
          }
        } else {
          switch (responseType) {
            case 0:
              return readi18nPhrases("T_identifyLetterPressIt", L);
            case 1:
              return readi18nPhrases("T_identifyLetterClickIt", L);
            case 4:
              return readi18nPhrases("T_identifyLetterPressIt", L);
            default:
              return readi18nPhrases("T_identifyLetterPressItOrClickIt", L);
          }
        }
      },
      targetOffsetDeg: (L, responseType = 2) => {
        if (targetKind.current === "vernier") {
          switch (responseType) {
            case 0:
              return readi18nPhrases("T_identifyVernierPressIt", L);
            case 1:
              return readi18nPhrases("T_identifyVernierClickIt", L);
            case 4:
              return readi18nPhrases("T_identifyVernierPressIt", L);
            default:
              return readi18nPhrases("T_identifyVernierPressItOrClickIt", L);
          }
        }
      },
    },
  },
  trialBreak: (L, responseType = 2) => {
    return returnOrClickProceed(L, responseType, "");
  },
  /* -------------------------------------------------------------------------- */
  // READING
  readingEdu: (L, pages) => {
    return readi18nPhrases("T_readingTask", L).replace("[[N11]]", pages);
  },
};

/* -------------------------------------------------------------------------- */

export const addBeepButton = (L, synth) => {
  const b = document.createElement("button");
  b.innerText = readi18nPhrases("T_beep", L);
  b.onclick = (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    e.stopPropagation();
    synth.play();
    b.blur();
  };
  b.className = "threshold-button threshold-beep-button";
  b.id = "threshold-beep-button";

  document.body.appendChild(b);

  return b;
};

export const removeBeepButton = () => {
  const beepButton = document.getElementById("threshold-beep-button");
  if (beepButton) beepButton.remove();
};

/* -------------------------------------------------------------------------- */

export const addProceedButton = (L, paramReader) => {
  const b = document.createElement("button");
  b.innerText = readi18nPhrases("T_proceed", L);
  b.onclick = async (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    e.stopPropagation();
    if (
      paramReader
        .read("measureLuminance", status.block)
        .some((mode) => mode === "measure")
    ) {
      // Until the ColorCAL is connected (Connect panel) and this click has
      // returned the page to full screen, the instructions and this button
      // stay — see colorCALReadyForBlock.
      if (!(await colorCALReadyForBlock())) return;
    }
    b.remove();
    clickedContinue.current = true;
  };
  b.className = "threshold-button threshold-proceed-button";
  b.id = "threshold-proceed-button";

  document.body.appendChild(b);

  return b;
};

export const removeProceedButton = () => {
  const proceedButton = document.getElementById("threshold-proceed-button");
  if (proceedButton) proceedButton.remove();
};

/* ----------------------------- CLICK FIXATION ----------------------------- */
// On LETTER trial instructions
const _takeFixationClick = (e) => {
  if (String(e.target.tagName).toLowerCase() !== "canvas") return;

  if (modalButtonTriggeredViaKeyboard.current) {
    // modal button click event triggered by jquery
    modalButtonTriggeredViaKeyboard.current = false;
    return;
  }
  let cX, cY;
  if (e.clientX) {
    cX = e.clientX;
    cY = e.clientY;
  } else if (e.changedTouches) {
    const t = e.changedTouches[0];
    if (t.clientX) {
      cX = t.clientX;
      cY = t.clientY;
    } else {
      clickedContinue.current = false;
      return;
    }
  } else if (e.x) {
    cX = e.x;
    cY = e.y;
  } else {
    clickedContinue.current = false;
    return;
  }
  cX -= Math.round(psychoJS._window._size[0] / 2);
  cY = -cY + Math.round(psychoJS._window._size[1] / 2);
  if (cursorNearFixation(cX, cY)) {
    // Clicked on fixation
    movePastFixation();
  } else {
    // wrongSynth.play();
    clickedContinue.current = false;
  }
};

export const addHandlerForClickingFixation = (reader) => {
  // If fixation is to be clicked (ie not tracked) then add a handler
  if (
    !reader.read("responseMustTrackContinuouslyBool", status.block_condition) &&
    reader.read("responseClickedBool", status.block_condition)
  ) {
    document.addEventListener("click", _takeFixationClick);
    document.addEventListener("touchend", _takeFixationClick);
  }
};
export const removeHandlerForClickingFixation = () => {
  document.removeEventListener("click", _takeFixationClick);
  document.removeEventListener("touchend", _takeFixationClick);
};

export const checkIfCursorIsTrackingFixation = (t, reader) => {
  const fc = Screens[0].fixationConfig;
  // Fixation-position sanity: a NaN (poisoned deg->px conversion, e.g. a
  // bad viewing-distance sample) or an off-screen position means the
  // marker cannot be seen or hit — the gate would never pass. Flag once
  // per trial so the data can distinguish "invisible marker" from the
  // freeze-thrash.
  if (!fc.fixationPositionWasInvalid) {
    const [fX, fY] = fc.pos ?? [NaN, NaN];
    const [w, h] = psychoJS.window?.size ?? [0, 0];
    // Bounds check only when the size is known — an unknown size must
    // not flag every position as off-screen.
    const sizeKnown = w > 0 && h > 0;
    const invalid =
      !Number.isFinite(fX) ||
      !Number.isFinite(fY) ||
      (sizeKnown && (Math.abs(fX) > w / 2 || Math.abs(fY) > h / 2));
    if (invalid) {
      fc.fixationPositionWasInvalid = true;
      psychoJS.experiment.addData("fixationEverInvalidBool", true);
      warning(
        `Fixation position invalid: (${fX}, ${fY}) px on a ${w}x${h} window — the marker is not visible/tracking is impossible.`,
      );
    }
  }
  // Main-thread blocking while the gate is armed: inter-call gaps ≥0.3 s
  // are freezes (frames do not advance during a block). Tied to the gate
  // so a future stall is attributable from the data alone.
  if (fc.trackingTimeAfterDelay !== undefined) {
    // While armed: log the running gate duration every frame, so even a
    // gate that never re-arms (a stall) leaves its elapsed time in the
    // trial row.
    psychoJS.experiment.addData(
      "trackingDurationSec",
      t - (fc.trackingStartedAtT ?? t),
    );
    if (fc.trackingLastFrameT !== undefined) {
      const gapSec = t - fc.trackingLastFrameT;
      if (gapSec >= 0.3) {
        fc.trackingBlockedSec = (fc.trackingBlockedSec ?? 0) + gapSec;
        psychoJS.experiment.addData(
          "trackingBlockedSec",
          fc.trackingBlockedSec,
        );
      }
    }
  }
  fc.trackingLastFrameT = t;
  // When cursor is near fixation...
  if (cursorNearFixation()) {
    // ...set a time at which to move on (if still near fixation), if one isn't set already
    if (
      typeof Screens[0].fixationConfig.trackingTimeAfterDelay === "undefined"
    ) {
      const maxDelaySec = reader.read(
        "responseMustTrackMaxSec",
        status.block_condition,
      );
      const minDelaySec = reader.read(
        "responseMustTrackMinSec",
        status.block_condition,
      );
      const delaySec =
        random("instructions") * (maxDelaySec - minDelaySec) + minDelaySec;
      psychoJS.experiment.addData("mustTrackSec", delaySec);
      // mustTrackSec is overwritten per arm (addData semantics), so count
      // attempts separately: the final row value = total attempts. The
      // Acuity24FontsAddSloan9 stalls iterated dozens of times per gate,
      // invisibly.
      const startCount = (fc.trackingStartCount ?? 0) + 1;
      fc.trackingStartCount = startCount;
      psychoJS.experiment.addData("numberOfTimesTrackingStarted", startCount);
      if (fc.trackingStartedAtT === undefined) fc.trackingStartedAtT = t;
      Screens[0].fixationConfig.trackingTimeAfterDelay = t + delaySec;
      // DEBUG fixationPosAfterDelay is only being set if tracking with cursor, but is used in any case that fixation is moving?
      Screens[0].fixationConfig.fixationPosAfterDelay = computeFixationPosNow(
        performance.now() / 1000 + delaySec,
      );
      // ... else end the routine if it is that time.
    } else if (t >= Screens[0].fixationConfig.trackingTimeAfterDelay) {
      Screens[0].fixationConfig.trackingTimeAfterDelay = undefined;
      Screens[0].fixationConfig.fixationPosAfterDelay = undefined;
      movePastFixation();
    }
    // And reset that time if the cursor moves away from fixation.
  } else {
    // A STOP: the cursor left before the required duration was met (an
    // early break — distinct from idle absence, which must not look like
    // thrash; satisfying the duration is a completion, not a stop).
    const wasArmed = fc.trackingTimeAfterDelay !== undefined;
    if (
      t >= fc.trackingTimeAfterDelay ||
      reader.read("responseMustTrackContinuouslyBool", status.block_condition)
    ) {
      if (wasArmed) {
        fc.trackingStopCount = (fc.trackingStopCount ?? 0) + 1;
        psychoJS.experiment.addData(
          "numberOfTimesTrackingStopped",
          fc.trackingStopCount,
        );
      }
      fc.trackingTimeAfterDelay = undefined;
      fc.fixationPosAfterDelay = undefined;
    }
  }
};

/** Reset the per-trial tracking-gate statistics (instruction begin). */
export const resetTrackingStats = () => {
  const fc = Screens[0].fixationConfig;
  fc.trackingStartCount = 0;
  fc.trackingStopCount = 0;
  fc.trackingBlockedSec = 0;
  fc.trackingStartedAtT = undefined;
  fc.trackingLastFrameT = undefined;
  fc.fixationPositionWasInvalid = false;
};

export const movePastFixation = () => {
  hideCursor();
  clickedContinue.current = true;
  clickedContinue.timestamps.push(performance.now());
};

/* -------------------------------------------------------------------------- */

// Dynamically adjust instruction SIZE

/**
 *
 * @param {"block"|"stimulus"|"response"} when
 * @param {*} instructionStim
 * @param {*} reader
 * @param {*} blockOrCondition
 */
export const getCustomInstructionText = (when, reader, blockOrCondition) => {
  let instructionText;
  switch (when) {
    case "block":
      if (reader.read("instructionForBlock", blockOrCondition).some(Boolean)) {
        instructionText = reader
          .read("instructionForBlock", blockOrCondition)
          .join("\n");
      } else {
        instructionText = "";
      }
      break;
    case "stimulus":
      instructionText = reader.read("instructionForStimulus", blockOrCondition);
      break;
    case "response":
      instructionText = reader.read("instructionForResponse", blockOrCondition);
      break;
  }
  return instructionText;
};

export const getStimulusCustomInstructionPos = (reader, BC) => {
  const requestedPosition = reader.read("instructionForStimulusLocation", BC);
  switch (requestedPosition) {
    case "top":
    case "upperLeft":
    case "upperRight":
      return requestedPosition;
  }
  return undefined;
};

export const updateInstructionFont = (
  reader,
  blockOrCondition,
  instructionStims,
) => {
  let font = reader.read("instructionFont", blockOrCondition);
  let source = reader.read("instructionFontSource", blockOrCondition);
  if (font instanceof Array) font = font[0];
  if (source instanceof Array) source = source[0];
  instructionFont.current = font;
  if (source === "file")
    instructionFont.current = cleanFontName(instructionFont.current);
  instructionStims.forEach((s) => s.setFont(instructionFont.current));
};

export const getInstructionTextMarginPx = (bigMargin = true) => {
  const smallMarginPx =
    typeof Screens[0].pxPerCm !== "undefined"
      ? Math.round(Screens[0].pxPerCm / 10)
      : 5;
  const largeMarginPx = smallMarginPx * 20;
  return bigMargin ? largeMarginPx : smallMarginPx;
};
