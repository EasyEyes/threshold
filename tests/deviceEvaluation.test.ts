/**
 * Target contract for the single device-requirements evaluation.
 *
 * @jest-environment jsdom
 */
import {
  DEVICE_NEEDS,
  evaluateDeviceRequirements,
  type DeviceEvaluationOptions,
  type DeviceParameterReader,
  type DeviceNeed,
  type ScreenColorCapabilities,
} from "../components/deviceEvaluation";
import type { WebGLCapabilities } from "../components/webglRequirements";

type Rows = Record<string, unknown>;
interface ReaderFixture {
  rows?: Rows;
  blocks?: Record<number, Rows>;
  conditions?: Record<string, unknown>;
  blockCount?: number;
}

const neutralRows = (): Rows => ({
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
  targetMinPhysicalPx: 8,
});

const mkReader = (fixture: ReaderFixture = {}): DeviceParameterReader => {
  const base = { ...neutralRows(), ...(fixture.rows ?? {}) };
  const blockCount = fixture.blockCount ?? 1;
  return {
    _blockCount: blockCount,
    read: (name: string, key?: number | string): unknown => {
      if (typeof key === "string" && /^\d+_\d+$/.test(key)) {
        const block = Number(key.split("_")[0]);
        const blockRows = { ...base, ...(fixture.blocks?.[block] ?? {}) };
        if (key in (fixture.conditions ?? {})) {
          const conditionRows = fixture.conditions?.[key] as Rows;
          if (name in conditionRows) return conditionRows[name];
        }
        const value = blockRows[name];
        return Array.isArray(value) ? value[0] : value;
      }
      if (typeof key === "number") {
        const value = { ...base, ...(fixture.blocks?.[key] ?? {}) }[name];
        return value ?? [""];
      }
      if (name === "block" && key === "__ALL_BLOCKS__") {
        return (
          fixture.rows?.block ??
          Object.keys(fixture.blocks ?? { 1: {} }).map(Number)
        );
      }
      return base[name] ?? [""];
    },
  };
};

const capableWebGL = (): WebGLCapabilities => ({
  supported: true,
  version: 2,
  glslVersion: "GLSL ES 3.0",
  vendor: "test",
  renderer: "test",
  unmaskedVendor: "test",
  unmaskedRenderer: "test",
  textureSize: 16384,
  portSize: 32767,
  webgpuAPI: false,
});

const capableColor = (): ScreenColorCapabilities => ({
  displayP3Gamut: true,
  canvasP3Supported: true,
  float16Supported: true,
  iccProfileHonoredBool: true,
  canvasColorConvertedBool: true,
});

const mkRc = (overrides: Rows = {}): any => ({
  browser: { value: "Chrome" },
  browserVersion: { value: "120.9" },
  systemFamily: { value: "macOS" },
  concurrency: { value: 8 },
  ...overrides,
});

const mkOptions = (
  overrides: Partial<DeviceEvaluationOptions> = {},
): DeviceEvaluationOptions => ({
  getDeviceType: () => "desktop",
  getScreen: () => ({ widthPx: 1280, heightPx: 720, devicePixelRatio: 1 }),
  getDeviceMemoryGB: () => 8,
  getWebGLCapabilities: capableWebGL,
  getScreenColorCapabilities: capableColor,
  browserHasSoundOutputSelectionSupport: () => true,
  ...overrides,
});

const evaluate = (
  fixture: ReaderFixture = {},
  rc: any = mkRc(),
  options: Partial<DeviceEvaluationOptions> = {},
) => evaluateDeviceRequirements(mkReader(fixture), rc, mkOptions(options));

const expectRequirementInvariant = (
  evaluation: ReturnType<typeof evaluate>,
) => {
  for (const requirement of Object.values(evaluation.requirements)) {
    if (requirement.evaluatedBool) {
      expect(requirement.compatibleBool).toBe(
        requirement.unmetNeeds.length === 0,
      );
    }
  }
  expect(evaluation.proceed).toBe(evaluation.unmetNeeds.length === 0);
};

test("a compatible default evaluation carries values, needs, provenance, and pending assisted checks", () => {
  const evaluation = evaluate();

  expect(evaluation.proceed).toBe(true);
  expect(evaluation.unmetNeeds).toEqual([]);
  expect(evaluation.promptRefresh).toBe(false);
  expect(evaluation.requirements.browser.value).toEqual({
    kind: "known",
    value: {
      rawName: "Chrome",
      rawVersion: "120.9",
      normalizedName: "Chrome",
      majorVersion: 120,
    },
  });
  expect(evaluation.requirements.screenResolution.need).toMatchObject({
    minWidthPx: 0,
    minHeightPx: 0,
  });
  expect(evaluation.requirements.processorCores.value).toEqual({
    kind: "known",
    value: 8,
  });
  expect(evaluation.requirements.camera.evaluatedBool).toBe(false);
  expect(evaluation.requirements.camera.value.kind).toBe("unknown");
  expect(evaluation.requirements.headphoneCheck.evaluatedBool).toBe(false);
  expectRequirementInvariant(evaluation);
});

test("DEVICE_NEEDS is the complete active legacy result-token inventory", () => {
  expect([...DEVICE_NEEDS].sort()).toEqual(
    [
      "_calibrateDistanceAllowExternalCameraBool",
      "_needBrowser",
      "_needBrowserVersionMinimum",
      "_needColorFloat16Bool",
      "_needColorManagementBool",
      "_needColorSpace",
      "_needDeviceType",
      "_needMemoryGB",
      "_needOperatingSystem",
      "_needProcessorCoresMinimum",
      "_needScreenHeightDeg",
      "_needScreenWidthDeg",
      "_needSoundOutput",
      "_needSoundOutputSelectability",
      "_needWebGL",
      "_screenColorSpace",
      "_screenFloat16Bool",
    ].sort(),
  );
});

test.each([
  ["Chrome", "Chrome Mobile", true],
  ["Chrome Mobile", "Chrome Mobile", true],
  ["Chrome Mobile", "Chrome", false],
  ["notChrome", "Chrome Mobile", false],
  ["notChrome Mobile", "Chrome Mobile", false],
  ["notChrome Mobile", "Chrome", true],
  ["notMicrosoft Edge", "Microsoft Edge", false],
  ["notMicrosoft Edge", "Chrome", true],
])(
  "browser requirement %s with %s has compatibleBool=%s",
  (need, detected, expected) => {
    const evaluation = evaluate(
      { rows: { _needBrowser: [need] } },
      mkRc({ browser: { value: detected } }),
    );
    expect(evaluation.requirements.browser.compatibleBool).toBe(expected);
    expect(evaluation.requirements.browser.value.kind).toBe("known");
    if (evaluation.requirements.browser.value.kind === "known") {
      expect(evaluation.requirements.browser.value.value.rawName).toBe(
        detected,
      );
    }
  },
);

test("integer browser minimums use one major-version comparison", () => {
  expect(
    evaluate({
      rows: { _needBrowser: ["Chrome"], _needBrowserVersionMinimum: [120] },
    }).requirements.browser.compatibleBool,
  ).toBe(true);
  expect(
    evaluate({
      rows: { _needBrowser: ["Chrome"], _needBrowserVersionMinimum: [121] },
    }).requirements.browser.unmetNeeds,
  ).toEqual(["_needBrowserVersionMinimum"]);
});

test("a fractional minimum is out of contract and follows the same major-only parser", () => {
  const evaluation = evaluate({
    rows: { _needBrowser: ["Chrome"], _needBrowserVersionMinimum: [120.5] },
  });
  expect(evaluation.requirements.browser.compatibleBool).toBe(false);
  expect(evaluation.requirements.browser.unmetNeeds).toEqual([
    "_needBrowserVersionMinimum",
  ]);
});

test("an absent RC browser label stays unknown instead of borrowing a UA guess", () => {
  const evaluation = evaluate(
    { rows: { _needBrowser: ["Chrome"] } },
    mkRc({ browser: { value: "" } }),
    { detectBrowserName: () => "Chrome" },
  );
  expect(evaluation.requirements.browser.value.kind).toBe("unknown");
  expect(evaluation.requirements.browser.unmetNeeds).toEqual(["_needBrowser"]);
});

test.each([
  ["Chrome", "", false],
  ["notChrome", "", true],
  ["all", "", true],
  ["Chrome", "Unknown", false],
  ["notChrome", "Unknown", true],
])("unknown browser policy %s / %s => %s", (need, detected, expected) => {
  const evaluation = evaluate(
    { rows: { _needBrowser: [need] } },
    mkRc({ browser: { value: detected } }),
  );
  expect(evaluation.requirements.browser.value.kind).toBe("unknown");
  expect(evaluation.requirements.browser.compatibleBool).toBe(expected);
});

test.each([
  ["macOS", "", false],
  ["notmacOS", "", true],
  ["all", "", true],
])("unknown OS policy %s => %s", (need, detected, expected) => {
  const evaluation = evaluate(
    { rows: { _needOperatingSystem: [need] } },
    mkRc({ systemFamily: { value: detected } }),
  );
  expect(evaluation.requirements.operatingSystem.value.kind).toBe("unknown");
  expect(evaluation.requirements.operatingSystem.compatibleBool).toBe(expected);
});

test("device-type all remains unimplemented and rejects rather than gaining support", () => {
  const evaluation = evaluate({ rows: { _needDeviceType: ["all"] } });
  expect(evaluation.requirements.deviceType.compatibleBool).toBe(false);
  expect(evaluation.requirements.deviceType.unmetNeeds).toEqual([
    "_needDeviceType",
  ]);
});

test("positive, estimated, zero-estimated, and unknown core values remain distinct", () => {
  const reported = evaluate();
  expect(reported.requirements.processorCores.value).toEqual({
    kind: "known",
    value: 8,
  });

  const estimated = evaluate(
    { rows: { _needProcessorCoresMinimum: [2] } },
    mkRc({ concurrency: { value: 0 }, computeRandomMHz: { value: 1 } }),
  );
  expect(estimated.requirements.processorCores.value).toEqual({
    kind: "estimated",
    value: 2,
  });
  expect(estimated.proceed).toBe(true);

  const zero = evaluate(
    { rows: { _needProcessorCoresMinimum: [2] } },
    mkRc({ concurrency: { value: 0 }, computeRandomMHz: { value: 0.2 } }),
  );
  expect(zero.requirements.processorCores.value).toEqual({
    kind: "estimated",
    value: 0,
  });
  expect(zero.proceed).toBe(false);

  const unknown = evaluate(
    { rows: { _needProcessorCoresMinimum: [2] } },
    mkRc({ concurrency: { value: 0 }, computeRandomMHz: { value: 0 } }),
  );
  expect(unknown.requirements.processorCores.value.kind).toBe("unknown");
  expect(unknown.requirements.processorCores.unmetNeeds).toEqual([
    "_needProcessorCoresMinimum",
  ]);

  expect(
    evaluate(
      { rows: { _needProcessorCoresMinimum: [0] } },
      mkRc({ concurrency: { value: 0 }, computeRandomMHz: { value: 0 } }),
    ).requirements.processorCores.compatibleBool,
  ).toBe(true);
});

test.each([
  ["Windows", 8, 8, true],
  ["Windows", 8, 7.9, false],
  ["macOS", 8, 8, true],
  ["ChromeOS", 8, 4, true],
  ["ChromeOS", 8, 3.9, false],
  ["Linux", 8, 4, true],
  ["", 8, 8, true],
  ["", 8, 4, false],
])(
  "memory policy OS=%s need=%d actual=%d => %s",
  (os, need, actual, expected) => {
    const evaluation = evaluate(
      { rows: { _needMemoryGB: [need] } },
      mkRc({ systemFamily: { value: os } }),
      { getDeviceMemoryGB: () => actual },
    );
    expect(evaluation.requirements.memory.need.requestedGB).toBe(need);
    expect(evaluation.requirements.memory.compatibleBool).toBe(expected);
  },
);

test("memory requirement is halved outside Windows/macOS and conservative for unknown OS", () => {
  expect(
    evaluate(
      { rows: { _needMemoryGB: [8] } },
      mkRc({ systemFamily: { value: "ChromeOS" } }),
      { getDeviceMemoryGB: () => 4 },
    ).requirements.memory.need.effectiveMinimumGB,
  ).toBe(4);
  expect(
    evaluate(
      { rows: { _needMemoryGB: [8] } },
      mkRc({ systemFamily: { value: "" } }),
      { getDeviceMemoryGB: () => 4 },
    ).requirements.memory.need.effectiveMinimumGB,
  ).toBe(8);
});

test("unavailable memory rejects only Windows and carries the existing browser remedy", () => {
  const windows = evaluate(
    { rows: { _needMemoryGB: [8] } },
    mkRc({ systemFamily: { value: "Windows" } }),
    { getDeviceMemoryGB: () => undefined },
  );
  expect(windows.requirements.memory.value.kind).toBe("unknown");
  expect(windows.requirements.memory.compatibleBool).toBe(false);
  expect(windows.requirements.memory.need.unavailableApiRemedyKey).toBe(
    "EE_needBrowserSupportOfMemoryAPI",
  );

  const mac = evaluate(
    { rows: { _needMemoryGB: [8] } },
    mkRc({ systemFamily: { value: "macOS" } }),
    { getDeviceMemoryGB: () => undefined },
  );
  expect(mac.requirements.memory.compatibleBool).toBe(true);
  expect(mac.requirements.memory.unmetNeeds).toEqual([]);
});

test("sound-output selectability fails only when demanded and unsupported", () => {
  const supported = evaluate(
    { rows: { _needSoundOutput: ["headphone"] } },
    mkRc(),
    { browserHasSoundOutputSelectionSupport: () => true },
  );
  expect(supported.requirements.soundOutputSelectability.requiredBool).toBe(
    true,
  );
  expect(supported.requirements.soundOutputSelectability.compatibleBool).toBe(
    true,
  );

  const unsupported = evaluate(
    { rows: { _needSoundOutput: ["headphone"] } },
    mkRc(),
    { browserHasSoundOutputSelectionSupport: () => false },
  );
  expect(unsupported.requirements.soundOutputSelectability.unmetNeeds).toEqual([
    "_needSoundOutputSelectability",
  ]);
});

test("screen geometry carries derived minima and accepts the exact boundary", () => {
  const fixture: ReaderFixture = {
    rows: {
      needTargetAsSmallAsDeg: [1],
      needScreenWidthDeg: [10],
      needScreenHeightDeg: [5],
      targetMinPhysicalPx: 8,
    },
  };
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const minWidthPx = Math.ceil(
    (8 * Math.tan(radians(10 / 2))) / Math.tan(radians(1 / 2)),
  );
  const minHeightPx = Math.ceil(
    (8 * Math.tan(radians(5 / 2))) / Math.tan(radians(1 / 2)),
  );
  const evaluation = evaluate(fixture, mkRc(), {
    getScreen: () => ({
      widthPx: minWidthPx,
      heightPx: minHeightPx,
      devicePixelRatio: 1,
    }),
  });
  expect(evaluation.requirements.screenResolution.need).toMatchObject({
    minWidthPx,
    minHeightPx,
  });
  expect(evaluation.requirements.screenResolution.compatibleBool).toBe(true);
  expect(evaluation.promptRefresh).toBe(false);

  const below = evaluate(fixture, mkRc(), {
    getScreen: () => ({
      widthPx: minWidthPx - 1,
      heightPx: minHeightPx - 1,
      devicePixelRatio: 1,
    }),
  });
  expect(below.unmetNeeds).toEqual([
    "_needScreenWidthDeg",
    "_needScreenHeightDeg",
  ]);
  expect(below.promptRefresh).toBe(true);
});

test("screen geometry ignores disabled conditions and blocks but includes the last active block", () => {
  const fixture: ReaderFixture = {
    blockCount: 3,
    rows: { block: [1, 2, 3] },
    blocks: {
      1: {
        conditionEnabledBool: [true, false],
        conditionTrials: [3, 3],
        needTargetAsSmallAsDeg: [1, 1],
        needScreenWidthDeg: [1, 40],
        needScreenHeightDeg: [1, 40],
        targetMinPhysicalPx: 8,
      },
      2: {
        conditionEnabledBool: [false],
        conditionTrials: [3],
        needTargetAsSmallAsDeg: [1],
        needScreenWidthDeg: [50],
        needScreenHeightDeg: [50],
        targetMinPhysicalPx: 8,
      },
      3: {
        conditionEnabledBool: [true],
        conditionTrials: [3],
        needTargetAsSmallAsDeg: [1],
        needScreenWidthDeg: [10],
        needScreenHeightDeg: [5],
        targetMinPhysicalPx: 8,
      },
    },
  };
  const evaluation = evaluate(fixture);
  expect(evaluation.requirements.screenResolution.need.minWidthPx).toBe(81);
  expect(evaluation.requirements.screenResolution.need.minHeightPx).toBe(41);
});

test("screen-color capabilities are probed only when required and cached across changed requirements", () => {
  const rc = mkRc();
  const probe = jest.fn(capableColor);
  const first = evaluate({}, rc, { getScreenColorCapabilities: probe });
  expect(first.requirements.screenColorSpace.value.kind).toBe("unknown");
  expect(probe).not.toHaveBeenCalled();

  evaluate({ rows: { _screenColorSpace: ["display-p3"] } }, rc, {
    getScreenColorCapabilities: probe,
  });
  expect(probe).toHaveBeenCalledTimes(1);
  const p3 = evaluate({ rows: { _screenColorSpace: ["display-p3"] } }, rc, {
    getScreenColorCapabilities: probe,
  });
  expect(p3.requirements.screenColorSpace.compatibleBool).toBe(true);
  const float16 = evaluate({ rows: { _screenFloat16Bool: [true] } }, rc, {
    getScreenColorCapabilities: probe,
  });
  expect(float16.requirements.screenFloat16.compatibleBool).toBe(true);
  expect(probe).toHaveBeenCalledTimes(1);
});

test("WebGL needs are re-read against cached capabilities", () => {
  const rc = mkRc();
  const probe = jest.fn(capableWebGL);
  const first = evaluate({}, rc, { getWebGLCapabilities: probe });
  expect(first.requirements.webgl.compatibleBool).toBe(true);
  const second = evaluate({ rows: { _needWebGL: ["2,20000,40000"] } }, rc, {
    getWebGLCapabilities: probe,
  });
  expect(second.requirements.webgl.unmetNeeds).toEqual(["_needWebGL"]);
  expect(second.requirements.webgl.need).toEqual({
    version: 2,
    textureSize: 20000,
    portSize: 40000,
  });
  expect(probe).toHaveBeenCalledTimes(1);
});

test("camera and headphone outcomes are pending initially and enforced only when supplied", () => {
  const pending = evaluate({
    rows: {
      calibrateDistanceBool: [true],
      _needSoundOutput: ["headphone"],
    },
  });
  expect(pending.proceed).toBe(true);
  expect(pending.requirements.camera.evaluatedBool).toBe(false);
  expect(pending.requirements.headphoneCheck.evaluatedBool).toBe(false);

  const failed = evaluate(
    {
      rows: {
        calibrateDistanceBool: [true],
        _calibrateDistanceAllowExternalCameraBool: [false],
      },
    },
    mkRc({
      cameraData: [
        {
          value: {
            cameraIncorporation: "external",
            selectedCameraName: "USB camera",
          },
        },
      ],
    }),
    {
      cameraEvaluatedBool: true,
      headphoneCheckEvaluatedBool: true,
      headphoneCheckMeetsRequirement: false,
    },
  );
  expect(failed.requirements.camera.unmetNeeds).toEqual([
    "_calibrateDistanceAllowExternalCameraBool",
  ]);
  expect(failed.requirements.headphoneCheck.unmetNeeds).toEqual([
    "_needSoundOutput",
  ]);
  expect(failed.proceed).toBe(false);
});

test("aggregate needs preserve legacy order and promptRefresh requires screen-only failures", () => {
  const allFailed = evaluate(
    {
      rows: {
        _needBrowser: ["Chrome"],
        _needBrowserVersionMinimum: [120],
        _needOperatingSystem: ["macOS"],
        _needDeviceType: ["desktop"],
        _needProcessorCoresMinimum: [8],
        _needMemoryGB: [16],
        _needSoundOutput: ["headphone"],
        calibrateDistanceBool: [true],
        _calibrateDistanceAllowExternalCameraBool: [false],
        _screenColorSpace: ["display-p3"],
        _screenFloat16Bool: [true],
        needTargetAsSmallAsDeg: [1],
        needScreenWidthDeg: [10],
        needScreenHeightDeg: [5],
        targetMinPhysicalPx: 8,
      },
    },
    mkRc({
      browser: { value: "Safari" },
      browserVersion: { value: "100" },
      systemFamily: { value: "Windows" },
      concurrency: { value: 2 },
      cameraData: [{ value: { cameraIncorporation: "external" } }],
    }),
    {
      getDeviceType: () => "mobile",
      getScreen: () => ({ widthPx: 0, heightPx: 0, devicePixelRatio: 1 }),
      getDeviceMemoryGB: () => 4,
      browserHasSoundOutputSelectionSupport: () => false,
      getScreenColorCapabilities: () => ({
        displayP3Gamut: false,
        canvasP3Supported: false,
        float16Supported: false,
        iccProfileHonoredBool: false,
        canvasColorConvertedBool: false,
      }),
      getWebGLCapabilities: () => ({
        ...capableWebGL(),
        supported: false,
        version: null,
        textureSize: null,
        portSize: null,
      }),
      cameraEvaluatedBool: true,
      headphoneCheckEvaluatedBool: true,
      headphoneCheckMeetsRequirement: false,
    },
  );
  const expected: DeviceNeed[] = [
    "_needBrowser",
    "_needOperatingSystem",
    "_needBrowserVersionMinimum",
    "_needDeviceType",
    "_needProcessorCoresMinimum",
    "_needSoundOutputSelectability",
    "_needMemoryGB",
    "_calibrateDistanceAllowExternalCameraBool",
    "_needScreenWidthDeg",
    "_needScreenHeightDeg",
    "_screenColorSpace",
    "_screenFloat16Bool",
    "_needWebGL",
    "_needSoundOutput",
  ];
  expect(allFailed.unmetNeeds).toEqual(expected);
  expect(allFailed.promptRefresh).toBe(false);
  expectRequirementInvariant(allFailed);
});

// The two color needs that began as _screen* have _need* names now, and
// there is a third, _needColorManagementBool. See NAMES in
// components/screenColorRequirements.ts.
describe("color needs under their _need* names", () => {
  const incapableColor = (): ScreenColorCapabilities => ({
    displayP3Gamut: false,
    canvasP3Supported: false,
    float16Supported: false,
    iccProfileHonoredBool: false,
    canvasColorConvertedBool: false,
  });
  const incapable = { getScreenColorCapabilities: incapableColor };

  test("an unmet need is reported under the new name when the table uses it", () => {
    const evaluation = evaluate(
      {
        rows: {
          _needColorSpace: ["display-p3"],
          _needColorFloat16Bool: [true],
        },
      },
      mkRc(),
      incapable,
    );
    expect(evaluation.unmetNeeds).toEqual([
      "_needColorSpace",
      "_needColorFloat16Bool",
    ]);
    expect(evaluation.requirements.screenColorSpace.need.colorSpace).toBe(
      "display-p3",
    );
    expectRequirementInvariant(evaluation);
  });

  test("the old names still work, and are reported as the old names", () => {
    const evaluation = evaluate(
      {
        rows: {
          _screenColorSpace: ["display-p3"],
          _screenFloat16Bool: [true],
        },
      },
      mkRc(),
      incapable,
    );
    expect(evaluation.unmetNeeds).toEqual([
      "_screenColorSpace",
      "_screenFloat16Bool",
    ]);
  });

  test("a default under the new name does not cancel a request under the old", () => {
    // A Glossary that knows both names supplies the default for the one the
    // table leaves out.
    const evaluation = evaluate(
      {
        rows: {
          _needColorSpace: ["srgb"],
          _screenColorSpace: ["display-p3"],
          _needColorFloat16Bool: [false],
          _screenFloat16Bool: [true],
        },
      },
      mkRc(),
      incapable,
    );
    expect(evaluation.unmetNeeds).toEqual([
      "_screenColorSpace",
      "_screenFloat16Bool",
    ]);
  });

  test("the new names are met by a capable browser", () => {
    const evaluation = evaluate({
      rows: { _needColorSpace: ["display-p3"], _needColorFloat16Bool: [true] },
    });
    expect(evaluation.proceed).toBe(true);
    expect(evaluation.requirements.screenColorSpace.requiredBool).toBe(true);
    expect(evaluation.requirements.screenFloat16.requiredBool).toBe(true);
  });

  test("_needColorManagementBool rejects a browser that ignores ICC profiles", () => {
    const evaluation = evaluate(
      { rows: { _needColorManagementBool: [true] } },
      mkRc(),
      {
        getScreenColorCapabilities: () => ({
          ...capableColor(),
          iccProfileHonoredBool: false,
        }),
      },
    );
    expect(evaluation.unmetNeeds).toEqual(["_needColorManagementBool"]);
    expect(evaluation.proceed).toBe(false);
    expect(evaluation.requirements.colorManagement.compatibleBool).toBe(false);
    expectRequirementInvariant(evaluation);
  });

  // The Glossary's test is the ICC one. Firefox 137 honors ICC profiles but
  // hands a Display-P3 WebGL canvas over unconverted: it must pass.
  test("_needColorManagementBool does not depend on canvas conversion", () => {
    const evaluation = evaluate(
      { rows: { _needColorManagementBool: [true] } },
      mkRc(),
      {
        getScreenColorCapabilities: () => ({
          ...capableColor(),
          canvasColorConvertedBool: false,
        }),
      },
    );
    expect(evaluation.unmetNeeds).toEqual([]);
    expect(evaluation.proceed).toBe(true);
  });

  // On by default for every study: an inconclusive test (a blocked image,
  // canvas noise from fingerprinting protection) must not reject anyone.
  test("_needColorManagementBool does not reject when the test could not tell", () => {
    const evaluation = evaluate(
      { rows: { _needColorManagementBool: [true] } },
      mkRc(),
      {
        getScreenColorCapabilities: () => ({
          ...capableColor(),
          iccProfileHonoredBool: null,
        }),
      },
    );
    expect(evaluation.unmetNeeds).toEqual([]);
    expect(evaluation.proceed).toBe(true);
    expectRequirementInvariant(evaluation);
  });

  test("_needColorManagementBool accepts a browser that does", () => {
    const evaluation = evaluate({
      rows: { _needColorManagementBool: [true] },
    });
    expect(evaluation.proceed).toBe(true);
    expect(evaluation.requirements.colorManagement.requiredBool).toBe(true);
    expect(evaluation.requirements.colorManagement.compatibleBool).toBe(true);
  });

  test("color management is not required, and not probed, unless asked for", () => {
    const probe = jest.fn(incapableColor);
    const evaluation = evaluate({}, mkRc(), {
      getScreenColorCapabilities: probe,
    });
    expect(evaluation.proceed).toBe(true);
    expect(evaluation.requirements.colorManagement.requiredBool).toBe(false);
    expect(probe).not.toHaveBeenCalled();
  });
});
