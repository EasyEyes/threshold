import {
  installDialogTraceCore,
  type DialogTraceEvent,
} from "./dialogTraceCore";

const MAX_EVENTS = 24;

interface PersistedDialog {
  v: 1;
  dialogId: number;
  kind: "swal";
  events: Array<Record<string, unknown>>;
}

let latest: PersistedDialog | undefined;
let installed = false;
let experimentGetter: (() => any) | undefined;

/** Flush the latest trace into the current trial row, if PsychoJS is ready. */
export const flushDialogTrace = (): void => {
  try {
    const experiment = experimentGetter?.();
    if (experiment?.addData && latest)
      experiment.addData("dialogTrace", JSON.stringify(latest));
  } catch {
    // Persistence is best-effort and must not affect the experiment.
  }
};

const persist = (event: DialogTraceEvent): void => {
  // A new dialog replaces the old trace; stale events cannot overwrite it.
  if (event.type === "opened" || !latest || event.dialogId > latest.dialogId) {
    latest = {
      v: 1,
      dialogId: event.dialogId,
      kind: event.kind,
      events: [],
    };
  }
  if (event.dialogId !== latest.dialogId) return;
  const { label: _participantText, ...safeEvent } = event;
  latest.events.push(safeEvent);
  if (latest.events.length > MAX_EVENTS) latest.events.shift();
  flushDialogTrace();
};

/** Persist a bounded, title-free trace. Reinstallation only updates the getter. */
export const installPersistentDialogTrace = (
  getExperiment: () => any,
): void => {
  experimentGetter = getExperiment;
  if (installed) return;
  installed = true;
  installDialogTraceCore(persist);
};
