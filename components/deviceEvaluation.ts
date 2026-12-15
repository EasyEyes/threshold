/**
 * One authoritative, language-independent evaluation of device requirements.
 * No status writes, result rows, page mounting, or participant interactions.
 * Capability probes are session-cached; table requirements are read every call.
 */

import {
  browserListExcludes,
  browserListIncludes,
  detectBrowser,
  getDeviceType,
  normalizeBrowserName,
} from "./deviceIdentity";
import { effectiveProcessorCores } from "./processorCores";
import {
  getScreenColorCapabilities as getCachedScreenColorCapabilities,
  readScreenColorNeeds,
  type ScreenColorCapabilities,
  type ScreenColorSessionCache,
} from "./screenColorRequirements";
import { getSoundOutputSelectabilityRequirement } from "./soundOutput";
import {
  getWebGLCapabilities as getCachedWebGLCapabilities,
  parseNeedWebGL,
  webGLMeetsNeed,
  type WebGLCapabilities,
  type WebGLNeed,
  type WebGLSessionCache,
} from "./webglRequirements";

export type { ScreenColorCapabilities } from "./screenColorRequirements";
export type { WebGLNeed } from "./webglRequirements";

export const DEVICE_NEEDS = [
  "_needBrowser",
  "_needBrowserVersionMinimum",
  "_needOperatingSystem",
  "_needDeviceType",
  "_needProcessorCoresMinimum",
  "_needSoundOutputSelectability",
  "_needMemoryGB",
  "_calibrateDistanceAllowExternalCameraBool",
  "_needScreenWidthDeg",
  "_needScreenHeightDeg",
  "_screenColorSpace",
  "_screenFloat16Bool",
  // The _need* names of the two above (see screenColorRequirements.ts),
  // and the color-management need. An unmet color need is reported under
  // the name the experiment used.
  "_needColorSpace",
  "_needColorFloat16Bool",
  "_needColorManagementBool",
  "_needWebGL",
  "_needSoundOutput",
] as const;

export type DeviceNeed = (typeof DEVICE_NEEDS)[number];
export type DeviceRequirementKey =
  | "browser"
  | "operatingSystem"
  | "deviceType"
  | "screenResolution"
  | "processorCores"
  | "memory"
  | "soundOutputSelectability"
  | "screenColorSpace"
  | "screenFloat16"
  | "colorManagement"
  | "webgl"
  | "camera"
  | "headphoneCheck";

export type DeviceValue<T> =
  | { kind: "known"; value: T }
  | { kind: "estimated"; value: T }
  | { kind: "unknown" };

export interface DeviceRequirementEvaluation<T, N> {
  value: DeviceValue<T>;
  need: N;
  compatibleBool: boolean;
  unmetNeeds: readonly DeviceNeed[];
  requiredBool: boolean;
  evaluatedBool: boolean;
}

export interface BrowserValue {
  rawName: string;
  rawVersion: string;
  normalizedName: string;
  majorVersion: number | null;
}
export interface BrowserNeed {
  candidates: string[];
  mode: "all" | "include" | "exclude";
  versionMinimum: number;
}
export interface OperatingSystemNeed {
  candidates: string[];
  mode: "all" | "include" | "exclude";
}
export interface DeviceTypeNeed {
  candidates: string[];
}
export interface ScreenResolutionValue {
  widthPx: number;
  heightPx: number;
  devicePixelRatio: number;
}
export interface ScreenResolutionNeed {
  minWidthPx: number;
  minHeightPx: number;
}
export interface ProcessorCoresNeed {
  minimum: number;
}
export interface MemoryNeed {
  requestedGB: number;
  effectiveMinimumGB: number;
  systemFamily: string;
  unavailableApiRemedyKey: "EE_needBrowserSupportOfMemoryAPI" | null;
}
export interface SoundOutputNeed {
  demandedBool: boolean;
}
export interface ScreenColorNeed {
  colorSpace: string;
}
export interface Float16Need {
  requestedBool: boolean;
}
export interface ColorManagementNeed {
  requestedBool: boolean;
}
export type CameraIncorporation = "built-in" | "external" | "unknown" | "";
export interface CameraValue {
  incorporation: CameraIncorporation;
  name: string;
}
export interface CameraNeed {
  calibrateDistanceBool: boolean;
  allowExternalBool: boolean;
}
export interface HeadphoneNeed {
  kind: string;
}

export interface DeviceEvaluation {
  requirements: {
    browser: DeviceRequirementEvaluation<BrowserValue, BrowserNeed>;
    operatingSystem: DeviceRequirementEvaluation<string, OperatingSystemNeed>;
    deviceType: DeviceRequirementEvaluation<string, DeviceTypeNeed>;
    screenResolution: DeviceRequirementEvaluation<
      ScreenResolutionValue,
      ScreenResolutionNeed
    >;
    processorCores: DeviceRequirementEvaluation<number, ProcessorCoresNeed>;
    memory: DeviceRequirementEvaluation<number, MemoryNeed>;
    soundOutputSelectability: DeviceRequirementEvaluation<
      boolean,
      SoundOutputNeed
    >;
    screenColorSpace: DeviceRequirementEvaluation<
      ScreenColorCapabilities,
      ScreenColorNeed
    >;
    screenFloat16: DeviceRequirementEvaluation<
      ScreenColorCapabilities,
      Float16Need
    >;
    colorManagement: DeviceRequirementEvaluation<
      ScreenColorCapabilities,
      ColorManagementNeed
    >;
    webgl: DeviceRequirementEvaluation<WebGLCapabilities, WebGLNeed>;
    camera: DeviceRequirementEvaluation<CameraValue, CameraNeed>;
    headphoneCheck: DeviceRequirementEvaluation<boolean, HeadphoneNeed>;
  };
  unmetNeeds: DeviceNeed[];
  proceed: boolean;
  promptRefresh: boolean;
}

export interface DeviceParameterReader {
  readonly _blockCount: number | null;
  read(name: string, key?: number | string): unknown;
}

interface RCCameraRecord {
  value?: {
    cameraIncorporation?: unknown;
    selectedCameraName?: unknown;
  } | null;
}

export interface DeviceEvaluationRC
  extends WebGLSessionCache,
    ScreenColorSessionCache {
  browser?: { value?: unknown } | null;
  browserVersion?: { value?: unknown } | null;
  systemFamily?: { value?: unknown } | null;
  concurrency?: { value?: unknown } | null;
  computeRandomMHz?: { value?: unknown } | null;
  cameraData?: RCCameraRecord[] | null;
  camera?: RCCameraRecord | null;
}

export interface DeviceEvaluationOptions {
  detectBrowserName?: () => string;
  getDeviceType?: () => string;
  getScreen?: () => ScreenResolutionValue;
  getDeviceMemoryGB?: () => unknown;
  getWebGLCapabilities?: () => WebGLCapabilities;
  getScreenColorCapabilities?: () => ScreenColorCapabilities;
  browserHasSoundOutputSelectionSupport?: () => boolean;
  cameraEvaluatedBool?: boolean;
  headphoneCheckEvaluatedBool?: boolean;
  headphoneCheckMeetsRequirement?: boolean;
}

const known = <T>(value: T): DeviceValue<T> => ({ kind: "known", value });
const estimated = <T>(value: T): DeviceValue<T> => ({
  kind: "estimated",
  value,
});
const unknown = <T>(): DeviceValue<T> => ({ kind: "unknown" });

const makeRequirement = <T, N>({
  value,
  need,
  requiredBool,
  unmetNeeds = [],
  evaluatedBool = true,
}: {
  value: DeviceValue<T>;
  need: N;
  requiredBool: boolean;
  unmetNeeds?: readonly DeviceNeed[];
  evaluatedBool?: boolean;
}): DeviceRequirementEvaluation<T, N> => ({
  value,
  need,
  requiredBool,
  evaluatedBool,
  unmetNeeds,
  compatibleBool: unmetNeeds.length === 0,
});

const array = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : value === undefined ? [] : [value];

const first = (value: unknown): unknown => array(value)[0];

const stringValue = (value: unknown, fallback = ""): string => {
  const candidate = first(value);
  return candidate === undefined || candidate === null || candidate === ""
    ? fallback
    : String(candidate);
};

const numberValue = (value: unknown, fallback = 0): number => {
  const candidate = first(value);
  if (candidate === undefined || candidate === null || candidate === "")
    return fallback;
  const parsed = Number(candidate);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const booleanValue = (value: unknown, fallback = false): boolean => {
  const candidate = first(value);
  if (candidate === undefined || candidate === null || candidate === "")
    return fallback;
  if (typeof candidate === "boolean") return candidate;
  if (typeof candidate === "number") return candidate !== 0;
  const normalized = String(candidate).trim().toLowerCase();
  if (normalized === "true") return true;
  if (normalized === "false") return false;
  return Boolean(candidate);
};

const numberArray = (value: unknown, fallback: number): number[] => {
  const values = array(value);
  return values.length
    ? values.map((item) => numberValue(item, fallback))
    : [fallback];
};

const booleanArray = (value: unknown, fallback: boolean): boolean[] => {
  const values = array(value);
  return values.length
    ? values.map((item) => booleanValue(item, fallback))
    : [fallback];
};

const stringList = (value: unknown, fallback: string): string[] =>
  stringValue(value, fallback)
    .split(",")
    .map((item) => item.trim());

const readIfKnown = (reader: DeviceParameterReader, name: string): unknown => {
  try {
    return reader.read(name);
  } catch {
    // Only the parameters whose glossary absence is explicitly supported.
    return undefined;
  }
};

const listMode = (candidates: string[]): "all" | "include" | "exclude" => {
  const prefix = (candidates[0] || "all").slice(0, 3);
  return prefix === "all" ? "all" : prefix === "not" ? "exclude" : "include";
};

const finiteNumber = (value: unknown): number | null => {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

// Screen geometry must fail closed: a non-finite dimension (or pixel ratio)
// cannot be compared, so it is treated as zero rather than silently passing.
const finiteOrZero = (value: number): number =>
  Number.isFinite(value) ? value : 0;

const defaultScreen = (): ScreenResolutionValue => ({
  widthPx:
    typeof window === "undefined"
      ? 0
      : finiteOrZero(Number(window.screen?.width)),
  heightPx:
    typeof window === "undefined"
      ? 0
      : finiteOrZero(Number(window.screen?.height)),
  devicePixelRatio:
    typeof window === "undefined"
      ? 1
      : finiteOrZero(Number(window.devicePixelRatio)) || 1,
});

const defaultMemory = (): unknown =>
  typeof navigator === "undefined"
    ? undefined
    : (navigator as Navigator & { deviceMemory?: unknown }).deviceMemory;

const defaultSoundSupport = (): boolean =>
  typeof navigator !== "undefined" &&
  typeof navigator.mediaDevices !== "undefined" &&
  typeof navigator.mediaDevices.enumerateDevices !== "undefined" &&
  typeof AudioContext !== "undefined" &&
  "setSinkId" in AudioContext.prototype;

const evaluateScreenResolution = (
  reader: DeviceParameterReader,
  screen: ScreenResolutionValue,
): DeviceRequirementEvaluation<ScreenResolutionValue, ScreenResolutionNeed> => {
  const blocks = numberArray(reader.read("block", "__ALL_BLOCKS__"), 1);
  const nBlocks = Math.max(...blocks);
  const minScreenWidthPx: number[] = [];
  const minScreenHeightPx: number[] = [];

  for (let block = 1; block <= nBlocks; block++) {
    const enabled = booleanArray(
      reader.read("conditionEnabledBool", block),
      true,
    );
    const trials = numberArray(reader.read("conditionTrials", block), 35);
    const active = enabled.map(
      (value, index) => value && (trials[index] ?? 0) > 0,
    );
    if (!active.some(Boolean)) continue;

    const targetDegAll = numberArray(
      reader.read("needTargetAsSmallAsDeg", block),
      1,
    );
    const widthDegAll = numberArray(
      reader.read("needScreenWidthDeg", block),
      0,
    );
    const heightDegAll = numberArray(
      reader.read("needScreenHeightDeg", block),
      0,
    );
    const targetDeg = targetDegAll.filter((_, index) => active[index]);
    const widthDeg = Math.max(
      ...widthDegAll.filter((_, index) => active[index]),
    );
    const heightDeg = Math.max(
      ...heightDegAll.filter((_, index) => active[index]),
    );

    const minPxPerDeg: number[] = [];
    for (let condition = 0; condition < targetDeg.length; condition++) {
      // Preserve legacy compiled-condition indexing after disabled rows are
      // filtered; changing that addressing is outside this migration.
      const label = `${block}_${condition + 1}`;
      const targetMinPx =
        numberValue(reader.read("targetMinPhysicalPx", label), 8) /
        screen.devicePixelRatio;
      minPxPerDeg.push(targetMinPx / targetDeg[condition]);
    }
    const blockMinPxPerDeg = Math.max(...minPxPerDeg);
    const tangent = (degrees: number) => Math.tan((degrees * Math.PI) / 180);
    minScreenWidthPx.push(
      (blockMinPxPerDeg * tangent(widthDeg / 2)) / tangent(1 / 2),
    );
    minScreenHeightPx.push(
      (blockMinPxPerDeg * tangent(heightDeg / 2)) / tangent(1 / 2),
    );
  }

  const minWidthPx = Math.ceil(Math.max(...minScreenWidthPx));
  const minHeightPx = Math.ceil(Math.max(...minScreenHeightPx));
  // Fail closed on non-finite dimensions: NaN compares false to any minimum.
  const widthPx = Number.isFinite(screen.widthPx) ? screen.widthPx : 0;
  const heightPx = Number.isFinite(screen.heightPx) ? screen.heightPx : 0;
  const unmetNeeds: DeviceNeed[] = [];
  if (minWidthPx > 0 && widthPx < minWidthPx)
    unmetNeeds.push("_needScreenWidthDeg");
  if (minHeightPx > 0 && heightPx < minHeightPx)
    unmetNeeds.push("_needScreenHeightDeg");
  return makeRequirement({
    value: known(screen),
    need: { minWidthPx, minHeightPx },
    requiredBool: minWidthPx > 0 || minHeightPx > 0,
    unmetNeeds,
  });
};

const cameraValue = (rc: DeviceEvaluationRC | null): CameraValue => {
  const record =
    (rc?.cameraData && rc.cameraData.length
      ? rc.cameraData[rc.cameraData.length - 1]
      : null) || rc?.camera;
  const incorporationRaw = String(record?.value?.cameraIncorporation ?? "");
  const incorporation: CameraIncorporation =
    incorporationRaw === "built-in" ||
    incorporationRaw === "external" ||
    incorporationRaw === "unknown"
      ? incorporationRaw
      : "";
  return {
    incorporation,
    name: String(record?.value?.selectedCameraName ?? ""),
  };
};

const RECOVERABLE_SCREEN_NEEDS = new Set<DeviceNeed>([
  "_needScreenWidthDeg",
  "_needScreenHeightDeg",
]);

type CompletedDeviceRequirements = Partial<DeviceEvaluation["requirements"]>;
type AnyDeviceRequirement = DeviceRequirementEvaluation<unknown, unknown>;

const requirementNeeds = (
  requirement: AnyDeviceRequirement | undefined,
): readonly DeviceNeed[] => requirement?.unmetNeeds ?? [];

const aggregateDeviceNeeds = (
  requirements: CompletedDeviceRequirements,
): DeviceNeed[] => {
  const browserNeeds = requirementNeeds(requirements.browser);
  return [
    ...browserNeeds.filter((need) => need === "_needBrowser"),
    ...requirementNeeds(requirements.operatingSystem),
    ...browserNeeds.filter((need) => need === "_needBrowserVersionMinimum"),
    ...requirementNeeds(requirements.deviceType),
    ...requirementNeeds(requirements.processorCores),
    ...requirementNeeds(requirements.soundOutputSelectability),
    ...requirementNeeds(requirements.memory),
    ...requirementNeeds(requirements.camera),
    ...requirementNeeds(requirements.screenResolution),
    ...requirementNeeds(requirements.screenColorSpace),
    ...requirementNeeds(requirements.screenFloat16),
    ...requirementNeeds(requirements.colorManagement),
    ...requirementNeeds(requirements.webgl),
    ...requirementNeeds(requirements.headphoneCheck),
  ].filter((need, index, all) => all.indexOf(need) === index);
};

/** Fatal evaluation error carrying only needs verified before the failure. */
export class DeviceEvaluationError extends Error {
  readonly originalError: unknown;
  readonly unmetNeeds: readonly DeviceNeed[];

  constructor(originalError: unknown, unmetNeeds: readonly DeviceNeed[]) {
    super(
      originalError instanceof Error
        ? originalError.message
        : String(originalError),
    );
    this.name = "DeviceEvaluationError";
    this.originalError = originalError;
    this.unmetNeeds = [...unmetNeeds];
  }
}

const evaluateDeviceRequirementsInner = (
  reader: DeviceParameterReader,
  rc: DeviceEvaluationRC | null,
  options: DeviceEvaluationOptions,
  completedRequirements: CompletedDeviceRequirements,
): DeviceEvaluation => {
  const rawBrowser = stringValue(
    rc?.browser?.value,
    rc ? "" : options.detectBrowserName?.() ?? detectBrowser(),
  );
  const rawVersion = String(rc?.browserVersion?.value ?? "");
  const majorVersion = finiteNumber(rawVersion.split(".")[0]);
  const browserValue: BrowserValue = {
    rawName: rawBrowser,
    rawVersion,
    normalizedName: normalizeBrowserName(rawBrowser),
    majorVersion,
  };
  const browserUnknown = !rawBrowser || rawBrowser === "Unknown";
  const browserCandidates = stringList(
    reader.read("_needBrowser"),
    "Chrome, Edge",
  );
  const browserNeed: BrowserNeed = {
    candidates: browserCandidates,
    versionMinimum: numberValue(reader.read("_needBrowserVersionMinimum"), 0),
    mode: listMode(browserCandidates),
  };
  const browserUnmet: DeviceNeed[] = [];
  if (browserNeed.mode === "include") {
    if (
      browserUnknown ||
      !browserListIncludes(browserNeed.candidates, rawBrowser)
    )
      browserUnmet.push("_needBrowser");
    if (
      browserNeed.versionMinimum > 0 &&
      (majorVersion === null || majorVersion < browserNeed.versionMinimum)
    )
      browserUnmet.push("_needBrowserVersionMinimum");
  } else if (
    browserNeed.mode === "exclude" &&
    !browserUnknown &&
    browserListExcludes(browserNeed.candidates, rawBrowser)
  ) {
    browserUnmet.push("_needBrowser");
  }
  const browser = makeRequirement({
    value: browserUnknown ? unknown<BrowserValue>() : known(browserValue),
    need: browserNeed,
    requiredBool: browserNeed.mode !== "all" || browserNeed.versionMinimum > 0,
    unmetNeeds: browserUnmet,
  });
  completedRequirements.browser = browser;

  const rawOS = String(rc?.systemFamily?.value ?? "").trim();
  const osForCompatibility = rawOS === "Mac" ? "macOS" : rawOS;
  const osCandidates = stringList(reader.read("_needOperatingSystem"), "all");
  const osNeed: OperatingSystemNeed = {
    candidates: osCandidates,
    mode: listMode(osCandidates),
  };
  const osUnknown = rawOS === "";
  const osUnmet: DeviceNeed[] = [];
  if (osNeed.mode === "include") {
    if (osUnknown || !osNeed.candidates.includes(osForCompatibility))
      osUnmet.push("_needOperatingSystem");
  } else if (
    osNeed.mode === "exclude" &&
    !osUnknown &&
    osNeed.candidates.includes(`not${osForCompatibility}`)
  ) {
    osUnmet.push("_needOperatingSystem");
  }
  const operatingSystem = makeRequirement({
    value: osUnknown ? unknown<string>() : known(rawOS),
    need: osNeed,
    requiredBool: osNeed.mode !== "all",
    unmetNeeds: osUnmet,
  });
  completedRequirements.operatingSystem = operatingSystem;

  const detectedDevice = (options.getDeviceType ?? getDeviceType)();
  const deviceNeed: DeviceTypeNeed = {
    candidates: stringList(reader.read("_needDeviceType"), "desktop"),
  };
  const deviceUnmet: DeviceNeed[] = deviceNeed.candidates.includes(
    detectedDevice,
  )
    ? []
    : ["_needDeviceType"];
  const deviceType = makeRequirement({
    value: detectedDevice ? known(detectedDevice) : unknown<string>(),
    need: deviceNeed,
    requiredBool: true,
    unmetNeeds: deviceUnmet,
  });
  completedRequirements.deviceType = deviceType;

  const coreValue = effectiveProcessorCores(rc);
  const coreNeed: ProcessorCoresNeed = {
    minimum: numberValue(reader.read("_needProcessorCoresMinimum"), 6),
  };
  const coreUnmet: DeviceNeed[] =
    (coreValue.cores ?? 0) >= coreNeed.minimum
      ? []
      : ["_needProcessorCoresMinimum"];
  const processorCores = makeRequirement({
    value:
      coreValue.cores === null
        ? unknown<number>()
        : coreValue.estimatedBool
        ? estimated(coreValue.cores)
        : known(coreValue.cores),
    need: coreNeed,
    requiredBool: coreNeed.minimum > 0,
    unmetNeeds: coreUnmet,
  });
  completedRequirements.processorCores = processorCores;

  const memoryNeed: MemoryNeed = {
    requestedGB: numberValue(reader.read("_needMemoryGB"), 8),
    effectiveMinimumGB: 0,
    systemFamily: rawOS,
    unavailableApiRemedyKey: null,
  };
  const fullMemoryOS =
    rawOS === "" ||
    rawOS === "Windows" ||
    rawOS === "Mac" ||
    rawOS === "macOS" ||
    rawOS === "OS X";
  memoryNeed.effectiveMinimumGB = fullMemoryOS
    ? memoryNeed.requestedGB
    : memoryNeed.requestedGB / 2;
  const reportedMemory = finiteNumber(
    (options.getDeviceMemoryGB ?? defaultMemory)(),
  );
  const memoryUnmet: DeviceNeed[] = [];
  if (reportedMemory !== null) {
    if (reportedMemory < memoryNeed.effectiveMinimumGB)
      memoryUnmet.push("_needMemoryGB");
  } else if (rawOS === "Windows") {
    memoryUnmet.push("_needMemoryGB");
    memoryNeed.unavailableApiRemedyKey = "EE_needBrowserSupportOfMemoryAPI";
  }
  const memory = makeRequirement({
    value: reportedMemory === null ? unknown<number>() : known(reportedMemory),
    need: memoryNeed,
    requiredBool: memoryNeed.requestedGB > 0,
    unmetNeeds: memoryUnmet,
  });
  completedRequirements.memory = memory;

  const soundRequirement = getSoundOutputSelectabilityRequirement(
    reader,
    (options.browserHasSoundOutputSelectionSupport ?? defaultSoundSupport)(),
  );
  const soundOutputSelectability = makeRequirement({
    value: known(soundRequirement.supportedBool),
    need: { demandedBool: soundRequirement.demandedBool },
    requiredBool: soundRequirement.demandedBool,
    unmetNeeds:
      soundRequirement.demandedBool && !soundRequirement.supportedBool
        ? ["_needSoundOutputSelectability"]
        : [],
  });
  completedRequirements.soundOutputSelectability = soundOutputSelectability;

  const colorNeeds = readScreenColorNeeds(reader);
  const anyColorNeed =
    colorNeeds.needsWideGamut ||
    colorNeeds.needsFloat16 ||
    colorNeeds.needsColorManagement;
  const colorCapabilities = anyColorNeed
    ? getCachedScreenColorCapabilities(rc, options.getScreenColorCapabilities)
    : null;
  const screenColorSpace = makeRequirement({
    value: colorCapabilities
      ? known(colorCapabilities)
      : unknown<ScreenColorCapabilities>(),
    need: {
      colorSpace: colorNeeds.needsWideGamut ? "display-p3" : "srgb",
    },
    requiredBool: colorNeeds.needsWideGamut,
    unmetNeeds:
      colorNeeds.needsWideGamut &&
      !(
        colorCapabilities?.displayP3Gamut && colorCapabilities.canvasP3Supported
      )
        ? [colorNeeds.colorSpaceName as DeviceNeed]
        : [],
  });
  const screenFloat16 = makeRequirement({
    value: colorCapabilities
      ? known(colorCapabilities)
      : unknown<ScreenColorCapabilities>(),
    need: { requestedBool: colorNeeds.needsFloat16 },
    requiredBool: colorNeeds.needsFloat16,
    unmetNeeds:
      colorNeeds.needsFloat16 && !colorCapabilities?.float16Supported
        ? [colorNeeds.float16Name as DeviceNeed]
        : [],
  });
  // _needColorManagementBool: the browser must honor ICC color profiles
  // (see ICC COLOR MANAGEMENT in screenColorRequirements.ts). Unmet only
  // when the test saw the profile ignored. When the test could not tell
  // (null), the computer is not rejected: this need is on by default for
  // every study, and an inconclusive test is no evidence against a browser.
  const colorManagement = makeRequirement({
    value: colorCapabilities
      ? known(colorCapabilities)
      : unknown<ScreenColorCapabilities>(),
    need: { requestedBool: colorNeeds.needsColorManagement },
    requiredBool: colorNeeds.needsColorManagement,
    unmetNeeds:
      colorNeeds.needsColorManagement &&
      colorCapabilities?.iccProfileHonoredBool === false
        ? ["_needColorManagementBool"]
        : [],
  });
  completedRequirements.colorManagement = colorManagement;
  completedRequirements.screenFloat16 = screenFloat16;
  completedRequirements.screenColorSpace = screenColorSpace;

  const webglNeed = parseNeedWebGL(
    first(readIfKnown(reader, "_needWebGL")) as string | number[] | undefined,
  );
  const webglCapabilities = getCachedWebGLCapabilities(
    rc,
    options.getWebGLCapabilities,
  );
  const webgl = makeRequirement({
    value: known(webglCapabilities),
    need: webglNeed,
    requiredBool: true,
    unmetNeeds: webGLMeetsNeed(webglCapabilities, webglNeed).ok
      ? []
      : ["_needWebGL"],
  });
  completedRequirements.webgl = webgl;

  const cameraNeed: CameraNeed = {
    calibrateDistanceBool: booleanArray(
      reader.read("calibrateDistanceBool", "__ALL_BLOCKS__"),
      false,
    ).some(Boolean),
    allowExternalBool: booleanValue(
      reader.read("_calibrateDistanceAllowExternalCameraBool"),
      false,
    ),
  };
  const cameraEvaluatedBool = options.cameraEvaluatedBool ?? false;
  const detectedCamera = cameraValue(rc);
  const camera = makeRequirement({
    value: cameraEvaluatedBool ? known(detectedCamera) : unknown<CameraValue>(),
    need: cameraNeed,
    requiredBool: cameraNeed.calibrateDistanceBool,
    evaluatedBool: cameraEvaluatedBool,
    unmetNeeds:
      cameraEvaluatedBool &&
      cameraNeed.calibrateDistanceBool &&
      detectedCamera.incorporation === "external" &&
      !cameraNeed.allowExternalBool
        ? ["_calibrateDistanceAllowExternalCameraBool"]
        : [],
  });
  completedRequirements.camera = camera;

  const screenResolution = evaluateScreenResolution(
    reader,
    (options.getScreen ?? defaultScreen)(),
  );
  completedRequirements.screenResolution = screenResolution;

  const headphoneKind = stringValue(
    reader.read("_needSoundOutput"),
    "speakerOrHeadphone",
  )
    .trim()
    .toLowerCase();
  const headphoneEvaluatedBool = options.headphoneCheckEvaluatedBool ?? false;
  const headphoneMeets = options.headphoneCheckMeetsRequirement ?? true;
  const headphoneCheck = makeRequirement({
    value: headphoneEvaluatedBool ? known(headphoneMeets) : unknown<boolean>(),
    need: { kind: headphoneKind },
    requiredBool:
      headphoneEvaluatedBool ||
      headphoneKind === "headphone" ||
      headphoneKind === "loudspeaker",
    evaluatedBool: headphoneEvaluatedBool,
    unmetNeeds:
      headphoneEvaluatedBool && !headphoneMeets ? ["_needSoundOutput"] : [],
  });

  completedRequirements.headphoneCheck = headphoneCheck;

  // CSV order is a legacy contract. In particular browser-version follows OS.
  const unmetNeeds = aggregateDeviceNeeds(completedRequirements);
  const proceed = unmetNeeds.length === 0;
  const promptRefresh =
    !proceed &&
    unmetNeeds.length > 0 &&
    unmetNeeds.every((need) => RECOVERABLE_SCREEN_NEEDS.has(need));

  return {
    requirements: {
      browser,
      operatingSystem,
      deviceType,
      screenResolution,
      processorCores,
      memory,
      soundOutputSelectability,
      screenColorSpace,
      screenFloat16,
      colorManagement,
      webgl,
      camera,
      headphoneCheck,
    },
    unmetNeeds,
    proceed,
    promptRefresh,
  };
};

export const evaluateDeviceRequirements = (
  reader: DeviceParameterReader,
  rc: DeviceEvaluationRC | null,
  options: DeviceEvaluationOptions = {},
): DeviceEvaluation => {
  const completedRequirements: CompletedDeviceRequirements = {};
  try {
    return evaluateDeviceRequirementsInner(
      reader,
      rc,
      options,
      completedRequirements,
    );
  } catch (error) {
    throw new DeviceEvaluationError(
      error,
      aggregateDeviceNeeds(completedRequirements),
    );
  }
};
