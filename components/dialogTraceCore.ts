import Swal from "sweetalert2";

export type DialogTraceEventType =
  | "opened"
  | "input"
  | "resolved"
  | "closed"
  | "snapshot";

export interface DialogElementSummary {
  tag: string;
  id?: string;
  className?: string;
  zIndex?: string;
  pointerEvents?: string;
  rect?: { x: number; y: number; width: number; height: number };
}

export interface DialogEnvironment {
  activeElement?: DialogElementSummary;
  bodyClasses: string;
  focused: boolean;
  fullscreen: boolean;
  target?: DialogElementSummary;
  hit?: DialogElementSummary;
}

export interface DialogTraceEvent {
  v: 1;
  dialogId: number;
  kind: "swal";
  type: DialogTraceEventType;
  atMs: number;
  /** Simulator-only display label. Production persistence deliberately omits it. */
  label?: string;
  outcome?: string;
  reason?: string;
  isTrusted?: boolean;
  defaultPrevented?: boolean;
  target?: DialogElementSummary;
  hit?: DialogElementSummary;
  point?: { x: number; y: number };
  environment?: DialogEnvironment;
}

export type DialogTraceSink = (event: DialogTraceEvent) => void;

const sinks = new Set<DialogTraceSink>();
let dialogSeq = 0;
let globalPatchStarted = false;

const now = () => performance.now();
const emit = (event: DialogTraceEvent): void => {
  for (const sink of sinks) {
    try {
      sink(event);
    } catch {
      // Diagnostics must never change experiment behavior.
    }
  }
};

export const currentDialogId = (): number => dialogSeq;

const elementSummary = (
  element: Element | null | undefined,
  includeRect = false,
): DialogElementSummary | undefined => {
  if (!element) return undefined;
  const style = getComputedStyle(element);
  const summary: DialogElementSummary = {
    tag: element.tagName.toLowerCase(),
    id: element.id || undefined,
    className: String(element.className) || undefined,
    zIndex: style.zIndex,
    pointerEvents: style.pointerEvents,
  };
  if (includeRect) {
    const r = element.getBoundingClientRect();
    summary.rect = { x: r.x, y: r.y, width: r.width, height: r.height };
  }
  return summary;
};

const hasVisibleBox = (element: Element): boolean => {
  const style = getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden") return false;
  const r = element.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

const interactiveElements = (swal: any): Element[] => {
  const popup = swal.getPopup?.();
  if (!popup) return [];
  return [
    swal.getConfirmButton?.(),
    swal.getInput?.(),
    ...popup.querySelectorAll(
      "button, input, textarea, select, label, [role='button']",
    ),
  ].filter(
    (element, index, all): element is Element =>
      !!element && element.isConnected && all.indexOf(element) === index,
  );
};

const primaryInteractiveElement = (swal: any): Element | undefined =>
  interactiveElements(swal).find(hasVisibleBox);

const pointInside = (x: number, y: number, r: DOMRect): boolean =>
  x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

const environment = (swal: any): DialogEnvironment => {
  try {
    const target = primaryInteractiveElement(swal);
    const r = target?.getBoundingClientRect();
    const x = r ? r.left + r.width / 2 : undefined;
    const y = r ? r.top + r.height / 2 : undefined;
    return {
      activeElement: elementSummary(document.activeElement),
      bodyClasses: document.body.className,
      focused: document.hasFocus(),
      fullscreen: Boolean(document.fullscreenElement),
      target: elementSummary(target, true),
      hit:
        x === undefined || y === undefined
          ? undefined
          : elementSummary(document.elementFromPoint(x, y)),
    };
  } catch {
    return { bodyClasses: "", focused: false, fullscreen: false };
  }
};

const watchDialog = (swal: any, dialogId: number): (() => void) => {
  if (typeof document === "undefined") return () => {};
  const onInput = (event: Event) => {
    try {
      const eventElement =
        event.target instanceof Element ? event.target : undefined;
      const popup = swal.getPopup?.();
      const mouse = event instanceof MouseEvent;
      const x = mouse ? event.clientX : undefined;
      const y = mouse ? event.clientY : undefined;
      const interactive = interactiveElements(swal);
      const target =
        x !== undefined && y !== undefined
          ? interactive.find(
              (element) =>
                hasVisibleBox(element) &&
                pointInside(x, y, element.getBoundingClientRect()),
            )
          : eventElement;
      if (!popup?.contains(eventElement) && !target) return;
      emit({
        v: 1,
        dialogId,
        kind: "swal",
        type: "input",
        atMs: now(),
        isTrusted: event.isTrusted,
        defaultPrevented: event.defaultPrevented,
        target: elementSummary(target ?? eventElement),
        hit: elementSummary(eventElement),
        point: x === undefined || y === undefined ? undefined : { x, y },
      });
    } catch {
      // Input diagnostics are best-effort and must not block activation.
    }
  };
  for (const type of ["pointerdown", "keydown"])
    document.addEventListener(type, onInput, true);
  const watchdog = setTimeout(() => {
    emit({
      v: 1,
      dialogId,
      kind: "swal",
      type: "snapshot",
      atMs: now(),
      reason: "watchdog",
      environment: environment(swal),
    });
  }, 10_000);
  return () => {
    for (const type of ["pointerdown", "keydown"])
      document.removeEventListener(type, onInput, true);
    clearTimeout(watchdog);
  };
};

const outcomeOf = (result: any): string => {
  if (result?.isConfirmed) return "confirmed";
  if (result?.isDenied) return "denied";
  if (result?.isDismissed) return "dismissed";
  return "resolved";
};

const patchSwalInstance = (swal: any): void => {
  if (!swal || swal.__dialogTracePatched) return;
  Object.defineProperty(swal, "__dialogTracePatched", {
    value: true,
    enumerable: false,
  });
  const closed = new Set<number>();
  let latestInstanceDialogId = 0;
  const emitClosed = (dialogId: number) => {
    if (closed.has(dialogId)) return;
    closed.add(dialogId);
    emit({
      v: 1,
      dialogId,
      kind: "swal",
      type: "closed",
      atMs: now(),
    });
  };
  const originalFire = swal.fire;
  swal.fire = function (...args: any[]) {
    const supplied = args[0];
    const options =
      supplied && typeof supplied === "object"
        ? { ...supplied }
        : { title: supplied };
    const dialogId = ++dialogSeq;
    latestInstanceDialogId = dialogId;
    const label =
      typeof supplied === "string" ? supplied : supplied?.title ?? "";
    const userDidClose = options.didClose;
    options.didClose = function (...hookArgs: any[]) {
      try {
        return userDidClose?.apply(this, hookArgs);
      } finally {
        emitClosed(dialogId);
      }
    };
    let cleanup = () => {};
    try {
      const result = originalFire.apply(swal, [options, ...args.slice(1)]);
      cleanup = watchDialog(swal, dialogId);
      emit({
        v: 1,
        dialogId,
        kind: "swal",
        type: "opened",
        atMs: now(),
        label,
        environment: environment(swal),
      });
      Promise.resolve(result).then(
        (value) => {
          cleanup();
          emit({
            v: 1,
            dialogId,
            kind: "swal",
            type: "resolved",
            atMs: now(),
            outcome: outcomeOf(value),
          });
        },
        (error) => {
          cleanup();
          emit({
            v: 1,
            dialogId,
            kind: "swal",
            type: "resolved",
            atMs: now(),
            outcome: "error",
          });
        },
      );
      return result;
    } catch (error) {
      cleanup();
      emit({
        v: 1,
        dialogId,
        kind: "swal",
        type: "resolved",
        atMs: now(),
        outcome: "error",
      });
      throw error;
    }
  };
  const originalClose = swal.close;
  swal.close = function (...args: any[]) {
    const result = originalClose.apply(swal, args);
    if (latestInstanceDialogId) emitClosed(latestInstanceDialogId);
    return result;
  };
};

/** Install one sink and idempotently instrument both Swal distributions. */
export const installDialogTraceCore = (sink: DialogTraceSink): void => {
  sinks.add(sink);
  patchSwalInstance(Swal);
  if (typeof window === "undefined" || globalPatchStarted) return;
  globalPatchStarted = true;
  const startedAt = Date.now();
  const patchGlobal = () => {
    const globalSwal = (window as any).Swal;
    if (globalSwal) patchSwalInstance(globalSwal);
    else if (Date.now() - startedAt < 10_000) setTimeout(patchGlobal, 100);
  };
  patchGlobal();
};
