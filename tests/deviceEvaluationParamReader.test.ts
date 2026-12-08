/**
 * Device evaluator contract at the real compiled-CSV → ParamReader boundary.
 *
 * @jest-environment jsdom
 */
import * as fs from "fs";
import * as path from "path";
import { ParamReader } from "../parameters/paramReader";
import { initGlossary } from "../parameters/glossaryRegistry";
import { evaluateDeviceRequirements } from "../components/deviceEvaluation";
import type { WebGLCapabilities } from "../components/webglRequirements";

let files: Record<string, string[][]> = {};

jest.mock("papaparse", () => ({
  __esModule: true,
  default: {
    parse: (url: string, config: any) => {
      const key = url.replace(/^\.\/conditions\//, "");
      const data = files[key];
      if (!data) throw new Error(`Missing fixture ${key}`);
      config.complete({ data });
    },
  },
}));

const glossaryFixture = () => {
  const cache = JSON.parse(
    fs.readFileSync(path.join(__dirname, "__cache__", "glossary.json"), "utf8"),
  );
  // Simulate a study compiled before the newest optional device parameters.
  delete cache.glossary._needWebGL;
  delete cache.glossary._screenColorSpace;
  delete cache.glossary._screenFloat16Bool;
  return cache;
};

const headers = [
  "_needBrowser",
  "_needOperatingSystem",
  "_needDeviceType",
  "_needProcessorCoresMinimum",
  "_needMemoryGB",
  "_needSoundOutput",
  "_calibrateDistanceAllowExternalCameraBool",
  "block",
  "block_condition",
  "targetKind",
  "targetTask",
  "conditionEnabledBool",
  "conditionTrials",
  "calibrateDistanceBool",
  "needTargetAsSmallAsDeg",
  "needScreenWidthDeg",
  "needScreenHeightDeg",
  "targetMinPhysicalPx",
  "needSoundOutput",
  "needSoundOutputKind",
];

const values = [
  "all",
  "all",
  "desktop",
  "2",
  "4",
  "speakerOrHeadphone",
  "FALSE",
  "1",
  "1_1",
  "letter",
  "identify",
  "TRUE",
  "3",
  "FALSE",
  "1",
  "0",
  "0",
  "8",
  "",
  "",
];

const webgl: WebGLCapabilities = {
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
};

beforeEach(() => {
  initGlossary(glossaryFixture());
  files = {
    "blockCount.csv": [
      ["block", "targetKind", "targetTask"],
      ["1", "letter", "identify"],
    ],
    "block_1.csv": [headers, values],
  };
});

test("real compiled ParamReader supplies typed scalars, arrays, and block reads", () => {
  const reader = new ParamReader("conditions");
  expect(reader._blockCount).toBe(1);
  expect(reader.read("_needProcessorCoresMinimum")).toEqual([2]);
  expect(reader.read("_needMemoryGB")).toEqual([4]);
  expect(reader.read("conditionEnabledBool", 1)).toEqual([true]);
  expect(reader.read("conditionTrials", 1)).toEqual([3]);
  expect(reader.read("targetMinPhysicalPx", "1_1")).toBe(8);

  const evaluation = evaluateDeviceRequirements(
    reader,
    {
      browser: { value: "Chrome" },
      browserVersion: { value: "120.9" },
      systemFamily: { value: "macOS" },
      concurrency: { value: 4 },
    },
    {
      getDeviceType: () => "desktop",
      getScreen: () => ({ widthPx: 1280, heightPx: 720, devicePixelRatio: 1 }),
      getDeviceMemoryGB: () => 4,
      getWebGLCapabilities: () => webgl,
      getScreenColorCapabilities: () => ({
        displayP3Gamut: true,
        canvasP3Supported: true,
        float16Supported: true,
      }),
      browserHasSoundOutputSelectionSupport: () => true,
    },
  );

  expect(evaluation.proceed).toBe(true);
  expect(evaluation.unmetNeeds).toEqual([]);
  expect(evaluation.requirements.webgl.need).toEqual({
    version: 2,
    textureSize: 8192,
    portSize: 16384,
  });
  expect(evaluation.requirements.screenColorSpace.requiredBool).toBe(false);
  expect(evaluation.requirements.screenFloat16.requiredBool).toBe(false);
});
