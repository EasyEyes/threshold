import { flushSync } from "react-dom";
import { Subscription } from "rxjs";
import { createActor } from "xstate";
import { interactionInputIsBlocked } from "../../../components/interaction/inputGate";
import { openPopupVisit } from "../../../components/interaction/popupVisit";
import { readi18nPhrases } from "../../../components/readPhrases";
import { isRecalibrationActive } from "../../../components/recalibration";
import { canClick, canType } from "../../../components/response";
import { getLanguageDirection } from "../../../components/runtimeErrorMessage";
import { status } from "../../../components/status";
import type { ParticipantApp } from "../../app/bootstrap";
import { setLocale } from "../../app/participantStore";
import type {
  BreakRequest,
  ParticipantResult,
} from "../../engine/participantUI";
import { breakInput } from "./breakInput";
import { breakMachine, type ProceedSource } from "./breakMachine";
import { BreakScreen } from "./BreakScreen";

export async function showReactBreak(
  request: BreakRequest,
  app: ParticipantApp,
  keyName: string,
): Promise<ParticipantResult> {
  if (status.terminated || app.signal.aborted) return { kind: "terminated" };
  const { language, keypad, responseType, minimumDurationMs } = request;
  const allowKeyboard = canType(responseType);
  const allowClick = canClick(responseType);
  const allowKeypad = !!keypad?.inUse(status.block);
  const actor = createActor(breakMachine, {
    input: { minimumDurationMs, allowClick, allowKeyboard, allowKeypad },
  });
  return new Promise((resolve, reject) => {
    const cancel = () => actor.send({ type: "CANCEL" });
    const fail = (error: unknown) => actor.send({ type: "FAIL", error });
    const visit = openPopupVisit(keyName, "break", "react", cancel, () =>
      actor.send({ type: "RESTART" }),
    );
    const resources = new Subscription();
    let ready = false;
    let mounting = false;
    let finished = false;
    const finish = () => {
      if (mounting || finished) return;
      finished = true;
      const result = actor.getSnapshot();
      try {
        resources.unsubscribe();
        if (result.matches("failed")) throw result.context.error;
        const completed = result.matches("completed");
        visit.close(completed ? "completed" : "cancelled");
        if (result.matches("restarted")) resolve({ kind: "restarted" });
        else resolve({ kind: completed ? "completed" : "terminated" });
      } catch (error) {
        visit.close("failed");
        reject(error);
      }
    };
    const proceed = (source: ProceedSource, event?: KeyboardEvent) => {
      if (
        finished ||
        !ready ||
        status.terminated ||
        isRecalibrationActive() ||
        interactionInputIsBlocked()
      )
        return;
      event?.preventDefault();
      event?.stopPropagation();
      actor.send({ type: "PROCEED", source });
    };
    actor.subscribe({ complete: finish });
    actor.start();
    app.signal.addEventListener("abort", cancel);
    resources.add(() => app.signal.removeEventListener("abort", cancel));
    try {
      if (status.terminated || app.signal.aborted) return cancel();
      const receiver = allowKeypad ? keypad?.receiver : undefined;
      if (allowKeypad && !receiver)
        throw new Error("Break keypad is unavailable");
      if (!allowClick && !allowKeyboard && !receiver)
        throw new Error("No break input is available");
      const returnLabel = receiver ? readi18nPhrases("T_RETURN", language) : "";
      resources.add(
        breakInput(allowKeyboard, receiver, returnLabel).subscribe({
          next: ({ source, event }) => proceed(source, event),
          error: fail,
        }),
      );
      if (finished) return;
      app.store.dispatch(
        setLocale({ language, direction: getLanguageDirection(language) }),
      );
      // Commit both boundaries before yielding control to the scheduler.
      // A quit during the first commit must wait for React to finish mounting.
      resources.add(() => flushSync(() => app.render(null)));
      mounting = true;
      try {
        flushSync(() =>
          app.render(
            <BreakScreen
              key={visit.id}
              id={visit.id}
              actor={actor}
              title={request.title}
              hint={request.subText}
              proceedLabel={readi18nPhrases("T_proceed", language)}
              onReady={() => {
                ready = true;
                visit.ready();
              }}
              onProceed={() => proceed("click")}
            />,
          ),
        );
      } finally {
        mounting = false;
        if (actor.getSnapshot().status === "done") finish();
      }
      if (actor.getSnapshot().matches("mounting"))
        fail(new Error("Break dialog did not mount"));
    } catch (error) {
      fail(error);
    }
  });
}
