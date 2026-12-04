/**
 * Migration contract: enforcement and fact rows consume one evaluation verdict.
 *
 * @jest-environment jsdom
 */
jest.mock("../components/readPhrases", () => ({
  readi18nPhrases: (key: string) =>
    key === "EE_LanguageDirection" ? "ltr" : key,
}));

import { evaluateDeviceRequirements } from "../components/deviceEvaluation";
import { summarizeKnownDeviceFacts } from "../components/compatibilityUI";

const mkReader = (rows: Record<string, unknown> = {}): any => ({
  _blockCount: 1,
  read: (name: string) =>
    ({
      _needBrowser: ["all"],
      _needOperatingSystem: ["all"],
      _needDeviceType: ["desktop"],
      _needProcessorCoresMinimum: ["0"],
      _needMemoryGB: ["0"],
      _needSoundOutput: ["speakerOrHeadphone"],
      _screenColorSpace: ["srgb"],
      _screenFloat16Bool: [false],
      block: [1],
      conditionEnabledBool: [true],
      conditionTrials: [1],
      needTargetAsSmallAsDeg: [1],
      needScreenWidthDeg: [0],
      needScreenHeightDeg: [0],
      targetMinPhysicalPx: [8],
      calibrateDistanceBool: [false],
      needSoundOutput: [""],
      needSoundOutputKind: [""],
      ...rows,
    })[name] ?? [""],
});

const mkRc = (overrides: Record<string, unknown> = {}): any => ({
  language: { value: "en" },
  browser: { value: "Chrome" },
  browserVersion: { value: "120.9" },
  systemFamily: { value: "macOS" },
  concurrency: { value: 8 },
  ...overrides,
});

const options = (memory: unknown = 8) => ({
  getDeviceType: () => "desktop",
  getDeviceMemoryGB: () => memory,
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
});

const evaluate = (
  rows: Record<string, unknown>,
  rc = mkRc(),
  memory: unknown = 8,
) => evaluateDeviceRequirements(mkReader(rows), rc, options(memory));

const fact = (evaluation: ReturnType<typeof evaluate>, labelKey: string) =>
  summarizeKnownDeviceFacts(evaluation, "en").find(
    (row: any) => row.labelKey === labelKey,
  );

test("Windows unknown memory rejects enforcement and its fact row", () => {
  const evaluation = evaluate(
    { _needMemoryGB: [8] },
    mkRc({ systemFamily: { value: "Windows" } }),
    null,
  );
  expect(evaluation.unmetNeeds).toContain("_needMemoryGB");
  expect(fact(evaluation, "EE_compatibilityFactMemory").ok).toBe(false);
});

test("non-Windows unknown memory remains compatible in both consumers", () => {
  const evaluation = evaluate({ _needMemoryGB: [8] }, mkRc(), null);
  expect(evaluation.requirements.memory.compatibleBool).toBe(true);
  expect(fact(evaluation, "EE_compatibilityFactMemory").ok).toBe(true);
});

test("unknown cores reject a positive minimum in both consumers", () => {
  const evaluation = evaluate(
    { _needProcessorCoresMinimum: [2] },
    mkRc({ concurrency: { value: 0 }, computeRandomMHz: { value: 0 } }),
  );
  expect(evaluation.unmetNeeds).toContain("_needProcessorCoresMinimum");
  expect(fact(evaluation, "EE_compatibilityFactCores").ok).toBe(false);
});

test("unknown OS rejects a positive requirement in both consumers", () => {
  const evaluation = evaluate(
    { _needOperatingSystem: ["macOS"] },
    mkRc({ systemFamily: { value: "" } }),
  );
  expect(evaluation.unmetNeeds).toContain("_needOperatingSystem");
  expect(fact(evaluation, "EE_compatibilityFactOS").ok).toBe(false);
});

test("unknown OS and browser still pass exclusion requirements", () => {
  const evaluation = evaluate(
    { _needOperatingSystem: ["notWindows"], _needBrowser: ["notChrome"] },
    mkRc({ systemFamily: { value: "" }, browser: { value: "Unknown" } }),
  );
  expect(evaluation.requirements.operatingSystem.compatibleBool).toBe(true);
  expect(evaluation.requirements.browser.compatibleBool).toBe(true);
  expect(fact(evaluation, "EE_compatibilityFactOS").ok).toBe(true);
  expect(fact(evaluation, "EE_compatibilityFactBrowser").ok).toBe(true);
});

test("out-of-contract fractional minimum uses the same major-only verdict", () => {
  const evaluation = evaluate({
    _needBrowser: ["Chrome"],
    _needBrowserVersionMinimum: [120.5],
  });
  expect(evaluation.unmetNeeds).toContain("_needBrowserVersionMinimum");
  expect(fact(evaluation, "EE_compatibilityFactBrowser").ok).toBe(false);
});

test("device-type all does not silently become supported", () => {
  const evaluation = evaluate({ _needDeviceType: ["all"] });
  expect(evaluation.requirements.deviceType.compatibleBool).toBe(false);
  expect(fact(evaluation, "EE_compatibilityFactDeviceType").ok).toBe(false);
});

test("screen-resolution row remains informational when geometry fails", () => {
  const evaluation = evaluate({
    needScreenWidthDeg: [10],
    needScreenHeightDeg: [10],
  });
  expect(evaluation.requirements.screenResolution.compatibleBool).toBe(false);
  expect(fact(evaluation, "EE_compatibilityFactScreenResolution").ok).toBe(
    true,
  );
});
