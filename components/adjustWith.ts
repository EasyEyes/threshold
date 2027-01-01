/**
 * adjustWith — the controls that the participant adjusts with: a slider,
 * the arrow keys ◀ ▶, or both.
 *
 * It applies to the trials in which the participant adjusts a color (see
 * adjustmentKinds.ts). A condition's adjustWith cell lists its controls:
 *
 *   slider              the slider alone: the arrow keys do nothing
 *   arrowKeys           the arrow keys alone: no slider is shown
 *   slider, arrowKeys   both (the default)
 *
 * WHY NOT ALWAYS BOTH. A slider shows its setting, so the participant can
 * remember where one setting was and return to it in the next trial.
 * Without the slider, the only cue to the setting is the patch.
 *
 * THE ENDS OF THE RANGE. On a slider, the thumb shows that the setting has
 * reached an end of its range. Without a slider, a message near where the
 * slider would be says which arrow keys adjust: "Adjust by pressing ◀ or
 * ▶." At an end of the range it names only the key that still moves the
 * setting: "Adjust by pressing ▶." (arrowKeysThatMove; the message is made
 * in adjustmentStimulus.js).
 */
import { inGlossary } from "./fontTransparency";

const ADJUST_WITH_PARAM = "adjustWith";

type Reader = {
  read: (name: string, blockOrCondition: string | number) => unknown;
};

/** The controls that a condition gives the participant. */
export type AdjustWith = { slider: boolean; arrowKeys: boolean };

/**
 * The controls that an adjustWith cell lists. A cell that lists neither
 * gets both, the default, so that the participant always has a control.
 */
export const parseAdjustWith = (value: unknown): AdjustWith => {
  const listed = String(value ?? "")
    .split(",")
    .map((control) => control.trim());
  const slider = listed.includes("slider");
  const arrowKeys = listed.includes("arrowKeys");
  return slider || arrowKeys
    ? { slider, arrowKeys }
    : { slider: true, arrowKeys: true };
};

/**
 * The controls of a condition. Both if the glossary lacks the parameter:
 * an experiment runs against the glossary it was compiled with.
 */
export const readAdjustWith = (
  reader: Reader,
  blockCondition: string,
): AdjustWith =>
  parseAdjustWith(
    inGlossary(ADJUST_WITH_PARAM)
      ? reader.read(ADJUST_WITH_PARAM, blockCondition)
      : "",
  );

/** Which of the two arrow keys move a setting. */
export type ArrowKeys = { left: boolean; right: boolean };

/**
 * The arrow keys that still move a setting at `position` (0…1) of its
 * range. ◀ lowers the setting and ▶ raises it, so at the low end only ▶
 * moves it, and at the high end only ◀. `lowest` is the lowest position
 * that the keys reach, if they do not reach 0.
 */
export const arrowKeysThatMove = (position: number, lowest = 0): ArrowKeys => ({
  left: position > lowest,
  right: position < 1,
});
