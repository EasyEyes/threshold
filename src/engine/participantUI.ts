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

type BreakRequest = PopupRequest & { minimumDurationMs: number };
type Result =
  | { kind: "completed" }
  | { kind: "terminated" }
  | { kind: "failed"; error: unknown };
type Pilot<T> = (request: T, app: ParticipantApp) => Promise<boolean>;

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
  ): Promise<Result> {
    try {
      let proceeded;
      if (app && pilot) {
        proceeded = await pilot(request, app);
      } else {
        const { title, subText, responseType, keypad, language } = request;
        showPopup(
          keyName,
          title,
          delay ? "" : subText,
          !!delay || !canClick(responseType),
          !!delay,
        );
        proceeded = await addPopupLogic(
          keyName,
          responseType,
          null,
          keypad,
          language,
          delay,
        );
      }
      return { kind: proceeded ? "completed" : "terminated" };
    } catch (error) {
      return { kind: "failed", error };
    }
  }

  return {
    showBreak: (request: BreakRequest) =>
      run(request, breakScreen, {
        minimumDurationMs: request.minimumDurationMs,
        subText: request.subText,
      }),
    showBlockSummary: (request: PopupRequest) => run(request, blockSummary),
  };
}
