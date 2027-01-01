/**
 * adjustToEquiluminance (components/adjustToEquiluminance.ts).
 *
 * The participant sets the intensity of a color so that it has the
 * luminance of the screen, by minimizing flicker. A patch alternates between
 * screenColorRGBA and a test color, which is fontColorRGBA with its light
 * multiplied by a. The participant sets a, with a slider or the arrow keys,
 * from 0 to aMax = 1 / max(light(font)).
 * Each color lasts framesPerColor frames. A block yields, per condition, the
 * geometric mean of the a's and the color that it gives. If the font color
 * has a name, that color is saved under the name plus "Eq" (see
 * colorVariables.test.ts).
 *
 * What the participant sees and does (components/
 * adjustToEquiluminanceTrial.js) needs a browser, so it is not tested here.
 */
import { initGlossary } from "../parameters/glossaryRegistry";
import type { GlossaryData } from "../../source/components/types";
import { srgbToLinear } from "../components/fontTransparency";
import {
  ADJUST_TO_EQUILUMINANCE,
  LOWEST_KEY_POSITION,
  actualFlickerHz,
  beginEquiluminanceBlock,
  colorRGBACell,
  frameRateHzOfIntervals,
  framesPerColorOf,
  geometricMean,
  isAdjustToEquiluminanceTask,
  maxScaleOfColorRGBA,
  positionAfterArrowKey,
  readFlickerHz,
  recordEquiluminanceSetting,
  resetEquiluminanceForTests,
  scaledColorRGBA,
  showsTestColor,
  summarizeEquiluminanceBlock,
} from "../components/adjustToEquiluminance";
import {
  fontColorOf,
  resetColorVariablesForTests,
} from "../components/colorVariables";
import { ExperimentTable } from "../preprocess/experimentTable";
import { TABLE_CHECKS } from "../preprocess/validateExperimentTable";

const BC = "1_1";

/** A glossary of these parameters, each with this default. */
const useGlossary = (defaults: Record<string, string>) =>
  initGlossary({
    version: "test",
    superMatchingParams: [],
    glossaryFull: [],
    glossary: Object.fromEntries(
      Object.entries(defaults).map(([name, d]) => [name, { name, default: d }]),
    ),
  } as unknown as GlossaryData);

const GLOSSARY_WITH = { adjustToEquiluminanceDesiredHz: "15" };
const GLOSSARY_WITHOUT = { fontColorRGBA: "0, 0, 0, 1" };

/** A reader over one condition's cells; reading an absent cell throws. */
const readerOf = (cells: Record<string, unknown>) => ({
  read: (name: string, _blockOrCondition: string | number) => {
    if (!(name in cells)) throw new Error(`unexpected read of ${name}`);
    return cells[name];
  },
});

/** Linear light of the three channels of an [R, G, B, A]. */
const lightOf = (rgba: number[]) => rgba.slice(0, 3).map(srgbToLinear);

beforeEach(() => {
  useGlossary(GLOSSARY_WITH);
  resetEquiluminanceForTests();
  resetColorVariablesForTests();
});

describe("isAdjustToEquiluminanceTask", () => {
  test("targetTask=adjustToEquiluminance asks for the task", () => {
    expect(isAdjustToEquiluminanceTask("adjustToEquiluminance")).toBe(true);
    expect(isAdjustToEquiluminanceTask(ADJUST_TO_EQUILUMINANCE)).toBe(true);
  });

  test("no other task does", () => {
    for (const other of [
      "adjust",
      "identify",
      "detect",
      "questionAndAnswer",
      "AdjustToEquiluminance",
      "",
      undefined,
      null,
      true,
    ])
      expect(isAdjustToEquiluminanceTask(other)).toBe(false);
  });

  test("nor does a cell that also names another task", () => {
    expect(isAdjustToEquiluminanceTask("adjustToEquiluminance,identify")).toBe(
      false,
    );
  });
});

describe("readFlickerHz", () => {
  test("is the condition's adjustToEquiluminanceDesiredHz", () => {
    expect(
      readFlickerHz(readerOf({ adjustToEquiluminanceDesiredHz: 20 }), BC),
    ).toBe(20);
    expect(
      readFlickerHz(readerOf({ adjustToEquiluminanceDesiredHz: "12.5" }), BC),
    ).toBe(12.5);
  });

  test("is 15 Hz if the value is not a positive number", () => {
    for (const bad of [0, -15, "", "fast", NaN, undefined])
      expect(
        readFlickerHz(readerOf({ adjustToEquiluminanceDesiredHz: bad }), BC),
      ).toBe(15);
  });

  test("is 15 Hz if the glossary lacks the parameter", () => {
    useGlossary(GLOSSARY_WITHOUT);
    expect(readFlickerHz(readerOf({}), BC)).toBe(15);
  });
});

describe("framesPerColorOf", () => {
  // The specification:
  //   framesPerColor = (fHz/2)/adjustToEquiluminanceDesiredHz
  //   if log10(ceil(framesPerColor)/framesPerColor) >
  //      log10(framesPerColor/floor(framesPerColor))
  //     framesPerColor = floor(framesPerColor)
  //   else
  //     framesPerColor = ceil(framesPerColor)
  const specification = (fHz: number, hz: number): number => {
    const framesPerColor = fHz / 2 / hz;
    return Math.log10(Math.ceil(framesPerColor) / framesPerColor) >
      Math.log10(framesPerColor / Math.floor(framesPerColor))
      ? Math.floor(framesPerColor)
      : Math.ceil(framesPerColor);
  };

  test("a 60 Hz display flickers at 15 Hz with 2 frames per color", () => {
    expect(framesPerColorOf(60, 15)).toBe(2);
  });

  test("an exact whole number of frames is used as is", () => {
    expect(framesPerColorOf(120, 15)).toBe(4);
    expect(framesPerColorOf(60, 30)).toBe(1);
    expect(framesPerColorOf(240, 15)).toBe(8);
    expect(framesPerColorOf(60, 7.5)).toBe(4);
  });

  test("otherwise it is the whole number nearer as a ratio", () => {
    // 4.8 frames: 5/4.8 is a smaller ratio than 4.8/4.
    expect(framesPerColorOf(144, 15)).toBe(5);
    // 2.5 frames: 3/2.5 = 1.2 is a smaller ratio than 2.5/2 = 1.25.
    expect(framesPerColorOf(75, 15)).toBe(3);
    // 1.2 frames: 1.2/1 is a smaller ratio than 2/1.2.
    expect(framesPerColorOf(60, 25)).toBe(1);
    // 1.5 frames: 2/1.5 is a smaller ratio than 1.5/1.
    expect(framesPerColorOf(60, 20)).toBe(2);
  });

  test("agrees with the specification wherever that gives at least 1", () => {
    for (const fHz of [30, 50, 59.94, 60, 72, 75, 90, 100, 120, 144, 165, 240])
      for (const hz of [5, 7.5, 10, 12, 15, 20, 25, 30]) {
        const expected = specification(fHz, hz);
        if (expected >= 1) expect(framesPerColorOf(fHz, hz)).toBe(expected);
      }
  });

  test("a measured frame rate gives the same count as the nominal one", () => {
    expect(framesPerColorOf(59.94, 15)).toBe(2);
    expect(framesPerColorOf(60.03, 15)).toBe(2);
    expect(framesPerColorOf(119.88, 15)).toBe(4);
  });

  test("is never less than 1, however fast the requested flicker", () => {
    expect(framesPerColorOf(60, 40)).toBe(1);
    expect(framesPerColorOf(60, 1000)).toBe(1);
  });

  test("is 1 if the frame rate or the request is unusable", () => {
    expect(framesPerColorOf(NaN, 15)).toBe(1);
    expect(framesPerColorOf(60, 0)).toBe(1);
    expect(framesPerColorOf(0, 15)).toBe(1);
    expect(framesPerColorOf(-60, 15)).toBe(1);
  });
});

describe("actualFlickerHz", () => {
  test("is fHz / (2 * framesPerColor)", () => {
    expect(actualFlickerHz(60, 2)).toBe(15);
    expect(actualFlickerHz(144, 5)).toBeCloseTo(14.4, 12);
    expect(actualFlickerHz(75, 3)).toBeCloseTo(12.5, 12);
    expect(actualFlickerHz(60, 1)).toBe(30);
  });
});

describe("frameRateHzOfIntervals", () => {
  test("is the rate of evenly spaced frames", () => {
    expect(frameRateHzOfIntervals(Array(15).fill(1000 / 60))).toBeCloseTo(
      60,
      9,
    );
    expect(frameRateHzOfIntervals(Array(30).fill(1000 / 144))).toBeCloseTo(
      144,
      9,
    );
  });

  test("ignores frames that arrived late", () => {
    const onTime = Array(12).fill(1000 / 60);
    expect(
      frameRateHzOfIntervals([...onTime, 2000 / 60, 3000 / 60, 400]),
    ).toBeCloseTo(60, 9);
  });

  test("averages the jitter of frames that arrived on time", () => {
    expect(frameRateHzOfIntervals([16, 17, 16.5, 17, 16.5, 17])).toBeCloseTo(
      1000 / (100 / 6),
      9,
    );
  });

  test("ignores intervals that are not positive numbers", () => {
    expect(
      frameRateHzOfIntervals([0, NaN, Infinity, -5, 10, 10, 10]),
    ).toBeCloseTo(100, 9);
  });

  test("is undefined without a usable interval", () => {
    expect(frameRateHzOfIntervals([])).toBeUndefined();
    expect(frameRateHzOfIntervals([0, NaN, Infinity])).toBeUndefined();
  });
});

describe("showsTestColor", () => {
  const sequence = (framesPerColor: number, n: number) =>
    Array.from({ length: n }, (_, frame) =>
      showsTestColor(frame, framesPerColor) ? "T" : "s",
    ).join("");

  test("each color lasts framesPerColor frames, test color first", () => {
    expect(sequence(1, 6)).toBe("TsTsTs");
    expect(sequence(2, 10)).toBe("TTssTTssTT");
    expect(sequence(5, 12)).toBe("TTTTTsssssTT");
  });

  test("the two colors get the same number of frames", () => {
    for (const framesPerColor of [1, 2, 3, 4, 5, 8]) {
      const cycle = sequence(framesPerColor, 2 * framesPerColor * 7);
      expect(cycle.split("T").length - 1).toBe(cycle.split("s").length - 1);
    }
  });
});

describe("maxScaleOfColorRGBA (aMax)", () => {
  test("is 1 for a color whose strongest channel is already full", () => {
    expect(maxScaleOfColorRGBA("1, 0, 0, 1")).toBe(1);
    expect(maxScaleOfColorRGBA("0.2, 1, 0.5, 1")).toBe(1);
  });

  test("is 1 / (the light of the strongest channel)", () => {
    expect(maxScaleOfColorRGBA("0.530, 0.212, 0.334, 1")).toBeCloseTo(
      1 / srgbToLinear(0.53),
      12,
    );
    expect(maxScaleOfColorRGBA("0.1, 0.5, 0.25")).toBeCloseTo(
      1 / srgbToLinear(0.5),
      12,
    );
  });

  test("is undefined for black, which has no light to scale", () => {
    expect(maxScaleOfColorRGBA("0, 0, 0, 1")).toBeUndefined();
  });

  test("is undefined for a cell that is not a color", () => {
    expect(maxScaleOfColorRGBA("")).toBeUndefined();
    expect(maxScaleOfColorRGBA("red")).toBeUndefined();
    expect(maxScaleOfColorRGBA(undefined)).toBeUndefined();
    expect(maxScaleOfColorRGBA("1, 0")).toBeUndefined();
  });
});

describe("scaledColorRGBA (the test color)", () => {
  const FONT = "0.530, 0.212, 0.334, 1";
  const font = [0.53, 0.212, 0.334];

  test("a = 1 is the font color", () => {
    const color = scaledColorRGBA(FONT, 1)!;
    color.slice(0, 3).forEach((v, i) => expect(v).toBeCloseTo(font[i], 12));
  });

  test("a = 0 is black", () => {
    expect(scaledColorRGBA(FONT, 0)).toEqual([0, 0, 0, 1]);
  });

  test("multiplies the light of every channel by a", () => {
    const fontLight = font.map(srgbToLinear);
    for (const a of [0.1, 0.5, 2, 3.7]) {
      const light = lightOf(scaledColorRGBA(FONT, a)!);
      light.forEach((l, i) => expect(l).toBeCloseTo(a * fontLight[i], 12));
    }
  });

  test("so the color keeps its chromaticity, as scaling RGB values would not", () => {
    const ratio = (rgb: number[]) => {
      const [r, g, b] = rgb.map(srgbToLinear);
      return [r / g, b / g];
    };
    const [rg, bg] = ratio(font);
    for (const a of [0.2, 0.5, 2, 4]) {
      const [r, g] = ratio(scaledColorRGBA(FONT, a)!.slice(0, 3));
      expect(r).toBeCloseTo(rg, 9);
      expect(g).toBeCloseTo(bg, 9);
    }
    // Halving the RGB values themselves changes red:green by a fifth.
    const [naive] = ratio(font.map((v) => 0.5 * v));
    expect(Math.abs(naive / rg - 1)).toBeGreaterThan(0.2);
  });

  test("at aMax the strongest channel is at full strength", () => {
    const color = scaledColorRGBA(FONT, maxScaleOfColorRGBA(FONT)!)!;
    expect(color[0]).toBeCloseTo(1, 12);
    expect(color[1]).toBeLessThan(1);
    expect(color[2]).toBeLessThan(1);
  });

  test("a channel cannot go beyond full strength", () => {
    const [r, g, b] = scaledColorRGBA("1, 0.9, 0.1, 1", 3)!;
    expect(r).toBeCloseTo(1, 12);
    expect(g).toBeCloseTo(1, 12);
    expect(r).toBeLessThanOrEqual(1);
    expect(g).toBeLessThanOrEqual(1);
    expect(srgbToLinear(b)).toBeCloseTo(3 * srgbToLinear(0.1), 12);
  });

  test("keeps the A of the font color", () => {
    expect(scaledColorRGBA("1, 1, 0, 0.5", 0.5)![3]).toBe(0.5);
    expect(scaledColorRGBA("1, 1, 0, 1", 0.5)![3]).toBe(1);
    // A color without an A is opaque.
    expect(scaledColorRGBA("1, 1, 0", 0.5)![3]).toBe(1);
  });

  test("is undefined if the font color or a is unusable", () => {
    expect(scaledColorRGBA("", 1)).toBeUndefined();
    expect(scaledColorRGBA("blue", 1)).toBeUndefined();
    expect(scaledColorRGBA(FONT, NaN)).toBeUndefined();
    expect(scaledColorRGBA(FONT, Infinity)).toBeUndefined();
  });
});

describe("colorRGBACell", () => {
  test("writes the color like a fontColorRGBA cell", () => {
    expect(colorRGBACell([1, 0, 0.25, 1])).toBe("1, 0, 0.25, 1");
    expect(colorRGBACell([0.1234567891, 0.5, 0, 1])).toBe(
      "0.123457, 0.5, 0, 1",
    );
  });
});

describe("positionAfterArrowKey (the arrow keys)", () => {
  const SCALE = 1.05;
  const MORE = 1.2;
  /** The position after `presses` of ▶ (`up`) or of ◀. */
  const after = (position: number, up: boolean, presses: number) => {
    for (let i = 0; i < presses; i++)
      position = positionAfterArrowKey(position, up, SCALE);
    return position;
  };

  test("▶ multiplies the setting by the scale, and ◀ divides by it", () => {
    expect(positionAfterArrowKey(0.4, true, SCALE)).toBeCloseTo(0.42, 12);
    expect(positionAfterArrowKey(0.42, false, SCALE)).toBeCloseTo(0.4, 12);
    expect(positionAfterArrowKey(0.4, true, MORE)).toBeCloseTo(0.48, 12);
    expect(positionAfterArrowKey(0.48, false, MORE)).toBeCloseTo(0.4, 12);
  });

  test("so a press is the same proportional step anywhere in the range", () => {
    for (const position of [0.002, 0.05, 0.3, 0.9])
      expect(
        positionAfterArrowKey(position, true, SCALE) / position,
      ).toBeCloseTo(SCALE, 12);
  });

  test("▶ stops at the high end of the range", () => {
    expect(positionAfterArrowKey(0.99, true, SCALE)).toBe(1);
    expect(positionAfterArrowKey(1, true, SCALE)).toBe(1);
    expect(after(0.3, true, 1000)).toBe(1);
  });

  test("◀ stops at the lowest position that the keys reach", () => {
    expect(LOWEST_KEY_POSITION).toBe(0.001);
    expect(positionAfterArrowKey(0.00101, false, SCALE)).toBe(
      LOWEST_KEY_POSITION,
    );
    expect(positionAfterArrowKey(LOWEST_KEY_POSITION, false, SCALE)).toBe(
      LOWEST_KEY_POSITION,
    );
    expect(after(0.3, false, 1000)).toBe(LOWEST_KEY_POSITION);
  });

  test("each end is reached in a finite number of presses, and left in one", () => {
    // From the middle of the range: 15 presses up, 128 down.
    expect(after(0.5, true, 14)).toBeLessThan(1);
    expect(after(0.5, true, 15)).toBe(1);
    expect(after(0.5, false, 127)).toBeGreaterThan(LOWEST_KEY_POSITION);
    expect(after(0.5, false, 128)).toBe(LOWEST_KEY_POSITION);
    expect(positionAfterArrowKey(1, false, SCALE)).toBeLessThan(1);
    expect(
      positionAfterArrowKey(LOWEST_KEY_POSITION, true, SCALE),
    ).toBeGreaterThan(LOWEST_KEY_POSITION);
  });

  test("a slider can set a lower position: ◀ leaves it, and ▶ can leave zero", () => {
    expect(positionAfterArrowKey(0, false, SCALE)).toBe(0);
    expect(positionAfterArrowKey(0.0004, false, SCALE)).toBe(0.0004);
    // ▶ treats it as the lowest position, as it must to leave zero.
    for (const below of [0, 0.0004])
      expect(positionAfterArrowKey(below, true, SCALE)).toBeCloseTo(
        LOWEST_KEY_POSITION * SCALE,
        12,
      );
  });

  test("the keys never take the setting out of the range", () => {
    for (const position of [0, 0.0005, 0.001, 0.5, 0.999, 1])
      for (const up of [true, false])
        for (const scale of [SCALE, MORE, 3]) {
          const next = positionAfterArrowKey(position, up, scale);
          expect(next).toBeGreaterThanOrEqual(0);
          expect(next).toBeLessThanOrEqual(1);
          // ▶ never lowers the setting, and ◀ never raises it.
          if (up) expect(next).toBeGreaterThanOrEqual(position);
          else expect(next).toBeLessThanOrEqual(position);
        }
  });
});

describe("geometricMean", () => {
  test("is the nth root of the product", () => {
    expect(geometricMean([2, 8])).toBeCloseTo(4, 12);
    expect(geometricMean([1, 10, 100])).toBeCloseTo(10, 12);
    expect(geometricMean([0.37])).toBeCloseTo(0.37, 12);
  });

  test("is zero if any value is zero", () => {
    expect(geometricMean([0.5, 0, 0.7])).toBe(0);
  });

  test("is NaN for no values", () => {
    expect(geometricMean([])).toBeNaN();
  });
});

describe("a block's results", () => {
  const RED = "1, 0, 0, 1";
  const GREEN = "0, 1, 0, 1";
  /** A setting of a, for a font color with this name ("" if it has none). */
  const setting = (
    block: number,
    blockCondition: string,
    fontColorName: string,
    fontColorRGBA: string,
    a: number,
  ) =>
    recordEquiluminanceSetting({
      block,
      blockCondition,
      fontColorName,
      fontColorRGBA,
      a,
    });
  /** The color that a later condition gets for fontColorRGBA = name. */
  const colorNamed = (name: string) =>
    fontColorOf(readerOf({ fontColorRGBA: name }), "9_1").colorRGBA;

  test("each condition gets the geometric mean of its a's, and the color that gives", () => {
    // Interleaved, as the trials are.
    setting(1, "1_1", "Red", RED, 0.4);
    setting(1, "1_2", "Green", GREEN, 0.1);
    setting(1, "1_1", "Red", RED, 0.9);
    setting(1, "1_2", "Green", GREEN, 0.2);
    setting(1, "1_2", "Green", GREEN, 0.4);

    const [red, green] = summarizeEquiluminanceBlock(1);
    expect(red.blockCondition).toBe("1_1");
    expect(red.settings).toEqual([0.4, 0.9]);
    expect(red.aGeomean).toBeCloseTo(0.6, 12);
    expect(red.testColorRGBA).toBe(
      colorRGBACell(scaledColorRGBA(RED, red.aGeomean)!),
    );

    expect(green.blockCondition).toBe("1_2");
    expect(green.settings).toEqual([0.1, 0.2, 0.4]);
    expect(green.aGeomean).toBeCloseTo(0.2, 12);
    expect(green.testColorRGBA).toBe(
      colorRGBACell(scaledColorRGBA(GREEN, green.aGeomean)!),
    );
  });

  test("the equiluminant version of a named color is saved as its name plus Eq", () => {
    setting(1, "1_1", "Red", RED, 0.5);
    // Not before the block ends.
    expect(colorNamed("RedEq")).toBeUndefined();
    const [red] = summarizeEquiluminanceBlock(1);
    expect(red.colorName).toBe("RedEq");
    expect(colorNamed("RedEq")).toBe(red.testColorRGBA);
    // Only that name.
    expect(colorNamed("Red")).toBeUndefined();
    expect(colorNamed("GreenEq")).toBeUndefined();
  });

  test("an adjusted color can be adjusted again: RedUni gives RedUniEq", () => {
    setting(1, "1_1", "RedUni", "0.9, 0.1, 0.2, 1", 0.5);
    const [summary] = summarizeEquiluminanceBlock(1);
    expect(summary.colorName).toBe("RedUniEq");
    expect(colorNamed("RedUniEq")).toBe(summary.testColorRGBA);
  });

  test("the saved color keeps the A of the color it adjusts", () => {
    setting(1, "1_1", "Faint", "0.8, 0.2, 0.2, 0.4", 0.5);
    const [summary] = summarizeEquiluminanceBlock(1);
    const saved = colorNamed("FaintEq")!.split(",").map(Number);
    expect(saved[3]).toBe(0.4);
    // Only its light is scaled.
    expect(saved.slice(0, 3)).toEqual(
      scaledColorRGBA("0.8, 0.2, 0.2, 1", 0.5)!
        .slice(0, 3)
        .map((x) => Number(x.toFixed(6))),
    );
    expect(summary.testColorRGBA).toBe(colorNamed("FaintEq"));
  });

  test("the equiluminant version of a color without a name is not saved", () => {
    setting(1, "1_1", "", RED, 0.5);
    const [summary] = summarizeEquiluminanceBlock(1);
    expect(summary.colorName).toBe("");
    expect(summary.testColorRGBA).toBe(
      colorRGBACell(scaledColorRGBA(RED, 0.5)!),
    );
    expect(colorNamed("Eq")).toBeUndefined();
  });

  test("the saved color is the font color scaled, so it has its chromaticity", () => {
    const PURPLE = "0.530, 0.212, 0.334, 1";
    setting(1, "1_1", "Purple", PURPLE, 1.5);
    setting(1, "1_1", "Purple", PURPLE, 2.5);
    summarizeEquiluminanceBlock(1);
    const color = colorNamed("PurpleEq")!.split(",").map(Number);
    const fontLight = [0.53, 0.212, 0.334].map(srgbToLinear);
    const a = Math.sqrt(1.5 * 2.5);
    lightOf(color).forEach((l, i) =>
      expect(l).toBeCloseTo(a * fontLight[i], 5),
    );
    expect(color[3]).toBe(1);
  });

  test("a block's results come only from its own settings", () => {
    setting(1, "1_1", "Red", RED, 0.5);
    setting(2, "2_1", "Green", GREEN, 0.25);
    expect(summarizeEquiluminanceBlock(2).map((s) => s.blockCondition)).toEqual(
      ["2_1"],
    );
    expect(summarizeEquiluminanceBlock(3)).toEqual([]);
    // A block that has not ended has saved nothing.
    expect(colorNamed("RedEq")).toBeUndefined();
  });

  test("a condition without a setting has no result", () => {
    setting(1, "1_2", "Green", GREEN, 0.25);
    expect(summarizeEquiluminanceBlock(1).map((s) => s.blockCondition)).toEqual(
      ["1_2"],
    );
  });

  test("a block that starts again forgets the settings of its abandoned run", () => {
    setting(1, "1_1", "Red", RED, 0.9);
    setting(2, "2_1", "Green", GREEN, 0.25);
    beginEquiluminanceBlock(1);
    setting(1, "1_1", "Red", RED, 0.4);
    const [red] = summarizeEquiluminanceBlock(1);
    expect(red.settings).toEqual([0.4]);
    // The other block keeps its settings.
    expect(summarizeEquiluminanceBlock(2)[0].settings).toEqual([0.25]);
  });

  test("adjusted again in a later block, a color keeps the later result", () => {
    setting(1, "1_1", "Red", RED, 0.5);
    summarizeEquiluminanceBlock(1);
    setting(2, "2_1", "Red", RED, 0.8);
    const [later] = summarizeEquiluminanceBlock(2);
    expect(colorNamed("RedEq")).toBe(later.testColorRGBA);
  });
});

describe("the compiler", () => {
  const check = (name: string) => TABLE_CHECKS.find((c) => c.name === name)!;
  const table = (rows: string[][]) => new ExperimentTable(rows);
  const names = (rows: string[][], checkName: string) =>
    check(checkName)(table(rows)).map((alert) => alert.name);
  /** An alert's message or hint as the scientist reads it, without markup. */
  const plain = (html: string) => html.replace(/<[^>]+>/g, "");

  beforeEach(() => useGlossary({ block: "", targetKind: "", targetTask: "" }));

  test("an adjustToEquiluminance condition needs no targetKind", () => {
    expect(
      names(
        [
          ["block", "", "1", "1"],
          ["targetKind", "", "", ""],
          ["targetTask", "", "adjustToEquiluminance", "adjustToEquiluminance"],
        ],
        "checkTargetKindPresent",
      ),
    ).toEqual([]);
  });

  test("any other task still does, adjust included", () => {
    expect(
      names(
        [
          ["block", "", "1", "1"],
          ["targetKind", "", "", ""],
          ["targetTask", "", "adjust", "identify"],
        ],
        "checkTargetKindPresent",
      ),
    ).toEqual(["No targetKind provided"]);
  });

  describe("a block is all adjustToEquiluminance or none of it", () => {
    const SHARES = "adjustToEquiluminance shares a block with another task";
    /** What the compiler says of these tasks, all in block 1 unless told. */
    const alertsFor = (tasks: string[], blocks = tasks.map(() => "1")) =>
      check("checkBlockUniqueValuesConsistent")(
        table([
          ["block", "", ...blocks],
          ["targetTask", "", ...tasks],
        ]),
      );

    test("a block of it alone is fine, and so is a block without it", () => {
      expect(
        alertsFor(["adjustToEquiluminance", "adjustToEquiluminance"]),
      ).toEqual([]);
      // Other tasks may share a block.
      expect(alertsFor(["identify", "detect", ""])).toEqual([]);
      // Each block is judged by itself.
      expect(
        alertsFor(["adjustToEquiluminance", "identify"], ["1", "2"]),
      ).toEqual([]);
    });

    test("another task in its block is an error, which names the conditions that have one", () => {
      const [alert, ...rest] = alertsFor(
        [
          "adjustToEquiluminance",
          "identify",
          "adjustToEquiluminance",
          "adjust",
          "identify",
        ],
        ["1", "1", "1", "1", "2"],
      );
      expect(rest).toEqual([]);
      expect(alert.name).toBe(SHARES);
      expect(alert.parameters).toEqual(["targetTask"]);
      expect(plain(alert.message)).toBe(
        "targetTask=adjustToEquiluminance is a kind of trial of its own, and a block is all one kind of trial. Every condition of its block must have that task, and no other.",
      );
      // The task is a value of the parameter targetTask, and marked as one.
      expect(alert.message).toContain(
        '<span class="alert-parameter">targetTask</span>=<code class="alert-value">adjustToEquiluminance</code>',
      );
      expect(plain(alert.hint)).toBe(
        "Check columns D and F. Set targetTask to adjustToEquiluminance there, or move those conditions to another block.",
      );
    });

    test("a condition with no task has another task", () => {
      const [alert, ...rest] = alertsFor(["adjustToEquiluminance", ""]);
      expect(rest).toEqual([]);
      expect(alert.name).toBe(SHARES);
      expect(plain(alert.hint)).toBe(
        "Check column D. Set targetTask to adjustToEquiluminance there, or move that condition to another block.",
      );
    });

    test("so does a condition that names another task beside it", () => {
      const [alert, ...rest] = alertsFor(["adjustToEquiluminance,identify"]);
      expect(rest).toEqual([]);
      expect(alert.name).toBe(SHARES);
      expect(plain(alert.hint)).toContain("Check column C.");
    });
  });
});
