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
}));
jest.mock("../components/performanceTests", () => ({
  measureFontRender: jest.fn(async () => 0),
  measureHeapAllocation: jest.fn(async () => 0),
}));
jest.mock("../components/soundOutput.ts", () => ({
  checkBrowserSoundOutputSelectionSupport: () => true,
}));
jest.mock("../components/externalServices.ts", () => ({
  isProlificExperiment: () => false,
}));

import {
  checkSystemCompatibility,
  getCompatibilityRequirements,
  shouldRejectEarlyCompatibility,
} from "../components/compatibilityCheck";
import {
  getDeviceType,
  getScreenColorPipelineNeeds,
} from "../components/compatibilityUI";
import {
  measureFontRender,
  measureHeapAllocation,
} from "../components/performanceTests";
import { getWebGLRequirements } from "../components/webglRequirements";

const { status } = require("../components/status");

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

  test("every synchronous need is visible while the first evaluation awaits telemetry benchmarks", async () => {
    setScreen(10, 10);
    (getScreenColorPipelineNeeds as jest.Mock).mockReturnValue({
      wideGamutOk: false,
      float16Ok: false,
      capabilities: { displayP3Gamut: false },
    });
    (getWebGLRequirements as jest.Mock).mockReturnValue({
      need: { version: 2, textureSize: 8192, portSize: 16384 },
      capabilities: {
        supported: false,
        version: 0,
        textureSize: 0,
        portSize: 0,
      },
      meetsNeed: false,
      unmet: ["supported"],
    });
    let finishFontRender!: (value: number) => void;
    const experiment = { addData: jest.fn(), nextEntry: jest.fn() };
    (measureFontRender as jest.Mock).mockReturnValue(
      new Promise((resolve) => {
        finishFontRender = resolve;
      }),
    );

    const pending = checkSystemCompatibility(
      mkReader({ ...screenRows(), ...failingCores }),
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

  test("screen plus float16 failure is not refresh-recoverable", async () => {
    setScreen(10, 10);
    (getScreenColorPipelineNeeds as jest.Mock).mockReturnValue({
      wideGamutOk: true,
      float16Ok: false,
      capabilities: {},
    });
    const result = await checkSystemCompatibility(
      mkReader(screenRows()),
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
    );
    (document.getElementById("refresh-btn") as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 100));
    (document.getElementById("procced-btn") as HTMLButtonElement).click();
    const result: any = await waiting;
    expect(result.proceedBool).toBe(false);
    expect(result.unmetNeeds).toEqual(["_needProcessorCoresMinimum"]);
  });
});
