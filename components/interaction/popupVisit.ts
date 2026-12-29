import { simulateActive } from "../simulatedState";
import { status } from "../status";
import { onStudyTermination } from "./termination";

export interface PopupVisitRecord {
  id: number;
  kind: "break" | "summary";
  renderer: "legacy" | "react";
  openedAtMs: number;
  readyAtMs?: number;
  outcome?: "completed" | "cancelled" | "failed";
  disposedAtMs?: number;
}

let nextId = 0;
const active = new Map<string, { cancel(): void; restart?: () => void }>();

export function cancelPopupVisit(keyName: string) {
  active.get(keyName)?.cancel();
}

export function restartPopupVisit(keyName: string) {
  active.get(keyName)?.restart?.();
}

/** A legacy summary and a React break occupy the same scheduler slot. */
export function openPopupVisit(
  keyName: string,
  kind: PopupVisitRecord["kind"],
  renderer: PopupVisitRecord["renderer"],
  cancel: () => void,
  restart?: () => void,
) {
  cancelPopupVisit(keyName);
  const visit = { cancel, restart };
  active.set(keyName, visit);
  const unregister = onStudyTermination(cancel);
  const previous = status.currentFunction;
  const breadcrumb = `popup:${keyName}`;
  status.currentFunction = breadcrumb;
  const id = ++nextId;
  let record: PopupVisitRecord | undefined;
  if (simulateActive) {
    record = { id, kind, renderer, openedAtMs: performance.now() };
    const sim = window as Window & { __simEePopupVisits?: PopupVisitRecord[] };
    (sim.__simEePopupVisits ??= []).push(record);
  }
  return {
    id,
    cancel,
    ready() {
      if (record) record.readyAtMs ??= performance.now();
    },
    close(outcome: NonNullable<PopupVisitRecord["outcome"]>) {
      unregister();
      if (active.get(keyName) === visit) {
        active.delete(keyName);
        if (status.currentFunction === breadcrumb)
          status.currentFunction = previous;
      }
      if (record) {
        record.outcome = outcome;
        record.disposedAtMs = performance.now();
      }
    },
  };
}
