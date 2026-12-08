/** Scientist-page statement builder must remain independent of device evaluation.
 * @jest-environment jsdom
 */
import { loadPhrasesForTests } from "./helpers/phrases";
import {
  getCompatibilityRequirements,
  getScientistCompatibilityRequirements,
} from "../components/compatibilityCheck";

const info = (overrides: Record<string, unknown> = {}) => ({
  compatibleBrowser: ["Chrome", "Edge"],
  compatibleBrowserVersionMinimum: "0",
  compatibleDevice: ["desktop"],
  compatibleOS: ["all"],
  compatibleProcessorCoresMinimum: "6",
  needMemoryGB: "8",
  language: "en",
  online2Description: "",
  screenColorSpace: "srgb",
  screenFloat16Bool: "FALSE",
  ...overrides,
});

beforeAll(async () => {
  await loadPhrasesForTests();
});

test("default statement preserves substitutions and memory declaration", () => {
  const text = getScientistCompatibilityRequirements("en", info())
    .compatibilityRequirements[0];
  expect(text).toBe(
    "As stated in its description, this study needs the Chrome or Edge browser running on a desktop with at least 6 CPU cores and at least 8 GB memory",
  );
  expect(text).not.toMatch(/\[\[/);
});

test("version, OS, and color requirements remain in the scientist statement", () => {
  const text = getScientistCompatibilityRequirements(
    "en",
    info({
      compatibleBrowserVersionMinimum: "120",
      compatibleOS: ["macOS"],
      screenColorSpace: "display-p3",
      screenFloat16Bool: "TRUE",
    }),
  ).compatibilityRequirements[0];
  expect(text).toContain("browser (version at least 120)");
  expect(text).toContain("running on a macOS desktop");
  expect(text).toContain("wide-gamut (Display-P3) display");
  expect(text).toContain("Chrome or Edge, version 122 or later");
  expect(text).not.toMatch(/\[\[/);
});

test("exclusion lists retain their and-combined statement form", () => {
  const text = getScientistCompatibilityRequirements(
    "en",
    info({
      compatibleBrowser: ["notChrome", "notFirefox"],
      compatibleOS: ["notWindows", "notmacOS"],
      needMemoryGB: "0",
    }),
  ).compatibilityRequirements[0];
  expect(text).toContain("Chrome and Firefox");
  expect(text).toContain("Windows and macOS");
  expect(text).toContain("incompatible");
});

test("legacy export is explicitly scientist-page-only", () => {
  const parsed = info();
  expect(
    getCompatibilityRequirements(null, "en", true, null, parsed)
      .compatibilityRequirements[0],
  ).toBe(
    getScientistCompatibilityRequirements("en", parsed)
      .compatibilityRequirements[0],
  );
  expect(() =>
    getCompatibilityRequirements(null, "en", false, null, parsed),
  ).toThrow(/scientist-page-only/);
});
