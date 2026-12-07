/**
 * The nudger takes the colors of the experiment (components/nudgerColors.ts).
 *
 * RemoteCalibrator's nudger covers the screen while the participant is at
 * the wrong viewing distance. setNudgerColors gives it the condition's
 * screenColorRGBA as its background and the condition's
 * instructionFontColorRGBA as its text color, both opaque. threshold.js
 * calls it before each rc.resumeNudger(), and at the start of each block.
 */
import fs from "fs";
import path from "path";
import type { GlossaryData } from "../../source/components/types";
import { setNudgerColors } from "../components/nudgerColors";
import { initGlossary } from "../parameters/glossaryRegistry";
import { ParamReader } from "../parameters/paramReader";

// A new ParamReader would otherwise download the block files.
jest.mock("papaparse", () => ({
  __esModule: true,
  default: { parse: () => {} },
}));

beforeAll(() =>
  initGlossary({
    version: "test",
    superMatchingParams: [],
    glossaryFull: [],
    glossary: {
      screenColorRGBA: {
        name: "screenColorRGBA",
        type: "text",
        default: "0.92, 0.92, 0.92, 1",
      },
      instructionFontColorRGBA: {
        name: "instructionFontColorRGBA",
        type: "text",
        default: "0, 0, 0, 1",
      },
    },
  } as unknown as GlossaryData),
);

/**
 * The paramReader of an experiment with these conditions ("1_1", "2_1", …),
 * as if their block files had loaded.
 */
const readerOf = (
  conditions: Record<string, Record<string, string>>,
): ParamReader => {
  const reader = new ParamReader("conditions");
  const blocks = Object.keys(conditions).map((bc) => Number(bc.split("_")[0]));
  reader._experiment = Object.entries(conditions).map(
    ([block_condition, cells], i) => ({
      block: blocks[i],
      block_condition,
      ...cells,
    }),
  );
  reader._blockCount = Math.max(...blocks);
  return reader;
};

/** A dark block, and then a light block whose second condition is blue. */
const reader = () =>
  readerOf({
    "1_1": {
      screenColorRGBA: "0.35, 0.35, 0.35, 1",
      instructionFontColorRGBA: "1, 1, 1, 1",
    },
    "2_1": {
      screenColorRGBA: "1, 1, 1, 1",
      instructionFontColorRGBA: "0, 0, 0, 1",
    },
    "2_2": {
      screenColorRGBA: "0, 0, 0.5, 1",
      instructionFontColorRGBA: "1,1,0",
    },
  });

/** A RemoteCalibrator that has the setters of the nudger's colors. */
const makeRc = () => ({
  setNudgerBackgroundColorRGBA: jest.fn(),
  setNudgerTextColorRGBA: jest.fn(),
});

/** The colors that the nudger gets for this condition or block. */
const nudgerColors = (
  of: ParamReader,
  blockOrCondition: number | string,
): { background: unknown; text: unknown } => {
  const rc = makeRc();
  setNudgerColors(rc, of, blockOrCondition);
  expect(rc.setNudgerBackgroundColorRGBA).toHaveBeenCalledTimes(1);
  expect(rc.setNudgerTextColorRGBA).toHaveBeenCalledTimes(1);
  return {
    background: rc.setNudgerBackgroundColorRGBA.mock.calls[0][0],
    text: rc.setNudgerTextColorRGBA.mock.calls[0][0],
  };
};

describe("setNudgerColors", () => {
  test("a condition's screen color is the background, and its instruction color is the text color", () => {
    expect(nudgerColors(reader(), "1_1")).toEqual({
      background: [0.35, 0.35, 0.35],
      text: [1, 1, 1],
    });
  });

  test("each condition of a block has its own colors", () => {
    expect(nudgerColors(reader(), "2_2")).toEqual({
      background: [0, 0, 0.5],
      text: [1, 1, 0],
    });
  });

  test.each([2, "2"])(
    "block %p has the colors of its first condition",
    (block) => {
      expect(nudgerColors(reader(), block)).toEqual({
        background: [1, 1, 1],
        text: [0, 0, 0],
      });
    },
  );

  test("an experiment that sets neither color has the defaults of the glossary", () => {
    const plain = readerOf({ "1_1": {}, "1_2": {} });
    const defaults = { background: [0.92, 0.92, 0.92], text: [0, 0, 0] };
    expect(nudgerColors(plain, "1_2")).toEqual(defaults);
    expect(nudgerColors(plain, 1)).toEqual(defaults);
  });

  test("the nudger is opaque, whatever the A of the colors", () => {
    const faint = readerOf({
      "1_1": {
        screenColorRGBA: "0.5, 0.5, 0.5, 0",
        instructionFontColorRGBA: "1, 0, 0, 0.25",
      },
    });
    expect(nudgerColors(faint, "1_1")).toEqual({
      background: [0.5, 0.5, 0.5],
      text: [1, 0, 0],
    });
  });

  test("a color that is not numbers leaves RemoteCalibrator's own color", () => {
    const odd = readerOf({
      "1_1": { screenColorRGBA: "", instructionFontColorRGBA: "dark" },
    });
    // RemoteCalibrator takes undefined to mean its own color.
    expect(nudgerColors(odd, "1_1")).toEqual({
      background: undefined,
      text: undefined,
    });
  });

  test("a RemoteCalibrator from before the setters is left alone", () => {
    expect(() => setNudgerColors({}, reader(), "1_1")).not.toThrow();
    expect(() => setNudgerColors({}, reader(), 2)).not.toThrow();
  });
});

describe("threshold.js gives the nudger its colors", () => {
  const source = fs.readFileSync(
    path.join(__dirname, "..", "threshold.js"),
    "utf8",
  );

  test("the condition's colors, before each rc.resumeNudger()", () => {
    const resumes = source.match(/^\s*rc\.resumeNudger\(\);/gm) ?? [];
    const colored =
      source.match(
        /setNudgerColors\(rc, paramReader, status\.block_condition\);[\s\S]{0,200}?rc\.resumeNudger\(\);/g,
      ) ?? [];
    expect(resumes.length).toBeGreaterThanOrEqual(2);
    expect(colored).toHaveLength(resumes.length);
  });

  test("the block's colors, with the screen color of the block's instructions", () => {
    expect(source).toMatch(
      /paramReader\.read\("screenColorRGBA", status\.block\)\[0\][\s\S]{0,600}?setNudgerColors\(rc, paramReader, status\.block\);/,
    );
  });
});
