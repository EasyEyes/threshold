/**
 * _needWebGL surfaces where the participant sees it: a ✓/✗ "known device
 * fact" row on the Device Compatibility pages, and a fatal unmet need in
 * checkSystemCompatibility (incompatibility exit + unmetNeeds CSV column).
 *
 * The fact-row half runs against the real summarizeKnownDeviceFacts with the
 * WebGL measurement mocked; the enforcement half is a source contract
 * (compatibilityCheck.js's import chain is not jsdom-loadable).
 *
 * @jest-environment jsdom
 */
import { loadPhrasesForTests } from "./helpers/phrases";

jest.mock("../components/webglRequirements", () => ({
  ...jest.requireActual("../components/webglRequirements"),
  getWebGLCapabilities: jest.fn(),
}));

import { summarizeKnownDeviceFacts as summarizeEvaluation } from "../components/compatibilityUI";
import { evaluateDeviceRequirements } from "../components/deviceEvaluation";
import {
  getWebGLCapabilities,
  webGLMeetsNeed,
} from "../components/webglRequirements";
import { readFileSync } from "fs";
import * as path from "path";

const mocked = getWebGLCapabilities as jest.Mock;
const summarizeKnownDeviceFacts = (reader: any, rc: any) =>
  summarizeEvaluation(
    evaluateDeviceRequirements(reader, rc),
    rc?.language?.value || "en",
  );

const mkReader = (rows: Record<string, string[]>): any => ({
  _blockCount: 1,
  read: (name: string) => rows[name] ?? [""],
});

const rc = { language: { value: "en" } } as any;

beforeAll(async () => {
  await loadPhrasesForTests();
});

const okCaps = {
  supported: true,
  version: 2,
  textureSize: 16384,
  portSize: 32767,
};
const defaultNeed = { version: 2, textureSize: 8192, portSize: 16384 };

describe("WebGL known-device-fact row (Requirements page checklist)", () => {
  it("capable device → ✓ row showing the WebGL version", () => {
    mocked.mockReturnValueOnce(okCaps);
    const facts = summarizeKnownDeviceFacts(mkReader({}), rc);
    const fact: any = facts.find((f: any) => f.labelKey === "EE_WebGLGraphics");
    expect(fact).toBeDefined();
    expect(fact.ok).toBe(true);
    expect(String(fact.rawValue)).toMatch(/WebGL 2/);
  });

  it("below minimum → ✗ row stating the needed minimum and the fix", () => {
    mocked.mockReturnValueOnce({
      supported: true,
      version: 2,
      textureSize: 8192,
      portSize: 16384,
    });
    const facts = summarizeKnownDeviceFacts(
      mkReader({ _needWebGL: ["2,16384,16384"] }),
      rc,
    );
    const fact: any = facts.find((f: any) => f.labelKey === "EE_WebGLGraphics");
    expect(fact.ok).toBe(false);
    // Participant must learn what is missing AND what to do about it.
    expect(String(fact.rawValue)).toMatch(/16384/);
    expect(String(fact.rawValue)).toMatch(/another browser or computer/i);
  });

  it("no WebGL context → ✗ row with the fix, never a silent pass", () => {
    mocked.mockReturnValueOnce({
      supported: false,
      version: null,
      textureSize: null,
      portSize: null,
      unmaskedRenderer: "",
    });
    const facts = summarizeKnownDeviceFacts(mkReader({}), rc);
    const fact: any = facts.find((f: any) => f.labelKey === "EE_WebGLGraphics");
    expect(fact.ok).toBe(false);
    expect(String(fact.rawValue)).toMatch(/another browser or computer/i);
  });

  it("row always present (defaults always demand WebGL)", () => {
    mocked.mockReturnValue(okCaps);
    const facts = summarizeKnownDeviceFacts(mkReader({}), rc);
    expect(facts.some((f: any) => f.labelKey === "EE_WebGLGraphics")).toBe(
      true,
    );
  });

  it("never shows raw [[N]] tokens, whether the sheet phrase or the fallback is used", () => {
    mocked.mockReturnValueOnce({
      supported: true,
      version: 2,
      textureSize: 8192,
      portSize: 16384,
    });
    const facts = summarizeKnownDeviceFacts(
      mkReader({ _needWebGL: ["2,16384,32768"] }),
      rc,
    );
    const fact: any = facts.find((f: any) => f.labelKey === "EE_WebGLGraphics");
    expect(String(fact.rawValue)).not.toMatch(/\[\[N\d+\]\]/);
    expect(String(fact.rawValue)).toMatch(/texture 16384/);
  });
});

describe("WebGL minimum boundaries", () => {
  it("accepts the exact minimum and rejects each dimension below it", () => {
    const exact = {
      supported: true,
      version: 2,
      textureSize: 8192,
      portSize: 16384,
    };
    expect(webGLMeetsNeed(exact, defaultNeed).ok).toBe(true);
    expect(webGLMeetsNeed({ ...exact, version: 1 }, defaultNeed).unmet).toEqual(
      ["version"],
    );
    expect(
      webGLMeetsNeed({ ...exact, textureSize: 8191 }, defaultNeed).unmet,
    ).toEqual(["textureSize"]);
    expect(
      webGLMeetsNeed({ ...exact, portSize: 16383 }, defaultNeed).unmet,
    ).toEqual(["portSize"]);
  });
});

describe("enforcement — source contract (checkSystemCompatibility)", () => {
  const src = readFileSync(
    path.join(__dirname, "..", "components", "compatibilityCheck.js"),
    "utf8",
  );

  it("uses the evaluator's WebGL verdict and aggregate proceed value", () => {
    expect(src).toContain("const webgl = evaluation.requirements.webgl");
    expect(src).toContain("proceed: evaluation.proceed");
  });

  it("needs come from the fresh evaluation and keep array identity", () => {
    // Re-runs on language change / refresh replace the evaluation rather than
    // appending session history. Behavioral coverage is in report-needs tests.
    expect(src).toContain("const currentUnmetNeeds = evaluation.unmetNeeds");
    expect(src).toContain("unmetNeeds: currentUnmetNeeds");
    expect(src).toContain("evaluation,");
  });

  it("evaluates WebGL and screen color in the shared device evaluation", () => {
    // The evaluator owns requirement reads and RC-session capability caches.
    expect(src).toContain("evaluateDeviceRequirements(reader, rc");
    expect(src).toContain("evaluation.requirements.webgl");
    expect(src).toContain("evaluation.requirements.screenColorSpace");
    expect(src).toContain("evaluation.requirements.screenFloat16");
  });

  it("requirements note uses a phrase key with an English fallback", () => {
    expect(src).toMatch(/tryReadPhrase\("EE_needWebGL"/);
  });

  it("sheet phrases with [[N]] tokens are filled, not shown raw", () => {
    expect(src).toMatch(/fillPhrase\(webglPhrase,/);
  });
});

describe("diagnosis report — single measurement source", () => {
  it("runDiagnosisReport delegates context probing to measureWebGLCapabilities", () => {
    const utils = readFileSync(
      path.join(__dirname, "..", "components", "utils.js"),
      "utf8",
    );
    expect(utils).toContain("measureWebGLCapabilities");
  });
});
