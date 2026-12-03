/**
 * Browser-name aliases must agree in the participant-facing preview and the
 * enforcement rule table, without erasing the detected name from the display.
 *
 * @jest-environment jsdom
 */
import { loadPhrasesForTests } from "./helpers/phrases";

jest.mock("../components/webglRequirements", () => ({
  ...jest.requireActual("../components/webglRequirements"),
  getWebGLRequirements: jest.fn(() => ({
    need: { version: 2, textureSize: 8192, portSize: 16384 },
    capabilities: {
      supported: true,
      version: 2,
      textureSize: 16384,
      portSize: 32767,
    },
    meetsNeed: true,
    unmet: [],
  })),
}));

import { summarizeKnownDeviceFacts } from "../components/compatibilityUI";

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
