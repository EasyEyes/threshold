/**
 * fontTransparency (components/fontTransparency.ts).
 *
 * Glossary: fontTransparency (default 1, range 0 to 1) scales the "A" of
 * fontColorRGBA: with color A and fontTransparency a, the effective
 * transparency is a*A. thresholdParameter=fontTransparency lets QUEST
 * control it, in log10 units.
 *
 * The transparency mixes the font and screen colors in linear light (not on
 * the RGB values), and the text is drawn opaque in the mixed color.
 */
import { initGlossary } from "../parameters/glossaryRegistry";
import type { GlossaryData } from "../preprocess/compilerDataTypes";
import {
  alphaOfColorRGBA,
  constrainFontTransparencyLevel,
  getConditionDrawnFont,
  getDrawnFont,
  getFontOpacity,
  isFontTransparencyThreshold,
  linearToSrgb,
  mixInLinearLight,
  readFontTransparency,
  rgbOfColorRGBA,
  srgbToLinear,
} from "../components/fontTransparency";

const BC = "1_1";

const useGlossary = (names: string[]) =>
  initGlossary({
    version: "test",
    superMatchingParams: [],
    glossaryFull: [],
    glossary: Object.fromEntries(names.map((n) => [n, { name: n }])),
  } as unknown as GlossaryData);

/** A reader over one condition's cells; reading an absent cell throws. */
const readerOf = (cells: Record<string, unknown>) => ({
  read: (name: string, _blockCondition: string) => {
    if (!(name in cells)) throw new Error(`unexpected read of ${name}`);
    return cells[name];
  },
});

describe("alphaOfColorRGBA", () => {
  test("is the fourth number of the color", () => {
    expect(alphaOfColorRGBA("1, 0, 0, 0.5")).toBe(0.5);
    expect(alphaOfColorRGBA("0,0,0,1")).toBe(1);
    expect(alphaOfColorRGBA(" 0, 1,  0,  0.25")).toBe(0.25);
  });

  test("accepts a color already parsed into numbers", () => {
    expect(alphaOfColorRGBA([0, 0, 1, 0.75])).toBe(0.75);
  });

  test("a color without a usable A is opaque", () => {
    expect(alphaOfColorRGBA("1, 0, 0")).toBe(1);
    expect(alphaOfColorRGBA("1, 0, 0, ")).toBe(1);
    expect(alphaOfColorRGBA("1, 0, 0, x")).toBe(1);
    expect(alphaOfColorRGBA("")).toBe(1);
    expect(alphaOfColorRGBA(undefined)).toBe(1);
  });

  test("is confined to 0…1", () => {
    expect(alphaOfColorRGBA("1, 0, 0, 2")).toBe(1);
    expect(alphaOfColorRGBA("1, 0, 0, -1")).toBe(0);
  });
});

describe("getFontOpacity", () => {
  test("glossary example: A=0.5 and fontTransparency=0.1 give 0.05", () => {
    expect(getFontOpacity("0, 0, 0, 0.5", 0.1)).toBeCloseTo(0.05, 12);
  });

  test("fontTransparency=1 presents the font color faithfully", () => {
    expect(getFontOpacity("1, 0, 0, 1", 1)).toBe(1);
    expect(getFontOpacity("1, 0, 0, 0.4", 1)).toBe(0.4);
  });

  test("an opaque color takes the transparency unchanged", () => {
    expect(getFontOpacity("0, 1, 0, 1", 0.2)).toBe(0.2);
  });

  test("the transparency is confined to 0…1", () => {
    expect(getFontOpacity("0, 0, 0, 1", 3)).toBe(1);
    expect(getFontOpacity("0, 0, 0, 1", -3)).toBe(0);
  });

  test("an unusable transparency leaves the font color as specified", () => {
    expect(getFontOpacity("0, 0, 0, 0.5", NaN)).toBe(0.5);
  });
});

describe("readFontTransparency", () => {
  test("returns the condition's value", () => {
    useGlossary(["fontTransparency"]);
    expect(readFontTransparency(readerOf({ fontTransparency: 0.2 }), BC)).toBe(
      0.2,
    );
  });

  test("reads nothing but fontTransparency (targetContrast plays no part)", () => {
    useGlossary(["fontTransparency", "targetContrast"]);
    // readerOf throws on any other read.
    expect(readFontTransparency(readerOf({ fontTransparency: 0.3 }), BC)).toBe(
      0.3,
    );
  });

  test("is confined to 0…1", () => {
    useGlossary(["fontTransparency"]);
    expect(readFontTransparency(readerOf({ fontTransparency: 7 }), BC)).toBe(1);
    expect(readFontTransparency(readerOf({ fontTransparency: -1 }), BC)).toBe(
      0,
    );
  });

  test("an experiment compiled before the parameter existed is unaffected", () => {
    useGlossary([]);
    // Reading the parameter would throw, as the real reader does for a
    // name its glossary lacks.
    expect(readFontTransparency(readerOf({}), BC)).toBe(1);
  });
});

describe("isFontTransparencyThreshold", () => {
  test("is true only when QUEST controls fontTransparency", () => {
    expect(
      isFontTransparencyThreshold(
        readerOf({ thresholdParameter: "fontTransparency" }),
        BC,
      ),
    ).toBe(true);
    for (const other of ["targetDurationSec", "targetContrast", ""])
      expect(
        isFontTransparencyThreshold(
          readerOf({ thresholdParameter: other }),
          BC,
        ),
      ).toBe(false);
  });
});

describe("constrainFontTransparencyLevel", () => {
  test("a level at or below 0 (transparency ≤ 1) is kept", () => {
    expect(constrainFontTransparencyLevel(-0.7)).toBe(-0.7);
    expect(constrainFontTransparencyLevel(0)).toBe(0);
    expect(constrainFontTransparencyLevel(-6)).toBe(-6);
  });

  test("a level above 0 is brought down to transparency 1", () => {
    expect(constrainFontTransparencyLevel(0.4)).toBe(0);
    expect(Math.pow(10, constrainFontTransparencyLevel(2))).toBe(1);
  });

  test("a non-finite level is passed on for the trial-end guard", () => {
    expect(constrainFontTransparencyLevel(NaN)).toBeNaN();
  });
});

// ---------------------------------------------------------------------------
// The mix in linear light. Expected numbers were computed independently.
// ---------------------------------------------------------------------------

type RGB = [number, number, number];

/** Luminance of an RGB value, relative to white (sRGB weights). */
const luminance = (rgb: number[]) =>
  0.2126729 * srgbToLinear(rgb[0]) +
  0.7151522 * srgbToLinear(rgb[1]) +
  0.072175 * srgbToLinear(rgb[2]);

const GRAY: RGB = [0.3, 0.3, 0.3];
const BLUE: RGB = [0, 0, 1];
const WHITE: RGB = [1, 1, 1];

describe("srgbToLinear and linearToSrgb", () => {
  test("follow the sRGB transfer curve", () => {
    expect(srgbToLinear(0)).toBe(0);
    expect(srgbToLinear(1)).toBeCloseTo(1, 12);
    // The straight segment near black, then the 2.4 power.
    expect(srgbToLinear(0.02)).toBeCloseTo(0.0015479876160990713, 12);
    expect(srgbToLinear(0.3)).toBeCloseTo(0.07323895587840543, 12);
    expect(srgbToLinear(0.5)).toBeCloseTo(0.21404114048223255, 12);
  });

  test("an RGB value of 0.3 is 7% of the light, not 30%", () => {
    expect(srgbToLinear(0.3)).toBeLessThan(0.08);
  });

  test("are inverses of each other", () => {
    for (const v of [0, 0.001, 0.02, 0.04, 0.05, 0.1, 0.3, 0.5, 0.92, 1])
      expect(linearToSrgb(srgbToLinear(v))).toBeCloseTo(v, 12);
    // Where the standard's two segments join (0.04045) its rounded
    // constants leave a gap of 3e-8, far below any display step.
    expect(linearToSrgb(srgbToLinear(0.04045))).toBeCloseTo(0.04045, 7);
  });
});

describe("rgbOfColorRGBA", () => {
  test("is the first three numbers of the color", () => {
    expect(rgbOfColorRGBA("0.3, 0.3, 0.3, 1")).toEqual([0.3, 0.3, 0.3]);
    expect(rgbOfColorRGBA(" 0, 1,  0,  0.25")).toEqual([0, 1, 0]);
    expect(rgbOfColorRGBA("1, 0.5, 0")).toEqual([1, 0.5, 0]);
  });

  test("accepts a color already parsed into numbers", () => {
    expect(rgbOfColorRGBA([0, 0, 1, 0.75])).toEqual([0, 0, 1]);
  });

  test("is confined to 0…1", () => {
    expect(rgbOfColorRGBA("2, -1, 0.5, 1")).toEqual([1, 0, 0.5]);
  });

  test("is undefined unless there are three numbers", () => {
    expect(rgbOfColorRGBA("1, 0")).toBeUndefined();
    expect(rgbOfColorRGBA("1, x, 0, 1")).toBeUndefined();
    expect(rgbOfColorRGBA("red")).toBeUndefined();
    expect(rgbOfColorRGBA("")).toBeUndefined();
    expect(rgbOfColorRGBA(undefined)).toBeUndefined();
  });
});

describe("mixInLinearLight", () => {
  test("mixes the light of each channel", () => {
    const font: RGB = [1, 0.5, 0];
    const screen: RGB = [0, 0.2, 1];
    const mixed = mixInLinearLight(font, screen, 0.2);
    for (let c = 0; c < 3; c++)
      expect(srgbToLinear(mixed[c])).toBeCloseTo(
        0.2 * srgbToLinear(font[c]) + 0.8 * srgbToLinear(screen[c]),
        12,
      );
  });

  test("runs from the screen color to the font color", () => {
    const atScreen = mixInLinearLight(BLUE, GRAY, 0);
    const atFont = mixInLinearLight(BLUE, GRAY, 1);
    for (let c = 0; c < 3; c++) {
      expect(atScreen[c]).toBeCloseTo(GRAY[c], 12);
      expect(atFont[c]).toBeCloseTo(BLUE[c], 12);
    }
  });

  test("is not the mix of the RGB values", () => {
    // Blue at 0.22 on a 0.3 gray. Mixing the RGB values would give
    // 0.234, 0.234, 0.454.
    const mixed = mixInLinearLight(BLUE, GRAY, 0.22);
    expect(mixed[0]).toBeCloseTo(0.2650868045, 9);
    expect(mixed[1]).toBeCloseTo(0.2650868045, 9);
    expect(mixed[2]).toBeCloseTo(0.5630660783, 9);
  });

  test("text with the screen's luminance keeps it at every transparency", () => {
    // Pure blue is within 1.5% of the luminance of a 0.3 gray.
    const full = luminance(BLUE) / luminance(GRAY) - 1;
    expect(Math.abs(full)).toBeLessThan(0.015);
    for (const t of [0.0365, 0.05, 0.22, 0.5]) {
      const contrast =
        luminance(mixInLinearLight(BLUE, GRAY, t)) / luminance(GRAY) - 1;
      expect(contrast).toBeCloseTo(t * full, 12);
    }
    // Mixing the RGB values instead makes the text 26% darker at 0.22.
    const rgbMix = BLUE.map((c, i) => 0.22 * c + 0.78 * GRAY[i]);
    expect(luminance(rgbMix) / luminance(GRAY) - 1).toBeCloseTo(-0.262, 3);
  });

  test("contrast is proportional to transparency", () => {
    const full = luminance(WHITE) / luminance(GRAY) - 1;
    for (const t of [0.001, 0.01, 0.05, 0.22]) {
      const contrast =
        luminance(mixInLinearLight(WHITE, GRAY, t)) / luminance(GRAY) - 1;
      expect(contrast).toBeCloseTo(t * full, 10);
    }
  });
});

describe("getDrawnFont", () => {
  const SCREEN = "0.3, 0.3, 0.3, 1";

  test("between 0 and 1 the text is drawn opaque, in the mixed color", () => {
    const drawn = getDrawnFont("0, 0, 1, 1", SCREEN, 0.22);
    expect(drawn.opacity).toBe(1);
    // The color keeps full precision, and is itself opaque.
    expect(rgbOfColorRGBA(drawn.colorRGBA)).toEqual(
      mixInLinearLight(BLUE, GRAY, 0.22),
    );
    expect(alphaOfColorRGBA(drawn.colorRGBA)).toBe(1);
  });

  test("at 1 the font color is passed on exactly as specified", () => {
    expect(getDrawnFont("1, 0, 0, 1", SCREEN, 1)).toEqual({
      colorRGBA: "1, 0, 0, 1",
      opacity: 1,
    });
  });

  test("at 0 nothing is drawn", () => {
    expect(getDrawnFont("1, 0, 0, 1", SCREEN, 0)).toEqual({
      colorRGBA: "1, 0, 0, 1",
      opacity: 0,
    });
  });

  test("the screen color is not needed at 0 or 1", () => {
    expect(getDrawnFont("1, 0, 0, 1", undefined, 1).opacity).toBe(1);
    expect(getDrawnFont("1, 0, 0, 1", undefined, 0).opacity).toBe(0);
  });

  test("takes the effective transparency: fontTransparency times A", () => {
    const font = "0, 0, 1, 0.5";
    const drawn = getDrawnFont(font, SCREEN, getFontOpacity(font, 0.1));
    expect(drawn.opacity).toBe(1);
    expect(rgbOfColorRGBA(drawn.colorRGBA)).toEqual(
      mixInLinearLight(BLUE, GRAY, 0.05),
    );
  });

  test("two transparencies closer than 1/255 give different colors", () => {
    const a = rgbOfColorRGBA(
      getDrawnFont("1, 1, 1, 1", SCREEN, 0.01).colorRGBA,
    );
    const b = rgbOfColorRGBA(
      getDrawnFont("1, 1, 1, 1", SCREEN, 0.0101).colorRGBA,
    );
    expect(b![0] - a![0]).toBeGreaterThan(0);
    expect(b![0] - a![0]).toBeLessThan(1 / 255);
  });

  test("the transparency is confined to 0…1", () => {
    expect(getDrawnFont("1, 0, 0, 1", SCREEN, 3).opacity).toBe(1);
    expect(getDrawnFont("1, 0, 0, 1", SCREEN, 3).colorRGBA).toBe("1, 0, 0, 1");
    expect(getDrawnFont("1, 0, 0, 1", SCREEN, -3).opacity).toBe(0);
  });

  test("an unusable transparency leaves the font color as specified", () => {
    expect(getDrawnFont("1, 0, 0, 1", SCREEN, NaN)).toEqual({
      colorRGBA: "1, 0, 0, 1",
      opacity: 1,
    });
  });

  test("a color that cannot be mixed is left to the stim's own opacity", () => {
    expect(getDrawnFont("red", SCREEN, 0.5)).toEqual({
      colorRGBA: "red",
      opacity: 0.5,
    });
    expect(getDrawnFont("1, 0, 0, 1", "", 0.5)).toEqual({
      colorRGBA: "1, 0, 0, 1",
      opacity: 0.5,
    });
  });
});

// Text whose transparency is the fixed value in the table: ordinary
// reading (the Paragraph of readingAddons.js).
describe("getConditionDrawnFont", () => {
  const SCREEN = "0.25, 0.25, 0.25, 1";

  test("draws the font color at the condition's fixed fontTransparency", () => {
    useGlossary(["fontTransparency"]);
    const reader = readerOf({
      fontTransparency: 0.32,
      screenColorRGBA: SCREEN,
    });
    expect(getConditionDrawnFont(reader, BC, "1, 0, 0, 1")).toEqual({
      ...getDrawnFont("1, 0, 0, 1", SCREEN, 0.32),
      fontTransparency: 0.32,
      fontOpacity: 0.32,
    });
  });

  test("is the same drawing that rsvpReading gets from getDrawnFont", () => {
    useGlossary(["fontTransparency"]);
    const drawn = getConditionDrawnFont(
      readerOf({ fontTransparency: 0.1, screenColorRGBA: SCREEN }),
      BC,
      "0, 0, 1, 1",
    );
    expect(drawn.opacity).toBe(1);
    expect(rgbOfColorRGBA(drawn.colorRGBA)).toEqual(
      mixInLinearLight([0, 0, 1], [0.25, 0.25, 0.25], 0.1),
    );
  });

  test("the effective transparency is fontTransparency times A", () => {
    useGlossary(["fontTransparency"]);
    const drawn = getConditionDrawnFont(
      readerOf({ fontTransparency: 0.1, screenColorRGBA: SCREEN }),
      BC,
      "0, 0, 1, 0.5",
    );
    expect(drawn.fontTransparency).toBe(0.1);
    expect(drawn.fontOpacity).toBeCloseTo(0.05, 12);
    expect(rgbOfColorRGBA(drawn.colorRGBA)).toEqual(
      mixInLinearLight([0, 0, 1], [0.25, 0.25, 0.25], drawn.fontOpacity),
    );
  });

  test("at fontTransparency 1 the font color is shown as specified", () => {
    useGlossary(["fontTransparency"]);
    expect(
      getConditionDrawnFont(
        readerOf({ fontTransparency: 1, screenColorRGBA: SCREEN }),
        BC,
        "1, 1, 1, 1",
      ),
    ).toEqual({
      colorRGBA: "1, 1, 1, 1",
      opacity: 1,
      fontTransparency: 1,
      fontOpacity: 1,
    });
  });

  test("at fontTransparency 0 nothing is drawn", () => {
    useGlossary(["fontTransparency"]);
    expect(
      getConditionDrawnFont(
        readerOf({ fontTransparency: 0, screenColorRGBA: SCREEN }),
        BC,
        "1, 1, 1, 1",
      ).opacity,
    ).toBe(0);
  });

  test("an experiment compiled before fontTransparency existed is unchanged", () => {
    useGlossary([]);
    // fontTransparency is not read at all: reading it would throw.
    expect(
      getConditionDrawnFont(
        readerOf({ screenColorRGBA: SCREEN }),
        BC,
        "1, 0, 0, 1",
      ),
    ).toEqual({
      colorRGBA: "1, 0, 0, 1",
      opacity: 1,
      fontTransparency: 1,
      fontOpacity: 1,
    });
  });
});
