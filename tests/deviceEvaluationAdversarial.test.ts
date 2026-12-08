/**
 * Adversarial probes for the device-requirements rewrite. Each test asserts
 * desired behavior and is expected RED against the current implementation
 * unless a fix has landed.
 *
 * @jest-environment jsdom
 */
import { evaluateDeviceRequirements } from "../components/deviceEvaluation";

const neutralRows = (): Record<string, unknown> => ({
  _needBrowser: ["all"],
  _needBrowserVersionMinimum: [0],
  _needOperatingSystem: ["all"],
  _needDeviceType: ["desktop"],
  _needProcessorCoresMinimum: [0],
  _needMemoryGB: [0],
  _needSoundOutput: ["speakerOrHeadphone"],
  _calibrateDistanceAllowExternalCameraBool: [false],
  _screenColorSpace: ["srgb"],
  _screenFloat16Bool: [false],
  _needWebGL: ["2,8192,16384"],
  block: [1],
  calibrateDistanceBool: [false],
  conditionEnabledBool: [true],
  conditionTrials: [3],
  needTargetAsSmallAsDeg: [1],
  needScreenWidthDeg: [0],
  needScreenHeightDeg: [0],
  needSoundOutput: [""],
  needSoundOutputKind: [""],
  targetMinPhysicalPx: [8],
});

interface Fixture {
  rows?: Record<string, unknown>;
  blocks?: Record<number, Record<string, unknown>>;
  blockCount?: number;
}

const mkReader = (fixture: Fixture = {}) => {
  const base = { ...neutralRows(), ...(fixture.rows ?? {}) };
  const blockCount = fixture.blockCount ?? 1;
  return {
    _blockCount: blockCount,
    read: (name: string, key?: number | string): unknown => {
      if (typeof key === "string" && /^\d+_\d+$/.test(key)) {
        const [block, condition] = key.split("_").map(Number);
        const rows = { ...base, ...(fixture.blocks?.[block] ?? {}) };
        const value = rows[name];
        return Array.isArray(value) ? value[condition - 1] : value;
      }
      if (typeof key === "number") {
        const value = { ...base, ...(fixture.blocks?.[key] ?? {}) }[name];
        return Array.isArray(value)
          ? value
          : value === undefined
          ? [""]
          : [value];
      }
      if (name === "block") {
        return (
          fixture.rows?.block ??
          Object.keys(fixture.blocks ?? { 1: {} }).map(Number)
        );
      }
      const value = base[name];
      return Array.isArray(value) ? value : [value];
    },
  };
};

const mkRc = (overrides: Record<string, unknown> = {}): any => ({
  browser: { value: "Chrome" },
  browserVersion: { value: "120.9" },
  systemFamily: { value: "macOS" },
  concurrency: { value: 8 },
  ...overrides,
});

const options = (overrides: Record<string, unknown> = {}) => ({
  getDeviceType: () => "desktop",
  getScreen: () => ({ widthPx: 1280, heightPx: 720, devicePixelRatio: 1 }),
  getDeviceMemoryGB: () => 8,
  getWebGLCapabilities: () => ({
    supported: true,
    version: 2,
    glslVersion: "",
    vendor: "",
    renderer: "",
    unmaskedVendor: "",
    unmaskedRenderer: "",
    textureSize: 16384,
    portSize: 32767,
    webgpuAPI: false,
  }),
  getScreenColorCapabilities: () => ({
    displayP3Gamut: true,
    canvasP3Supported: true,
    float16Supported: true,
  }),
  browserHasSoundOutputSelectionSupport: () => true,
  ...overrides,
});

const evaluate = (fixture: Fixture = {}, rc = mkRc(), opts = {}) =>
  evaluateDeviceRequirements(mkReader(fixture), rc, options(opts));

test("a mixed include/exclude browser list does not silently drop its exclusions", () => {
  const evaluation = evaluate(
    {
      rows: { _needBrowser: ["Chrome,notFirefox"] },
    },
    mkRc({ browser: { value: "Firefox" } }),
  );
  expect(evaluation.requirements.browser.unmetNeeds).toContain("_needBrowser");
});

test("a mixed include/exclude OS list does not silently drop its exclusions", () => {
  const evaluation = evaluate(
    {
      rows: { _needOperatingSystem: ["macOS,notWindows"] },
    },
    mkRc({ systemFamily: { value: "Windows" } }),
  );
  expect(evaluation.requirements.operatingSystem.unmetNeeds).toContain(
    "_needOperatingSystem",
  );
});

test("an unknown OS does not pass a positive OS requirement that lists all known OSes", () => {
  // Unknown is not one of the named compatible systems, so it must reject.
  const evaluation = evaluate(
    { rows: { _needOperatingSystem: ["macOS,Windows"] } },
    mkRc({ systemFamily: { value: "" } }),
  );
  expect(evaluation.requirements.operatingSystem.unmetNeeds).toContain(
    "_needOperatingSystem",
  );
});

test("a per-block headphone demand is enforced when the check has run and failed", () => {
  const evaluation = evaluate(
    {
      rows: { _needSoundOutput: ["speakerOrHeadphone"] },
      blocks: { 1: { needSoundOutput: ["headphone"] } },
    },
    mkRc(),
    {
      headphoneCheckEvaluatedBool: true,
      headphoneCheckMeetsRequirement: false,
    },
  );
  expect(evaluation.requirements.headphoneCheck.requiredBool).toBe(true);
  expect(evaluation.unmetNeeds).toContain("_needSoundOutput");
});

test("camera incorporation is only a requirement when the study demands distance calibration (legacy behavior, kept GREEN)", () => {
  // Legacy code only checks cameraIncorporation when calibrateDistanceBool is
  // true somewhere. An external camera with distance calibration off is not a
  // rejection; this pins that boundary rather than changing it.
  const evaluation = evaluate(
    {
      rows: {
        calibrateDistanceBool: [false],
        _calibrateDistanceAllowExternalCameraBool: [false],
      },
    },
    mkRc({
      cameraData: [
        {
          value: { cameraIncorporation: "external", selectedCameraName: "USB" },
        },
      ],
    }),
    { cameraEvaluatedBool: true },
  );
  expect(evaluation.requirements.camera.requiredBool).toBe(false);
  expect(evaluation.requirements.camera.unmetNeeds).toEqual([]);
});

test("the OS requirement matches macOS against the Mac alias used by platform detectors", () => {
  const evaluation = evaluate(
    { rows: { _needOperatingSystem: ["macOS"] } },
    mkRc({ systemFamily: { value: "Mac" } }),
  );
  expect(evaluation.requirements.operatingSystem.unmetNeeds).toEqual([]);
});

test("screen geometry uses each active condition's own targetMinPhysicalPx, not the first row's", () => {
  // Legacy read targetMinPhysicalPx per condition (i + "_" + (j + 1)). The
  // rewrite addresses labels as block_conditionIndex, which only matches when
  // active conditions are a prefix; here condition 2 is active and differs.
  const reader = mkReader({
    rows: {
      conditionEnabledBool: [true, true],
      conditionTrials: [3, 3],
      needTargetAsSmallAsDeg: [1, 1],
      needScreenWidthDeg: [10, 10],
      targetMinPhysicalPx: [8, 32],
    },
  });
  const reads: string[] = [];
  const read = reader.read;
  (reader as any).read = (name: string, ...args: unknown[]) => {
    if (name === "targetMinPhysicalPx") reads.push(String(args[0]));
    return read(name, ...args);
  };
  const evaluation = evaluateDeviceRequirements(reader, mkRc(), options());
  // Per-condition reads: 1_1 then 1_2. A shifted label would read 1_1 twice.
  expect(reads).toEqual(["1_1", "1_2"]);
  // 8 px and 32 px conditions produce 81 and 321; the max is enforced.
  expect(evaluation.requirements.screenResolution.need.minWidthPx).toBe(321);
});

test("a fully-disabled final block with a huge requirement cannot be the only geometry input", () => {
  const evaluation = evaluate({
    blockCount: 2,
    rows: { block: [1, 2] },
    blocks: {
      1: {
        conditionEnabledBool: [true],
        conditionTrials: [3],
        needTargetAsSmallAsDeg: [1],
        needScreenWidthDeg: [10],
        targetMinPhysicalPx: [8],
      },
      2: {
        conditionEnabledBool: [false],
        conditionTrials: [0],
        needTargetAsSmallAsDeg: [1],
        needScreenWidthDeg: [90],
        targetMinPhysicalPx: [8],
      },
    },
  });
  expect(evaluation.requirements.screenResolution.need.minWidthPx).toBe(81);
  expect(evaluation.requirements.screenResolution.compatibleBool).toBe(true);
});

test("needs published on an evaluation error exclude the requirement whose own read threw", () => {
  const reader = mkReader({
    rows: { _needProcessorCoresMinimum: [99] },
  });
  const read = reader.read;
  (reader as any).read = (name: string, ...args: unknown[]) => {
    if (name === "targetMinPhysicalPx") throw new Error("boom");
    return read(name, ...args);
  };
  let error: any;
  try {
    evaluateDeviceRequirements(reader, mkRc(), options());
  } catch (e) {
    error = e;
  }
  expect(error).toBeDefined();
  expect(error.unmetNeeds).toEqual(["_needProcessorCoresMinimum"]);
  expect(error.originalError.message).toBe("boom");
});

test("a changed WebGL need reuses cached capabilities but re-reads the need every call", () => {
  const rc = mkRc();
  const probe = jest.fn(options().getWebGLCapabilities);
  evaluate({}, rc, { getWebGLCapabilities: probe });
  evaluate({ rows: { _needWebGL: ["3,32768,65536"] } }, rc, {
    getWebGLCapabilities: probe,
  });
  expect(probe).toHaveBeenCalledTimes(1);
  expect(rc._eeWebglCapabilities).toBeDefined();
});

test("an undefined RC browser label does not crash and stays unknown", () => {
  const evaluation = evaluate({}, { browser: undefined });
  expect(evaluation.requirements.browser.value.kind).toBe("unknown");
  expect(evaluation.proceed).toBe(true); // _needBrowser=all accepts unknown
});

test("an empty browser requirement list falls back to the glossary default instead of rejecting everything", () => {
  const evaluation = evaluate(
    { rows: { _needBrowser: [""] } },
    mkRc({ browser: { value: "Safari" } }),
  );
  expect(evaluation.requirements.browser.need.candidates).toEqual([
    "Chrome",
    "Edge",
  ]);
  expect(evaluation.unmetNeeds).toContain("_needBrowser");
});

test("a non-numeric screen dimension does not crash geometry", () => {
  const evaluation = evaluate({ rows: { needScreenWidthDeg: [10] } }, mkRc(), {
    getScreen: () => ({ widthPx: NaN, heightPx: 720, devicePixelRatio: 1 }),
  });
  // NaN < min is false, so geometry cannot pass; it must fail closed, not pass.
  expect(evaluation.requirements.screenResolution.compatibleBool).toBe(false);
});
