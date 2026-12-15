/**
 * checkSystemCompatibility / getCompatibilityRequirements: the failed-needs
 * list must be the CURRENT evaluation's result — returned to the caller,
 * deduplicated, and never an append-only session history. Before this
 * contract, needs accumulated in a module-global array (needsUnmet), so a
 * need that failed an earlier check stayed "unmet" forever, repeat checks
 * duplicated entries, and the incompatible exit read session history
 * instead of the latest verdict.
 *
 * @jest-environment jsdom
 */
jest.mock("../components/global", () => ({ status: { terminated: false } }));
jest.mock("../components/readPhrases", () => ({
  readi18nPhrases: (key: string) =>
    key === "EE_LanguageDirection" ? "ltr" : key,
}));
jest.mock("../parameters/glossaryRegistry", () => ({
  getGlossary: () => ({
    _calibrateSound1000HzBool: { name: "_calibrateSound1000HzBool" },
    _calibrateSoundAllHzBool: { name: "_calibrateSoundAllHzBool" },
  }),
}));
jest.mock("../components/compatibilityUI", () => ({
  ...jest.requireActual("../components/compatibilityUI"),
  getScreenColorPipelineNeeds: jest.fn(() => ({
    wideGamutOk: true,
    float16Ok: true,
    capabilities: {},
  })),
  summarizeKnownDeviceFacts: () => [],
}));
jest.mock("../components/webglRequirements", () => ({
  ...jest.requireActual("../components/webglRequirements"),
  getWebGLRequirements: jest.fn(),
  getWebGLCapabilities: jest.fn(),
}));
jest.mock("../components/screenColorRequirements", () => ({
  ...jest.requireActual("../components/screenColorRequirements"),
  getScreenColorCapabilities: jest.fn(),
}));
jest.mock("../components/performanceTests", () => ({
  measureFontRender: jest.fn(async () => 0),
  measureHeapAllocation: jest.fn(async () => 0),
}));
jest.mock("../components/soundOutput.ts", () => ({
  checkBrowserSoundOutputSelectionSupport: () => true,
  getSoundOutputSelectabilityRequirement: () => ({
    demandedBool: false,
    supportedBool: true,
  }),
}));
jest.mock("../components/externalServices.ts", () => ({
  isProlificExperiment: () => false,
}));
jest.mock("../components/deviceEvaluation", () => {
  const actual = jest.requireActual("../components/deviceEvaluation");
  return {
    ...actual,
    evaluateDeviceRequirements: jest.fn(actual.evaluateDeviceRequirements),
  };
});

import {
  checkSystemCompatibility,
  shouldRejectEarlyCompatibility,
} from "../components/compatibilityCheck";
import { evaluateDeviceRequirements } from "../components/deviceEvaluation";
import {
  getDeviceType,
  getScreenColorPipelineNeeds,
} from "../components/compatibilityUI";
import {
  measureFontRender,
  measureHeapAllocation,
} from "../components/performanceTests";
import {
  getWebGLRequirements,
  getWebGLCapabilities,
} from "../components/webglRequirements";
import { getScreenColorCapabilities } from "../components/screenColorRequirements";
// A running experiment loads the color pipeline, which registers the
// recorder the compatibility check uses for its color report.
import "../components/screenColorPipeline.js";

const { status } = require("../components/status");

// Test-only adapter for the legacy call-shaped boundary cases below. The
// implementation under test is exclusively the new authoritative evaluator.
const getCompatibilityRequirements = (
  reader: any,
  _language: string,
  _scientistPage: boolean,
  rc: any,
) => {
  const evaluation = evaluateDeviceRequirements(reader, rc);
  return { ...evaluation, deviceIsCompatibleBool: evaluation.proceed };
};

const baseRows = (): Record<string, string[]> => ({
  // Passing defaults: "all" ignores browser/OS restrictions; the device
  // type is whatever this environment reports.
  _needBrowser: ["all"],
  _needOperatingSystem: ["all"],
  _needDeviceType: [getDeviceType()],
});
const mkReader = (rows: Record<string, string[]>): any => ({
  read: (name: string) => ({ ...baseRows(), ...rows })[name] ?? [""],
});
const mkRc = (overrides: Record<string, unknown> = {}): any => ({
  language: { value: "en" },
  browser: { value: "Chrome" },
  browserVersion: { value: "120" },
  systemFamily: { value: "macOS" },
  concurrency: { value: 8 },
  ...overrides,
});

beforeEach(() => {
  status.compatibilityUnmetNeeds = [];
  (evaluateDeviceRequirements as jest.Mock).mockClear();
  Object.defineProperty(navigator, "deviceMemory", {
    configurable: true,
    value: undefined,
  });
  window.matchMedia = jest.fn().mockReturnValue({ matches: false });
  (getScreenColorPipelineNeeds as jest.Mock).mockReturnValue({
    wideGamutOk: true,
    float16Ok: true,
    capabilities: {},
  });
  (measureFontRender as jest.Mock).mockClear().mockResolvedValue(0);
  (measureHeapAllocation as jest.Mock).mockClear().mockResolvedValue(0);
  (getWebGLRequirements as jest.Mock).mockReturnValue({
    need: { version: 2, textureSize: 8192, portSize: 16384 },
    capabilities: {
      supported: true,
      version: 2,
      textureSize: 16384,
      portSize: 32767,
    },
    meetsNeed: true,
    unmet: [],
  });
  (getWebGLCapabilities as jest.Mock).mockReturnValue({
    supported: true,
    version: 2,
    textureSize: 16384,
    portSize: 32767,
  });
  (getScreenColorCapabilities as jest.Mock).mockReturnValue({
    displayP3Gamut: true,
    canvasP3Supported: true,
    float16Supported: true,
  });
});

const failingCores = { _needProcessorCoresMinimum: ["9999"] };
const passingCores = { _needProcessorCoresMinimum: ["0"] };

describe("checkSystemCompatibility returns the current evaluation's needs", () => {
  // Shared by the early-publication tests, which hold the telemetry benchmark
  // open while inspecting the synchronously published verdict.
  const setScreen = (width: number, height: number) => {
    Object.defineProperty(window.screen, "width", {
      configurable: true,
      value: width,
    });
    Object.defineProperty(window.screen, "height", {
      configurable: true,
      value: height,
    });
  };
  const screenRows = () => ({
    ...passingCores,
    block: ["1"],
    conditionEnabledBool: ["TRUE"],
    conditionTrials: ["1"],
    needTargetAsSmallAsDeg: ["1"],
    needScreenWidthDeg: ["10"],
    needScreenHeightDeg: ["10"],
    targetMinPhysicalPx: ["8"],
  });
  test("compatible baseline → empty unmetNeeds, proceed true", async () => {
    const result = await checkSystemCompatibility(
      mkReader(passingCores),
      "en",
      mkRc(),
    );
    expect(result.unmetNeeds).toEqual([]);
    expect(result.proceed).toBe(true);
    expect(result.evaluation.proceed).toBe(true);
    expect(result.unmetNeeds).toBe(result.evaluation.unmetNeeds);
  });

  test("Windows unknown memory publishes the existing browser-support remedy", async () => {
    Object.defineProperty(navigator, "deviceMemory", {
      configurable: true,
      value: undefined,
    });
    const result = await checkSystemCompatibility(
      mkReader({ ...passingCores, _needMemoryGB: ["8"] }),
      "en",
      mkRc({ systemFamily: { value: "Windows" } }),
    );
    expect(result.unmetNeeds).toContain("_needMemoryGB");
    expect(result.notes).toContain("EE_needBrowserSupportOfMemoryAPI");
    expect(result.unmetNeeds).toBe(result.evaluation.unmetNeeds);
  });

  test("failed requirement → need in result, proceed false, standalone row", async () => {
    const psychoJS = {
      experiment: { addData: jest.fn(), nextEntry: jest.fn() },
    };
    const result = await checkSystemCompatibility(
      mkReader(failingCores),
      "en",
      mkRc(),
      true,
      psychoJS as any,
    );
    expect(result.unmetNeeds).toEqual(["_needProcessorCoresMinimum"]);
    expect(result.proceed).toBe(false);
    // Diagnostic standalone row (partial-save evidence) still written.
    expect(psychoJS.experiment.addData).toHaveBeenCalledWith(
      "unmetNeeds",
      "_needProcessorCoresMinimum",
    );
    expect(psychoJS.experiment.nextEntry).toHaveBeenCalled();
  });

  test("a rejected computer's row also records what its colors can do", async () => {
    // A rejected computer never reaches the later point where the experiment
    // records its color report, so the verdict row must carry it: the
    // scientist counts rejected computers, and `detected` shows what each
    // could do, including color needs this study did not ask for.
    const psychoJS = {
      experiment: { addData: jest.fn(), nextEntry: jest.fn() },
    };
    await checkSystemCompatibility(
      mkReader(failingCores),
      "en",
      mkRc(),
      true,
      psychoJS as any,
    );
    const calls = psychoJS.experiment.addData.mock.calls;
    const names = calls.map(([name]: [string]) => name);
    expect(names).toContain("screenColorPipeline");
    const report = JSON.parse(
      calls.find(([name]: [string]) => name === "screenColorPipeline")[1],
    );
    // (This file stubs the capability probes; their real output is tested
    // in compatibilityCapabilityCache.test.ts.)
    expect(report.detected).toEqual(
      expect.objectContaining({ float16Supported: expect.any(Boolean) }),
    );
    // In the verdict's own row: written before that row is committed.
    const order = psychoJS.experiment.addData.mock.invocationCallOrder;
    const commit = psychoJS.experiment.nextEntry.mock.invocationCallOrder[0];
    expect(order[names.indexOf("screenColorPipeline")]).toBeLessThan(commit);
    expect(order[names.indexOf("unmetNeeds")]).toBeLessThan(commit);
  });

  test("a computer that passes records its color report too, without a row of its own", async () => {
    // One that passes may still quit before the experiment records the
    // report again, and the scientist wants it for every computer.
    const psychoJS = {
      experiment: { addData: jest.fn(), nextEntry: jest.fn() },
    };
    const result = await checkSystemCompatibility(
      mkReader(passingCores),
      "en",
      mkRc(),
      true,
      psychoJS as any,
    );
    expect(result.unmetNeeds).toEqual([]);
    const names = psychoJS.experiment.addData.mock.calls.map(
      ([name]: [string]) => name,
    );
    expect(names).toContain("screenColorPipeline");
    expect(names).not.toContain("unmetNeeds");
    // No verdict row to commit: the report rides in the current row.
    expect(psychoJS.experiment.nextEntry).not.toHaveBeenCalled();
  });

  test("repeat evaluations do not duplicate needs", async () => {
    await checkSystemCompatibility(mkReader(failingCores), "en", mkRc());
    const second = await checkSystemCompatibility(
      mkReader(failingCores),
      "en",
      mkRc(),
    );
    expect(second.unmetNeeds).toEqual(["_needProcessorCoresMinimum"]);
  });

  test("a need resolved by a later evaluation disappears", async () => {
    const first = await checkSystemCompatibility(
      mkReader(failingCores),
      "en",
      mkRc(),
    );
    expect(first.unmetNeeds).toEqual(["_needProcessorCoresMinimum"]);
    const second = await checkSystemCompatibility(
      mkReader(passingCores),
      "en",
      mkRc(),
    );
    expect(second.unmetNeeds).toEqual([]);
    expect(second.proceed).toBe(true);
  });

  test("current verdict is available to termination and cleared after recovery", async () => {
    await checkSystemCompatibility(mkReader(failingCores), "en", mkRc());
    expect(status.compatibilityUnmetNeeds).toEqual([
      "_needProcessorCoresMinimum",
    ]);

    await checkSystemCompatibility(mkReader(passingCores), "en", mkRc());
    expect(status.compatibilityUnmetNeeds).toEqual([]);
  });

  test("initial needs are visible while the first evaluation is still awaiting benchmarks", async () => {
    let finishFontRender!: (value: number) => void;
    (measureFontRender as jest.Mock).mockReturnValue(
      new Promise((resolve) => {
        finishFontRender = resolve;
      }),
    );

    const pending = checkSystemCompatibility(
      mkReader(failingCores),
      "en",
      mkRc(),
    );

    expect(status.compatibilityUnmetNeeds).toEqual([
      "_needProcessorCoresMinimum",
    ]);

    finishFontRender(0);
    await pending;
  });

  test("an unexpected later read failure still publishes the base needs", async () => {
    const reader = mkReader(failingCores);
    const read = reader.read;
    reader.read = (name: string, ...args: unknown[]) => {
      if (name === "targetMinPhysicalPx")
        throw new Error("geometry read failed");
      return read(name, ...args);
    };

    await expect(
      checkSystemCompatibility(reader, "en", mkRc()),
    ).rejects.toThrow("geometry read failed");
    expect(status.compatibilityUnmetNeeds).toEqual([
      "_needProcessorCoresMinimum",
    ]);
  });

  test("every synchronous need is visible while the first evaluation awaits telemetry benchmarks", async () => {
    setScreen(10, 10);
    (getScreenColorCapabilities as jest.Mock).mockReturnValue({
      displayP3Gamut: false,
      canvasP3Supported: false,
      float16Supported: false,
    });
    (getWebGLCapabilities as jest.Mock).mockReturnValue({
      supported: false,
      version: 0,
      textureSize: 0,
      portSize: 0,
    });
    let finishFontRender!: (value: number) => void;
    const experiment = { addData: jest.fn(), nextEntry: jest.fn() };
    (measureFontRender as jest.Mock).mockReturnValue(
      new Promise((resolve) => {
        finishFontRender = resolve;
      }),
    );

    const pending = checkSystemCompatibility(
      mkReader({
        ...screenRows(),
        ...failingCores,
        _screenColorSpace: ["display-p3"],
        _screenFloat16Bool: ["TRUE"],
      }),
      "en",
      mkRc(),
      true,
      { experiment } as any,
      null,
      "allowSpoofing",
      false,
    );

    // Font/heap results are telemetry, not compatibility inputs. The whole
    // synchronous verdict must therefore be durable before either can wait.
    const expectedNeeds = [
      "_needProcessorCoresMinimum",
      "_needScreenWidthDeg",
      "_needScreenHeightDeg",
      "_screenColorSpace",
      "_screenFloat16Bool",
      "_needWebGL",
      "_needSoundOutput",
    ];
    expect(status.compatibilityUnmetNeeds).toEqual(expectedNeeds);
    expect(experiment.addData).toHaveBeenCalledWith(
      "unmetNeeds",
      expectedNeeds.join(","),
    );
    expect(experiment.nextEntry).toHaveBeenCalledTimes(1);

    finishFontRender(0);
    const result = await pending;
    expect(result.unmetNeeds).toEqual(expectedNeeds);
    expect(result.proceed).toBe(false);
    expect(result.promptRefresh).toBe(false);
  });

  test("a completed synchronous verdict replaces the previous one before awaiting telemetry", async () => {
    status.compatibilityUnmetNeeds = ["_needScreenWidthDeg"];
    let finishFontRender!: (value: number) => void;
    (measureFontRender as jest.Mock).mockReturnValue(
      new Promise((resolve) => {
        finishFontRender = resolve;
      }),
    );

    const pending = checkSystemCompatibility(mkReader(), "en", mkRc());

    // No event can interleave during the synchronous evaluation. Retaining a
    // resolved need through the benchmark await would be stale session history.
    expect(status.compatibilityUnmetNeeds).toEqual([]);

    finishFontRender(0);
    await pending;
    expect(status.compatibilityUnmetNeeds).toEqual([]);
  });

  test("a pending re-evaluation does not duplicate a need both verdicts share", async () => {
    status.compatibilityUnmetNeeds = ["_needProcessorCoresMinimum"];
    let finishFontRender!: (value: number) => void;
    (measureFontRender as jest.Mock).mockReturnValue(
      new Promise((resolve) => {
        finishFontRender = resolve;
      }),
    );

    const pending = checkSystemCompatibility(
      mkReader(failingCores),
      "en",
      mkRc(),
    );

    // The base verdict repeats a need the previous evaluation already found;
    // a shallow concat would publish it twice downstream.
    expect(status.compatibilityUnmetNeeds).toEqual([
      "_needProcessorCoresMinimum",
    ]);

    finishFontRender(0);
    await pending;
    expect(status.compatibilityUnmetNeeds).toEqual([
      "_needProcessorCoresMinimum",
    ]);
  });

  test("machine benchmarks run once per RC session across re-evaluations", async () => {
    const rc = mkRc();
    await checkSystemCompatibility(mkReader(passingCores), "en", rc);
    await checkSystemCompatibility(mkReader(passingCores), "en", rc);

    expect(measureFontRender).toHaveBeenCalledTimes(1);
    expect(measureHeapAllocation).toHaveBeenCalledTimes(1);
    expect(rc.fontRenderSec).toBe(0);
    expect(rc.heap100MBAllocSec).toBe(0);
  });

  test("a failed heap telemetry allocation does not crash compatibility evaluation", async () => {
    (measureHeapAllocation as jest.Mock).mockRejectedValue(
      new Error("Array allocation failed"),
    );
    const rc = mkRc();

    // This 100 MB measurement is diagnostic only. Low-memory devices must not
    // crash before seeing an otherwise compatible/incompatible verdict.
    await expect(
      checkSystemCompatibility(mkReader(passingCores), "en", rc),
    ).resolves.toMatchObject({ proceed: true, unmetNeeds: [] });
    expect(rc.heap100MBAllocSec).toBe(-1);
  });

  test("no standalone row on the recompute-style call (psychoJS null)", async () => {
    const result = await checkSystemCompatibility(
      mkReader(failingCores),
      "en",
      mkRc(),
      true,
      null,
    );
    expect(result.unmetNeeds).toEqual(["_needProcessorCoresMinimum"]);
  });
});

describe("recoverability is owned by the evaluation", () => {
  const screenRows = () => ({
    ...passingCores,
    block: ["1"],
    conditionEnabledBool: ["TRUE"],
    conditionTrials: ["1"],
    needTargetAsSmallAsDeg: ["1"],
    needScreenWidthDeg: ["10"],
    needScreenHeightDeg: ["10"],
    targetMinPhysicalPx: ["8"],
  });
  const setScreen = (width: number, height: number) => {
    Object.defineProperty(window.screen, "width", {
      configurable: true,
      value: width,
    });
    Object.defineProperty(window.screen, "height", {
      configurable: true,
      value: height,
    });
  };

  test("screen-size-only failure offers refresh and does not reject early", async () => {
    setScreen(10, 10);
    const result = await checkSystemCompatibility(
      mkReader(screenRows()),
      "en",
      mkRc(),
    );

    expect(result.unmetNeeds).toEqual([
      "_needScreenWidthDeg",
      "_needScreenHeightDeg",
    ]);
    expect(result.promptRefresh).toBe(true);
    expect(shouldRejectEarlyCompatibility(result)).toBe(false);
  });

  const geometryReader = (
    widthDeg: [string[], string[]],
    enabled: [[boolean, boolean], [boolean, boolean]] = [
      [true, false],
      [true, true],
    ],
  ) =>
    ({
      read: (name: string, block?: number | string) => {
        if (name === "block") return ["1", "2"];
        if (name === "conditionEnabledBool")
          return block === 1 ? enabled[0] : enabled[1];
        if (name === "conditionTrials") return ["1", "1"];
        if (name === "needTargetAsSmallAsDeg") return ["1", "1"];
        if (name === "needScreenWidthDeg")
          return block === 1 ? widthDeg[0] : widthDeg[1];
        if (name === "needScreenHeightDeg")
          return block === 1 ? widthDeg[0] : widthDeg[1];
        if (name === "targetMinPhysicalPx") return ["8"];
        return mkReader(screenRows()).read(name);
      },
    }) as any;

  test("multi-block geometry ignores disabled high-requirement conditions", async () => {
    // Block 1 has a disabled condition requiring 100° width/height. The active
    // maxima across both blocks are only 5°, so a 100 px screen must pass.
    const multiReader = geometryReader([
      ["5", "100"],
      ["5", "5"],
    ]);
    setScreen(100, 100);

    const result = await checkSystemCompatibility(multiReader, "en", mkRc());

    expect(result.unmetNeeds).toEqual([]);
    expect(result.proceed).toBe(true);
    expect(result.promptRefresh).toBe(false);
  });

  test("the last active block supplies the maximum screen requirement", async () => {
    const multiReader = geometryReader(
      [
        ["5", "5"],
        ["20", "20"],
      ],
      [
        [true, true],
        [true, true],
      ],
    );
    setScreen(100, 100);

    const result = await checkSystemCompatibility(multiReader, "en", mkRc());

    expect(result.unmetNeeds).toEqual([
      "_needScreenWidthDeg",
      "_needScreenHeightDeg",
    ]);
    expect(result.promptRefresh).toBe(true);
  });

  test("a disabled block cannot inflate the screen requirement", async () => {
    const multiReader = geometryReader(
      [
        ["100", "100"],
        ["5", "5"],
      ],
      [
        [false, false],
        [true, true],
      ],
    );
    setScreen(100, 100);

    const result = await checkSystemCompatibility(multiReader, "en", mkRc());

    expect(result.unmetNeeds).toEqual([]);
    expect(result.proceed).toBe(true);
  });

  test("screen plus float16 failure is not refresh-recoverable", async () => {
    setScreen(10, 10);
    (getScreenColorCapabilities as jest.Mock).mockReturnValue({
      displayP3Gamut: true,
      canvasP3Supported: true,
      float16Supported: false,
    });
    const result = await checkSystemCompatibility(
      mkReader({ ...screenRows(), _screenFloat16Bool: ["TRUE"] }),
      "en",
      mkRc(),
    );

    expect(result.unmetNeeds).toEqual([
      "_needScreenWidthDeg",
      "_needScreenHeightDeg",
      "_screenFloat16Bool",
    ]);
    expect(result.promptRefresh).toBe(false);
    expect(shouldRejectEarlyCompatibility(result)).toBe(true);
  });
});

describe("device requirement boundaries", () => {
  const evaluate = (rows: Record<string, string[]>, rc = mkRc()) =>
    getCompatibilityRequirements(
      mkReader({ ...passingCores, _needMemoryGB: ["0"], ...rows }),
      "en",
      false,
      rc,
    ) as any;

  test("the core minimum is inclusive", () => {
    expect(
      evaluate(
        { _needProcessorCoresMinimum: ["2"] },
        mkRc({ concurrency: { value: 2 } }),
      ).unmetNeeds,
    ).not.toContain("_needProcessorCoresMinimum");
    expect(
      evaluate(
        { _needProcessorCoresMinimum: ["2"] },
        mkRc({ concurrency: { value: 1 } }),
      ).unmetNeeds,
    ).toContain("_needProcessorCoresMinimum");
  });

  test("the reported-memory minimum is inclusive", () => {
    Object.defineProperty(navigator, "deviceMemory", {
      configurable: true,
      value: 8,
    });
    expect(evaluate({ _needMemoryGB: ["8"] }).unmetNeeds).not.toContain(
      "_needMemoryGB",
    );

    Object.defineProperty(navigator, "deviceMemory", {
      configurable: true,
      value: 4,
    });
    expect(evaluate({ _needMemoryGB: ["8"] }).unmetNeeds).toContain(
      "_needMemoryGB",
    );
  });

  test("unavailable memory stays unknown rather than becoming a measured failure", () => {
    Object.defineProperty(navigator, "deviceMemory", {
      configurable: true,
      value: undefined,
    });
    expect(evaluate({ _needMemoryGB: ["8"] }).unmetNeeds).not.toContain(
      "_needMemoryGB",
    );
  });

  test("missing reported cores use the existing timing estimate for enforcement", () => {
    expect(
      evaluate(
        { _needProcessorCoresMinimum: ["2"] },
        mkRc({
          concurrency: { value: 0 },
          computeRandomMHz: { value: 1 },
        }),
      ).unmetNeeds,
    ).not.toContain("_needProcessorCoresMinimum");
    expect(
      evaluate(
        { _needProcessorCoresMinimum: ["2"] },
        mkRc({
          concurrency: { value: 0 },
          computeRandomMHz: { value: 0.4 },
        }),
      ).unmetNeeds,
    ).toContain("_needProcessorCoresMinimum");
  });
});

describe("getCompatibilityRequirements returns its own evaluation's needs", () => {
  test("failure listed; two calls never accumulate", () => {
    const rc = mkRc();
    const first = getCompatibilityRequirements(
      mkReader(failingCores),
      "en",
      false,
      rc,
    ) as any;
    expect(first.unmetNeeds).toEqual(["_needProcessorCoresMinimum"]);
    const second = getCompatibilityRequirements(
      mkReader(passingCores),
      "en",
      false,
      rc,
    ) as any;
    expect(second.unmetNeeds).toEqual([]);
  });
});

describe("browser-name aliases", () => {
  const chromeMobileRc = () =>
    mkRc({
      browser: { value: "Chrome Mobile" },
      browserVersion: { value: "158" },
    });

  test("Chrome Mobile satisfies a Chrome requirement", () => {
    const result = getCompatibilityRequirements(
      mkReader({ ...passingCores, _needBrowser: ["Chrome,Edge"] }),
      "en",
      false,
      chromeMobileRc(),
    ) as any;
    expect(result.unmetNeeds).not.toContain("_needBrowser");
  });

  test("Chrome Mobile still satisfies an explicit Chrome Mobile requirement", () => {
    const result = getCompatibilityRequirements(
      mkReader({ ...passingCores, _needBrowser: ["Chrome Mobile"] }),
      "en",
      false,
      chromeMobileRc(),
    ) as any;
    expect(result.unmetNeeds).not.toContain("_needBrowser");
  });

  test("explicit Chrome Mobile does not admit desktop Chrome", () => {
    const result = getCompatibilityRequirements(
      mkReader({ ...passingCores, _needBrowser: ["Chrome Mobile"] }),
      "en",
      false,
      mkRc(),
    ) as any;
    expect(result.unmetNeeds).toContain("_needBrowser");
  });

  test("browser matching accepts the reported lower-case mobile variant", () => {
    const result = getCompatibilityRequirements(
      mkReader({ ...passingCores, _needBrowser: ["Chrome,Edge"] }),
      "en",
      false,
      mkRc({ browser: { value: "Chrome mobile" } }),
    ) as any;
    expect(result.unmetNeeds).not.toContain("_needBrowser");
  });

  test("notChrome excludes Chrome Mobile too", () => {
    const result = getCompatibilityRequirements(
      mkReader({ ...passingCores, _needBrowser: ["notChrome"] }),
      "en",
      false,
      chromeMobileRc(),
    ) as any;
    expect(result.unmetNeeds).toContain("_needBrowser");
    // The verdict, not just the needs list: an excluded browser must reject.
    expect(result.deviceIsCompatibleBool).toBe(false);
  });

  // The exclusion must be matched against the detected label, category by
  // category, exactly like the positive direction. Building the needle as
  // "not" + normalize(detected) turned Chrome Mobile into "notChrome", which
  // can never match the more specific "notChrome Mobile" candidate, so that
  // exclusion was silently ignored (and the preview agreed, showing ✓).
  test("notChrome Mobile excludes Chrome Mobile", () => {
    const result = getCompatibilityRequirements(
      mkReader({ ...passingCores, _needBrowser: ["notChrome Mobile"] }),
      "en",
      false,
      chromeMobileRc(),
    ) as any;
    expect(result.unmetNeeds).toContain("_needBrowser");
    expect(result.deviceIsCompatibleBool).toBe(false);
  });

  test("notChrome Mobile admits desktop Chrome", () => {
    const result = getCompatibilityRequirements(
      mkReader({ ...passingCores, _needBrowser: ["notChrome Mobile"] }),
      "en",
      false,
      mkRc(),
    ) as any;
    expect(result.unmetNeeds).not.toContain("_needBrowser");
    expect(result.deviceIsCompatibleBool).toBe(true);
  });

  test("notMicrosoft Edge excludes both Microsoft Edge and Edge labels", () => {
    for (const detected of ["Microsoft Edge", "Edge"]) {
      const result = getCompatibilityRequirements(
        mkReader({ ...passingCores, _needBrowser: ["notMicrosoft Edge"] }),
        "en",
        false,
        mkRc({ browser: { value: detected } }),
      ) as any;
      expect(result.unmetNeeds).toContain("_needBrowser");
      expect(result.deviceIsCompatibleBool).toBe(false);
    }
  });

  test("Safari remains incompatible with Chrome,Edge", () => {
    const result = getCompatibilityRequirements(
      mkReader({ ...passingCores, _needBrowser: ["Chrome,Edge"] }),
      "en",
      false,
      mkRc({ browser: { value: "Safari" } }),
    ) as any;
    expect(result.unmetNeeds).toContain("_needBrowser");
  });
});

describe("report page: OK after refresh carries the LATEST evaluation's needs", () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="root" style="display:flex"></div>';
    document.body.style.overflowX = "auto";
  });

  it("refresh replaces the initial needs with the re-evaluation's", async () => {
    const { displayCompatibilityMessage } = await import(
      "../components/compatibilityCheck"
    );
    const psychoJS = {
      experiment: { addData: jest.fn(), nextEntry: jest.fn() },
    };
    const initialEvaluation = {
      unmetNeeds: ["_needStaleInitialNeed"],
      requirements: {
        camera: { requiredBool: false, evaluatedBool: false },
        headphoneCheck: { compatibleBool: true, evaluatedBool: false },
      },
    };
    const waiting = displayCompatibilityMessage(
      [], // notes
      mkReader(failingCores), // re-evaluation will fail _needProcessorCoresMinimum
      mkRc(),
      true, // promptRefresh → refresh button rendered
      false, // proceedBool (failed)
      null,
      false,
      false,
      false,
      [],
      psychoJS as any,
      jest.fn(),
      {},
      function () {},
      { current: [] },
      { current: [] },
      {},
      {},
      async () => {},
      () => {},
      () => false,
      null,
      true,
      ["_needStaleInitialNeed"], // initial evaluation's (stale) needs
      initialEvaluation,
    );
    (document.getElementById("refresh-btn") as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 100));
    expect(evaluateDeviceRequirements).toHaveBeenCalledTimes(1);
    (document.getElementById("refresh-btn") as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 100));
    expect(evaluateDeviceRequirements).toHaveBeenCalledTimes(2);
    (document.getElementById("procced-btn") as HTMLButtonElement).click();
    const result: any = await waiting;
    expect(evaluateDeviceRequirements).toHaveBeenCalledTimes(2);
    expect(result.proceedBool).toBe(false);
    expect(result.unmetNeeds).toEqual(["_needProcessorCoresMinimum"]);
  });
});
