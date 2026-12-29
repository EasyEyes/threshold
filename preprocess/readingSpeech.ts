import { getPhrases } from "../parameters/phrasesRegistry";
import { makeAlert, type Alert } from "./alerts";
import { alertParameter, alertValue, alertValues } from "./alertHtml";
import type { ExperimentTable } from "./experimentTable";

export function readingSpeechConditions(table: ExperimentTable): number[] {
  if (!table.params.includes("readingSpeechBool")) return [];
  const active: number[] = [];
  for (let ci = 0; ci < table.conditionCount; ci++) {
    if (
      table.effectiveValue("readingSpeechBool", ci).toLowerCase() === "true" &&
      table.effectiveValue("conditionEnabledBool", ci).toLowerCase() !== "false"
    )
      active.push(ci);
  }
  return active;
}

// readMicrophonePreflightCopy reads these eagerly, even on a successful
// check. InputLevel is optional and has a fallback in the UI.
const microphonePhrases = [
  "T_proceed",
  "T_rsvpSpeechPreflightIntroduction",
  "T_rsvpSpeechPreflightStart",
  "T_rsvpSpeechPreflightRequestingPermission",
  "T_rsvpSpeechPreflightMeasuringAmbient",
  "T_rsvpSpeechPreflightWaitingForVoice",
  "T_rsvpSpeechPreflightSuccess",
  "T_rsvpSpeechPreflightRetry",
  "T_rsvpSpeechPreflightPermissionDenied",
  "T_rsvpSpeechPreflightPermissionTimeout",
  "T_rsvpSpeechPreflightMicrophoneNotFound",
  "T_rsvpSpeechPreflightMicrophoneUnavailable",
  "T_rsvpSpeechPreflightAmbiguousInput",
  "T_rsvpSpeechPreflightVoiceNotDetected",
  "T_rsvpSpeechPreflightClippedInput",
  "T_rsvpSpeechPreflightUnexpectedError",
];

export function checkReadingSpeechPhrases(
  table: ExperimentTable,
  language: string,
): Alert[] {
  const conditions = readingSpeechConditions(table);
  if (!conditions.length) return [];
  const phrases = getPhrases();
  const required = new Set([
    ...microphonePhrases,
    "T_readingSpeechMicrophoneUnavailable",
  ]);
  // getCustomInstructionText joins the instructions of the entire block.
  const blocks = table.blocks();
  const custom = new Set(
    blocks.filter(
      (_, ci) =>
        table.effectiveValue("conditionEnabledBool", ci).toLowerCase() !==
          "false" && table.effectiveValue("instructionForBlock", ci),
    ),
  );
  for (const ci of conditions) {
    if (custom.has(blocks[ci])) continue;
    required.add("T_readingSpeechInstruction");
    if (Number(table.effectiveValue("readingNumberOfQuestions", ci)) > 0)
      required.add("T_readingSpeechQuestionsInstruction");
  }

  const languages = new Set([language]);
  if (table.colBBool("_languageSelectionByParticipantBool"))
    for (const code of Object.keys(phrases.EE_LanguageNativeName))
      languages.add(code);
  const missing: string[] = [];
  for (const key of required) {
    const codes = [...languages].filter(
      (code) => !phrases[key]?.[code]?.trim(),
    );
    if (codes.length)
      missing.push(
        `${alertValue(key)}: ${
          codes.length === languages.size && codes.length > 1
            ? "all selectable languages"
            : alertValues(codes)
        }`,
      );
  }
  if (!missing.length) return [];
  return [
    makeAlert({
      name: "Missing reading speech translations",
      message: `The following International Phrases needed for reading aloud are missing or blank:<br/>${missing.join(
        "<br/>",
      )}.`,
      hint: `Provide the missing translations before compiling, or set ${alertParameter(
        "readingSpeechBool",
      )} to ${alertValue("FALSE")}.`,
      parameters: [
        "readingSpeechBool",
        "_language",
        ...(languages.size > 1 ? ["_languageSelectionByParticipantBool"] : []),
      ],
    }),
  ];
}
