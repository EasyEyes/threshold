import { hasAudioExtension } from "./audioFile";

/**
 * A bare filename names a loose sound in EasyEyesResources `sounds/`.
 * `cafe/noise.wav` names `noise.wav` inside `folders/cafe.zip`.
 * There is deliberately no implicit bare-filename → same-stem-ZIP fallback.
 */
export type SoundBackgroundRef =
  | { kind: "loose"; file: string }
  | { kind: "archive"; folder: string; file: string };

const safeRelativePath = (value: string): boolean =>
  value.length > 0 &&
  !value.startsWith("/") &&
  !value.includes("\\") &&
  !value.split("/").some((part) => !part || part === "." || part === "..");

export const parseSoundBackground = (
  value: unknown,
): SoundBackgroundRef | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || !safeRelativePath(trimmed)) return null;
  const slash = trimmed.indexOf("/");
  if (slash < 0)
    return hasAudioExtension(trimmed) ? { kind: "loose", file: trimmed } : null;

  const folder = trimmed
    .slice(0, slash)
    .replace(/\.zip$/i, "")
    .trim();
  const file = trimmed.slice(slash + 1).trim();
  if (!folder || !safeRelativePath(file) || !hasAudioExtension(file))
    return null;
  return { kind: "archive", folder, file };
};

/** The one media URL preloaded and fetched for a parsed reference. */
export const soundBackgroundMediaPath = (ref: SoundBackgroundRef): string =>
  ref.kind === "loose"
    ? `sounds/${encodeURIComponent(ref.file)}`
    : `folders/${encodeURIComponent(ref.folder)}.zip`;

/** Resource locations derived once for compiler, Studio, and source export. */
export interface SoundBackgroundResourceRequest {
  ref: SoundBackgroundRef | null;
  looseFile: string | null;
  archiveFolder: string | null;
}

export const soundBackgroundResourceRequest = (
  value: unknown,
): SoundBackgroundResourceRequest => {
  const ref = parseSoundBackground(value);
  return {
    ref,
    looseFile: ref?.kind === "loose" ? ref.file : null,
    archiveFolder: ref?.kind === "archive" ? ref.folder : null,
  };
};

/**
 * Exact, case-sensitive member-path matches. A single wrapping directory is
 * tolerated, so `noise.wav` matches both `noise.wav` and `cafe/noise.wav`.
 * Multiple matches are returned together and must be rejected as ambiguous.
 */
export const matchingSoundBackgroundArchiveEntries = (
  entryNames: string[],
  file: string,
): string[] =>
  entryNames.filter((name) => {
    const base = name.split("/").pop() ?? "";
    if (
      !name ||
      name.endsWith("/") ||
      /__MACOSX/i.test(name) ||
      base.startsWith(".") ||
      !hasAudioExtension(name)
    )
      return false;
    return name === file || name.endsWith(`/${file}`);
  });

export type SoundBackgroundPhase = "preStimulus" | "stimulus" | "response";

const SOUND_BACKGROUND_PHASES: SoundBackgroundPhase[] = [
  "preStimulus",
  "stimulus",
  "response",
];
export const DEFAULT_SOUND_BACKGROUND_DURING: SoundBackgroundPhase = "response";

/** The trial phases that soundBackgroundDuring selects for playing. */
export const parseSoundBackgroundDuring = (
  value: unknown,
): Set<SoundBackgroundPhase> => {
  const wanted = typeof value === "string" ? value.trim().toLowerCase() : "";
  const phase = SOUND_BACKGROUND_PHASES.find((p) => p.toLowerCase() === wanted);
  return new Set([phase ?? DEFAULT_SOUND_BACKGROUND_DURING]);
};

/**
 * dB to apply after the file is normalized to 0 dB RMS (the same convention
 * as other EasyEyes sounds). A calibrated computer supplies its full-scale
 * SPL. An uncalibrated computer does not, so assume a nominal full-scale
 * level for a computer at maximum volume. A 10 dB change in the parameter is
 * still a 10 dB change in playback.
 */
export const UNCALIBRATED_FULL_SCALE_DBSPL = 85;
export const DEFAULT_SOUND_BACKGROUND_DBSPL = 40;

export const soundBackgroundGainDb = (
  desiredDbSpl: unknown,
  calibratedFullScaleDbSpl: unknown,
): number => {
  const desired =
    desiredDbSpl === "" || desiredDbSpl === undefined || desiredDbSpl === null
      ? DEFAULT_SOUND_BACKGROUND_DBSPL
      : Number(desiredDbSpl);
  if (!Number.isFinite(desired)) return 0;
  const calibrated = Number(calibratedFullScaleDbSpl);
  const fullScale = Number.isFinite(calibrated)
    ? calibrated
    : UNCALIBRATED_FULL_SCALE_DBSPL;
  return desired - fullScale;
};
