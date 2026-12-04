/**
 * Browser-name aliases must agree in the participant-facing preview and the
 * enforcement rule table, without erasing the detected name from the display.
 *
 * @jest-environment jsdom
 */
import { loadPhrasesForTests } from "./helpers/phrases";

jest.mock("../components/webglRequirements", () => ({
  ...jest.requireActual("../components/webglRequirements"),
  getWebGLCapabilities: jest.fn(() => ({
    supported: true,
    version: 2,
    textureSize: 16384,
    portSize: 32767,
  })),
}));

import { summarizeKnownDeviceFacts as summarizeEvaluation } from "../components/compatibilityUI";
import { evaluateDeviceRequirements } from "../components/deviceEvaluation";

const summarizeKnownDeviceFacts = (reader: any, rc: any) =>
  summarizeEvaluation(
    evaluateDeviceRequirements(reader, rc),
    rc?.language?.value || "en",
  );

const mkReader = (rows: Record<string, string[]>): any => ({
  _blockCount: 1,
  read: (name: string) => rows[name] ?? [""],
});

const rc = {
  language: { value: "en" },
  browser: { value: "Chrome Mobile" },
  browserVersion: { value: "158.0.8127.35" },
  systemFamily: { value: "iOS" },
  concurrency: { value: 4 },
} as any;

beforeAll(async () => {
  await loadPhrasesForTests();
});

test("preview accepts Chrome Mobile for Chrome,Edge while preserving its detected label", () => {
  const facts = summarizeKnownDeviceFacts(
    mkReader({
      _needBrowser: ["Chrome,Edge"],
      _needDeviceType: ["desktop"],
      _needOperatingSystem: ["all"],
      _needProcessorCoresMinimum: ["0"],
      _needMemoryGB: ["0"],
    }),
    rc,
  );
  const browser = facts.find(
    (fact: any) => fact.labelKey === "EE_compatibilityFactBrowser",
  );

  expect(browser.ok).toBe(true);
  expect(browser.rawValue).toContain("Chrome Mobile");
});

test("preview uses and marks the timing-estimated cores when the API count is missing", () => {
  const facts = summarizeKnownDeviceFacts(
    mkReader({
      _needBrowser: ["all"],
      _needDeviceType: ["desktop"],
      _needOperatingSystem: ["all"],
      _needProcessorCoresMinimum: ["2"],
      _needMemoryGB: ["0"],
    }),
    {
      ...rc,
      concurrency: { value: 0 },
      computeRandomMHz: { value: 1 },
    },
  );
  const cores = facts.find(
    (fact: any) => fact.labelKey === "EE_compatibilityFactCores",
  );

  expect(cores.ok).toBe(true);
  expect(cores.rawValue).toBe("≈2");
});

test("preview shows a zero timing estimate as failing a positive core minimum", () => {
  const facts = summarizeKnownDeviceFacts(
    mkReader({
      _needBrowser: ["all"],
      _needDeviceType: ["desktop"],
      _needOperatingSystem: ["all"],
      _needProcessorCoresMinimum: ["2"],
      _needMemoryGB: ["0"],
    }),
    {
      ...rc,
      concurrency: { value: 0 },
      computeRandomMHz: { value: 0.2 },
    },
  );
  const cores = facts.find(
    (fact: any) => fact.labelKey === "EE_compatibilityFactCores",
  );

  expect(cores.ok).toBe(false);
  expect(cores.rawValue).toBe("≈0");
});

test("preview still rejects Safari for Chrome,Edge", () => {
  const facts = summarizeKnownDeviceFacts(
    mkReader({
      _needBrowser: ["Chrome,Edge"],
      _needDeviceType: ["desktop"],
      _needOperatingSystem: ["all"],
      _needProcessorCoresMinimum: ["0"],
      _needMemoryGB: ["0"],
    }),
    { ...rc, browser: { value: "Safari" } },
  );
  const browser = facts.find(
    (fact: any) => fact.labelKey === "EE_compatibilityFactBrowser",
  );

  expect(browser.ok).toBe(false);
});

test("preview applies notChrome to Chrome Mobile", () => {
  const facts = summarizeKnownDeviceFacts(
    mkReader({
      _needBrowser: ["notChrome"],
      _needDeviceType: ["desktop"],
      _needOperatingSystem: ["all"],
      _needProcessorCoresMinimum: ["0"],
      _needMemoryGB: ["0"],
    }),
    rc,
  );
  const browser = facts.find(
    (fact: any) => fact.labelKey === "EE_compatibilityFactBrowser",
  );

  expect(browser.ok).toBe(false);
});

test("preview applies notMicrosoft Edge to the Microsoft Edge label", () => {
  const facts = summarizeKnownDeviceFacts(
    mkReader({
      _needBrowser: ["notMicrosoft Edge"],
      _needDeviceType: ["desktop"],
      _needOperatingSystem: ["all"],
      _needProcessorCoresMinimum: ["0"],
      _needMemoryGB: ["0"],
    }),
    { ...rc, browser: { value: "Microsoft Edge" } },
  );
  const browser = facts.find(
    (fact: any) => fact.labelKey === "EE_compatibilityFactBrowser",
  );

  expect(browser.ok).toBe(false);
});

test("preview accepts detected Chrome Mobile for explicit Chrome Mobile", () => {
  const facts = summarizeKnownDeviceFacts(
    mkReader({
      _needBrowser: ["Chrome Mobile"],
      _needDeviceType: ["desktop"],
      _needOperatingSystem: ["all"],
      _needProcessorCoresMinimum: ["0"],
      _needMemoryGB: ["0"],
    }),
    rc,
  );
  const browser = facts.find(
    (fact: any) => fact.labelKey === "EE_compatibilityFactBrowser",
  );

  expect(browser.ok).toBe(true);
});

test("preview does not treat desktop Chrome as explicit Chrome Mobile", () => {
  const facts = summarizeKnownDeviceFacts(
    mkReader({
      _needBrowser: ["Chrome Mobile"],
      _needDeviceType: ["desktop"],
      _needOperatingSystem: ["all"],
      _needProcessorCoresMinimum: ["0"],
      _needMemoryGB: ["0"],
    }),
    { ...rc, browser: { value: "Chrome" } },
  );
  const browser = facts.find(
    (fact: any) => fact.labelKey === "EE_compatibilityFactBrowser",
  );

  expect(browser.ok).toBe(false);
});

// Exclusion ("not" mode) must apply the same asymmetric category rule as the
// positive mode: notChrome excludes desktop Chrome AND Chrome Mobile, while
// notChrome Mobile excludes ONLY the mobile label. Before this, the excluded
// label was normalized into the needle ("notChrome Mobile" -> "notChrome"),
// so the more specific exclusion matched nothing and was silently dropped.
test("preview applies notChrome Mobile to Chrome Mobile", () => {
  const facts = summarizeKnownDeviceFacts(
    mkReader({
      _needBrowser: ["notChrome Mobile"],
      _needDeviceType: ["desktop"],
      _needOperatingSystem: ["all"],
      _needProcessorCoresMinimum: ["0"],
      _needMemoryGB: ["0"],
    }),
    rc,
  );
  const browser = facts.find(
    (fact: any) => fact.labelKey === "EE_compatibilityFactBrowser",
  );

  expect(browser.ok).toBe(false);
});

test("preview accepts desktop Chrome for notChrome Mobile", () => {
  const facts = summarizeKnownDeviceFacts(
    mkReader({
      _needBrowser: ["notChrome Mobile"],
      _needDeviceType: ["desktop"],
      _needOperatingSystem: ["all"],
      _needProcessorCoresMinimum: ["0"],
      _needMemoryGB: ["0"],
    }),
    { ...rc, browser: { value: "Chrome" } },
  );
  const browser = facts.find(
    (fact: any) => fact.labelKey === "EE_compatibilityFactBrowser",
  );

  expect(browser.ok).toBe(true);
});
