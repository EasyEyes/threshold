import { restartPopupVisit } from "../../components/interaction/popupVisit";
import { addPopupLogic, showPopup } from "../../components/popup";
import { canClick } from "../../components/response";
import type { KeypadHandler } from "../../components/keypad";
import type { ParticipantApp } from "../app/bootstrap";

interface PopupRequest {
  title: string;
  subText: string;
  responseType: number;
  keypad?: KeypadHandler;
  language: string;
}

export type BreakRequest = PopupRequest & { minimumDurationMs: number };
export type ParticipantResult =
  | { kind: "completed" }
  | { kind: "terminated" }
  | { kind: "restarted" }
  | { kind: "failed"; error: unknown };
type Pilot<T> = (
  request: T,
  app: ParticipantApp,
  keyName: string,
) => Promise<ParticipantResult>;

interface PilotRenderers {
  breakScreen?: Pilot<BreakRequest>;
  blockSummary?: Pilot<PopupRequest>;
}

/** Opt in independently at startup. An absent pilot leaves that workflow on the shared popup. */
export function createParticipantUI(
  keyName: string,
  app: ParticipantApp | undefined,
  { breakScreen, blockSummary }: PilotRenderers = {},
) {
  async function run<T extends PopupRequest>(
    request: T,
    pilot: Pilot<T> | undefined,
    delay?: { minimumDurationMs: number; subText: string },
  ): Promise<ParticipantResult> {
    try {
      if (app && pilot) return await pilot(request, app, keyName);
      const { title, subText, responseType, keypad, language } = request;
      showPopup(
        keyName,
        title,
        delay ? "" : subText,
        !!delay || !canClick(responseType),
        !!delay,
      );
      const result = await addPopupLogic(
        keyName,
        responseType,
        null,
        keypad,
        language,
        delay,
      );
      if (result === "restarted") return { kind: "restarted" };
      return { kind: result ? "completed" : "terminated" };
    } catch (error) {
      return { kind: "failed", error };
    }
  }

  return {
    restartBlock: () => restartPopupVisit(keyName),
    showBreak: (request: BreakRequest) =>
      run(request, breakScreen, {
        minimumDurationMs: request.minimumDurationMs,
        subText: request.subText,
      }),
    showBlockSummary: (request: PopupRequest) => run(request, blockSummary),
  };
}
