export const RSVP_SPEECH_DIAGNOSTICS_PARAM = "rsvpReadingSpeechDiagnosticsBool";

export const rsvpSpeechDiagnosticsEnabled = ({
  status,
  search,
  spreadsheetValue,
}: {
  status: unknown;
  search: string;
  spreadsheetValue?: unknown;
}): boolean => {
  if (status !== "PILOTING") return false;
  const override = new URLSearchParams(search).get(
    RSVP_SPEECH_DIAGNOSTICS_PARAM,
  );
  if (override === null) return spreadsheetValue === true;
  return override.toLowerCase() === "true";
};

export type RsvpSpeechFinishReason =
  | "manual"
  | "space"
  | "finishPhrase"
  | "allTargetsCorrect"
  | "silence"
  | "responseCap";

type TimedWord = { text: string; atMs: number };

export const summarizeRsvpSpeechQuestHandoff = ({
  scoredVector,
  requested,
  trialCountBefore,
  trialCountAfter,
  reset,
  retry,
  invalidReason,
}: {
  scoredVector: readonly number[] | null;
  requested: boolean;
  trialCountBefore: number;
  trialCountAfter: number;
  reset: boolean;
  retry: boolean;
  invalidReason?: string;
}) => {
  const updatedTargetCount = reset ? 0 : trialCountAfter - trialCountBefore;
  return {
    scoredVector: scoredVector ? [...scoredVector] : null,
    acceptedVector:
      requested &&
      scoredVector?.length &&
      updatedTargetCount === scoredVector.length
        ? [...scoredVector]
        : null,
    updatedTargetCount,
    requested,
    reset,
    retry,
    invalidReason,
  };
};

type TimingName =
  | "microphoneReady"
  | "captureInputReady"
  | "providerConnectStarted"
  | "credentialsRequested"
  | "credentialsReceived"
  | "relaySocketOpened"
  | "relayReady"
  | "providerReady"
  | "fixationAccepted"
  | "captureStarted"
  | "firstAudioAcceptedForSend"
  | "lastActivityCountedBySilenceTimer"
  | "lastWordOffsetForResponseClock"
  | "finishRequested"
  | "captureDrained"
  | "providerFinalRequested"
  | "relayAudioFlushed"
  | "relayComplete"
  | "browserFinalizationDeadline"
  | "finalResultReceived"
  | "resourcesReleased"
  | "questHandoff";

export const createRsvpSpeechDiagnosticTrial = (
  setup: {
    blockCondition: string;
    trialNumber: number;
    provider: unknown;
    targetWords: readonly string[];
  },
  now: () => number = () => performance.now(),
) => {
  const start = now();
  const elapsed = (time = now()) => Math.round((time - start) * 10) / 10;
  const timings: Partial<Record<TimingName, number>> = {};
  const display: Array<TimedWord & { phase: "on" | "off" }> = [];
  const record = {
    blockCondition: setup.blockCondition,
    trialNumber: setup.trialNumber,
    provider: typeof setup.provider === "string" ? setup.provider : undefined,
    targetWords: [...setup.targetWords],
    timings,
    display,
    settings: undefined as
      | {
          silenceMs?: number;
          responseCapMs: number;
          finalizationMs?: number;
          finishPhrase?: string;
          keyterms: boolean;
          ignoreOrder?: boolean;
        }
      | undefined,
    finishReason: undefined as RsvpSpeechFinishReason | undefined,
    relaySupportsSettledCompletion: undefined as boolean | undefined,
    firstInterim: undefined as TimedWord | undefined,
    lastInterim: undefined as TimedWord | undefined,
    firstSettled: undefined as TimedWord | undefined,
    firstInterimFinishPhrase: undefined as TimedWord | undefined,
    firstSettledFinishPhrase: undefined as TimedWord | undefined,
    providerResult: undefined as
      | { text: string; committedSegments: TimedWord[] }
      | undefined,
    failure: undefined as
      | { phase: string; code?: string; atMs: number }
      | undefined,
    quest: undefined as
      | ReturnType<typeof summarizeRsvpSpeechQuestHandoff>
      | undefined,
  };
  return {
    record,
    mark(name: TimingName, time?: number) {
      timings[name] = elapsed(time);
    },
    markFirst(name: TimingName, time?: number) {
      timings[name] ??= elapsed(time);
    },
    word(phase: "on" | "off", text: string) {
      display.push({ phase, text, atMs: elapsed() });
    },
    transcript(
      text: string,
      settled: boolean,
      finishPhrase: boolean,
      time: number,
    ) {
      const sample = { text, atMs: elapsed(time) };
      if (settled) {
        record.firstSettled ??= sample;
        if (finishPhrase) record.firstSettledFinishPhrase ??= sample;
      } else {
        record.firstInterim ??= sample;
        record.lastInterim = sample;
        if (finishPhrase) record.firstInterimFinishPhrase ??= sample;
      }
    },
    result(result: {
      text: string;
      completedAtMs: number;
      committedSegments: readonly { text: string; receivedAtMs: number }[];
    }) {
      timings.finalResultReceived = elapsed(result.completedAtMs);
      record.providerResult = {
        text: result.text,
        committedSegments: result.committedSegments.map(
          ({ text, receivedAtMs }) => ({ text, atMs: elapsed(receivedAtMs) }),
        ),
      };
    },
    fail(phase: string, error: unknown) {
      const code =
        error && typeof error === "object" && "code" in error
          ? error.code
          : undefined;
      record.failure ??= {
        phase,
        code:
          typeof code === "string" && /^[a-zA-Z][a-zA-Z0-9]{0,40}$/.test(code)
            ? code
            : undefined,
        atMs: elapsed(),
      };
    },
  };
};

export type RsvpSpeechDiagnosticTrial = ReturnType<
  typeof createRsvpSpeechDiagnosticTrial
>;
const trials: RsvpSpeechDiagnosticTrial[] = [];
let active: RsvpSpeechDiagnosticTrial | undefined;
let droppedTrials = 0;
const MAX_TRIALS = 500;

const downloadRsvpSpeechDiagnostics = (): void => {
  if (!trials.length) return;
  const atMs = new Date().toISOString();
  const report = {
    schemaVersion: 1,
    timeUnits: "milliseconds relative to each trial's preparation",
    displayClock: "browser flip callback; not a physical display measurement",
    exportedAt: atMs,
    droppedTrials,
    trials: trials.map(({ record }) => {
      const { timings, display } = record;
      const lastFlipOffset = display
        .filter(({ phase }) => phase === "off")
        .at(-1)?.atMs;
      const delta = (a?: number, b?: number) =>
        a === undefined || b === undefined
          ? undefined
          : Math.round((b - a) * 10) / 10;
      return {
        ...record,
        intervalsMs: {
          lastDisplayOffsetToFinish: delta(
            lastFlipOffset,
            timings.finishRequested,
          ),
          responseClockToFinish: delta(
            timings.lastWordOffsetForResponseClock,
            timings.finishRequested,
          ),
          finishToAudioDrain: delta(
            timings.finishRequested,
            timings.captureDrained,
          ),
          providerRequestToResult: delta(
            timings.providerFinalRequested,
            timings.finalResultReceived,
          ),
        },
      };
    }),
  };
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `rsvp-speech-diagnostics-${atMs.replace(/[:.]/g, "-")}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const setActiveRsvpSpeechDiagnosticTrial = (
  trace?: RsvpSpeechDiagnosticTrial,
): void => {
  active = trace;
  if (!trace || typeof window === "undefined") return;
  if (!trials.length) {
    Object.defineProperty(window, "downloadRsvpSpeechDiagnostics", {
      configurable: true,
      value: downloadRsvpSpeechDiagnostics,
    });
    console.info(
      "[RSVP speech] Pilot diagnostics enabled. Run downloadRsvpSpeechDiagnostics() in DevTools to export.",
    );
  }
  trials.push(trace);
  if (trials.length > MAX_TRIALS) {
    trials.shift();
    droppedTrials++;
  }
};

export const getActiveRsvpSpeechDiagnosticTrial = () => active;
