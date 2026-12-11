export type DurationOfData = {
  durationOfExperimentSec: number;
  durationOfSetupSec: number;
  durationOfCalibrationSec: number;
  durationOfRcCalibrationSec: number;
  durationOfSoundCalibrationSec: number;
  durationOfDisplayPrecisionSec: number;
};

type CalibrationKind = "rc" | "sound" | "display";

const fallbackArrivalEpochMs = Date.now();
const defaultElapsedMs = () =>
  typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now() - fallbackArrivalEpochMs;

const calibrationKindForRoutine = (
  fnName: string,
): CalibrationKind | undefined => {
  if (fnName === "soundCalibration") return "sound";
  if (fnName === "displayPrecisionTest") return "display";
  if (fnName.startsWith("rcCalibration")) return "rc";
  return undefined;
};

/** Navigation-relative participant timing; independent of the legacy task clock. */
export class DurationOfTracker {
  private setupSec: number | null = null;
  private activeCalibration:
    | { kind: CalibrationKind; startSec: number }
    | undefined;
  private completedCalibrationSec = { rc: 0, sound: 0, display: 0 };

  constructor(private readonly elapsedMs: () => number = defaultElapsedMs) {}

  private elapsedSec() {
    return Math.max(0, this.elapsedMs() / 1000);
  }

  private activeCalibrationSec(nowSec: number) {
    return this.activeCalibration
      ? Math.max(0, nowSec - this.activeCalibration.startSec)
      : 0;
  }

  experimentInitialized() {
    if (this.setupSec === null) this.setupSec = this.elapsedSec();
  }

  routine(fnName: string) {
    const kind = calibrationKindForRoutine(fnName);
    if (kind === this.activeCalibration?.kind) return;
    const nowSec = this.elapsedSec();
    if (this.activeCalibration) {
      this.completedCalibrationSec[this.activeCalibration.kind] +=
        this.activeCalibrationSec(nowSec);
    }
    this.activeCalibration = kind ? { kind, startSec: nowSec } : undefined;
  }

  snapshot(): DurationOfData {
    const nowSec = this.elapsedSec();
    const accumulated = { ...this.completedCalibrationSec };
    if (this.activeCalibration) {
      accumulated[this.activeCalibration.kind] +=
        this.activeCalibrationSec(nowSec);
    }
    return {
      durationOfExperimentSec: nowSec,
      // Before experimentInit, an early exit is still time spent in setup.
      durationOfSetupSec: this.setupSec ?? nowSec,
      durationOfCalibrationSec:
        accumulated.rc + accumulated.sound + accumulated.display,
      durationOfRcCalibrationSec: accumulated.rc,
      durationOfSoundCalibrationSec: accumulated.sound,
      durationOfDisplayPrecisionSec: accumulated.display,
    };
  }
}

const tracker = new DurationOfTracker();

export const markDurationOfSetup = () => tracker.experimentInitialized();
export const noteDurationOfRoutine = (fnName: string) =>
  tracker.routine(fnName);
export const getDurationOfData = () => tracker.snapshot();
