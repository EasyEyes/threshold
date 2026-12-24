import { skipTrialOrBlock, status, thisExperimentInfo, rc } from "./global";
import { loggerText } from "./utils";
import { paramReader } from "../parameters/paramReader.ts";
import { readi18nPhrases } from "./readPhrases";
import { interactionInputIsBlocked } from "./interaction/inputGate";
import { onStudyTermination } from "./interaction/termination";

/**
 * Isolate trial skipping behavior, so that it can be used in the modal enviroment
 * as well as on the trialInstruction routine for the responseSkipTrialButtonBool
 * button.
 */
export const skipTrial = () => {
  loggerText("--- SKIP TRIAL ---");
  skipTrialOrBlock.skipTrial = true;
  skipTrialOrBlock.trialId = status.trial;
  skipTrialOrBlock.blockId = status.block;
  loggerText("--- SKIP TRIAL ENDS ---");
};

var timeWhenTimeout;
/**
 * After the time specified by responseTimeoutSec, skip the current trial
 * @param {number} frameN Integer, frames since the start of the trial
 * @param {number} t Time (sec) since the start of the trial
 */
export const handleResponseTimeoutSec = (frameN, t) => {
  // Set timeWhenTimeout on first frame
  if (frameN === 0 || typeof timeWhenTimeout === "undefined") {
    const responseTimeoutSec = paramReader.read(
      "responseTimeoutSec",
      status.block_condition,
    );
    timeWhenTimeout = t + responseTimeoutSec;
  }
  if (timeWhenTimeout && t > timeWhenTimeout) {
    skipTrial();
    timeWhenTimeout = undefined;
  }
};

let disposeSkipButton;

export const addSkipTrialButton = () => {
  removeSkipTrialButton();
  const responseSkipTrialButtonBool = paramReader.read(
    "responseSkipTrialButtonBool",
    status.block_condition,
  );
  if (responseSkipTrialButtonBool && !status.terminated) {
    const button = document.createElement("button");
    button.id = "skipTrialButton";
    button.className =
      "btn btn-outline-secondary threshold-button threshold-beep-button";
    const label = readi18nPhrases("T_skipTrial", rc.language.value);
    button.innerText = label;
    const onClick = () => {
      if (!interactionInputIsBlocked()) skipTrial();
    };
    button.addEventListener("click", onClick);
    document.body.appendChild(button);
    disposeSkipButton = () => {
      disposeSkipButton = undefined;
      unregister();
      button.removeEventListener("click", onClick);
      button.remove();
    };
    const unregister = onStudyTermination(disposeSkipButton);
  }
};
export const removeSkipTrialButton = () => {
  disposeSkipButton?.();
};

export const createSkipBlockKeyHandler = () => {
  return (event) => {
    const modifierPressed = event.metaKey || event.ctrlKey;
    if (event.code === "ArrowRight" && event.shiftKey && modifierPressed) {
      let skipMode;
      if (status.block_condition) {
        skipMode = paramReader.read(
          "responseSkipBlockForWhom",
          status.block_condition,
        );
      } else if (status.block) {
        skipMode = paramReader.read(
          "responseSkipBlockForWhom",
          status.block,
        )[0];
      } else {
        skipMode = "noone";
      }
      if (skipMode === "noone" || thisExperimentInfo.ProlificSessionID) {
        return;
      }
      skipBlock();
    }
  };
};

// Refactor the existing function to use the extracted logic
export function handleResponseSkipBlockForWhom() {
  const handleSkipBlock = createSkipBlockKeyHandler();

  document.addEventListener("skip-block", skipBlock); // For handling skip-block signal from the keypad
  document.addEventListener("keydown", handleSkipBlock);
  return () => document.removeEventListener("keydown", handleSkipBlock);
}

const skipBlock = () => {
  skipTrialOrBlock.skipBlock = true;
  skipTrialOrBlock.blockId = status.block;
};
