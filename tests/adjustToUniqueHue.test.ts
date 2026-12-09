/**
 * adjustToUniqueHue (components/adjustToUniqueHue.ts).
 *
 * The participant finds a unique hue: a red, yellow, green or blue that
 * looks purely that color. A steady disk has the CIELAB lightness of the
 * screen and a fixed chroma, and a slider sets its hue angle along an arc of
 * 90 deg. The chroma is 95% of the greatest that every hue of the arc can
 * have within the sRGB gamut, so no color of the arc is ever clipped. A
 * block yields, per condition, the circular mean of the hue angles and the
 * color that it gives, which is saved under the name of the hue, e.g.
 * UniqueRed (see colorVariables.test.ts).
 *
 * What the participant sees and does (components/adjustToUniqueHueTrial.js)
 * needs a browser, so it is not tested here.
 */
import { initGlossary } from "../parameters/glossaryRegistry";
import type { GlossaryData } from "../../source/components/types";
import { srgbToLinear } from "../components/fontTransparency";
import {
  D65_WHITE_XYZ,
  MIN_CHROMA,
  UNIQUE_HUES,
  beginUniqueHueBlock,
  circularMeanDeg,
  colorAtHue,
  hueArcIsUsable,
  hueArcOf,
  hueAtPosition,
  isAdjustToUniqueHueTask,
  isInSrgbGamut,
  labToSrgb,
  lchToSrgb,
  maxChromaAtHue,
  meanHueDeg,
  opaqueColorRGBACell,
  recordUniqueHueSetting,
  resetUniqueHueForTests,
  safeChromaOf,
  srgbToLab,
  summarizeUniqueHueBlock,
  uniqueHueOfTask,
  type HueArc,
} from "../components/adjustToUniqueHue";
import {
  fontColorOf,
  resetColorVariablesForTests,
} from "../components/colorVariables";
import { ExperimentTable } from "../preprocess/experimentTable";
import { TABLE_CHECKS } from "../preprocess/validateExperimentTable";

type RGB = [number, number, number];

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

const GRAY = "0.5, 0.5, 0.5, 1";
const DEFAULT_SCREEN = "0.92, 0.92, 0.92, 1";
const RED = "adjustToUniqueRed";
const YELLOW = "adjustToUniqueYellow";
const GREEN = "adjustToUniqueGreen";
const BLUE = "adjustToUniqueBlue";
const TASKS = [RED, YELLOW, GREEN, BLUE];

/** The arc of a task on a screen that is known to give one. */
const arcOf = (task: string, screenColorRGBA = GRAY): HueArc =>
  hueArcOf(task, screenColorRGBA)!;

/** The CIELAB chroma and hue angle (deg, 0…360) of an sRGB color. */
const chromaAndHueOf = (rgb: RGB) => {
  const [, a, b] = srgbToLab(rgb);
  return {
    chroma: Math.hypot(a, b),
    hueDeg: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360,
  };
};

/** The luminance Y (white = 1) of an sRGB color. */
const luminanceOf = (rgb: RGB) => {
  const [r, g, b] = rgb.map(srgbToLinear);
  return 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
};

beforeEach(() => {
  resetUniqueHueForTests();
  resetColorVariablesForTests();
});

describe("the four tasks", () => {
  test("each asks for a hue, saved under the name of the hue", () => {
    expect(
      TASKS.map((task) => [task, uniqueHueOfTask(task)!.colorName]),
    ).toEqual([
      [RED, "UniqueRed"],
      [YELLOW, "UniqueYellow"],
      [GREEN, "UniqueGreen"],
      [BLUE, "UniqueBlue"],
    ]);
    for (const task of TASKS) expect(isAdjustToUniqueHueTask(task)).toBe(true);
  });

  test("no other task asks for a hue", () => {
    for (const other of [
      "adjust",
      "adjustToEquiluminance",
      "identify",
      "adjustToUniqueHue",
      "adjustToUniquePurple",
      "adjusttouniquered",
      "",
      undefined,
      null,
      true,
    ]) {
      expect(uniqueHueOfTask(other)).toBeUndefined();
      expect(isAdjustToUniqueHueTask(other)).toBe(false);
    }
  });

  test("nor does a cell that also names another task", () => {
    expect(isAdjustToUniqueHueTask("adjustToUniqueRed,identify")).toBe(false);
  });

  test("each slider is an arc of 90 deg around where the hue is expected", () => {
    const arcs = Object.fromEntries(
      UNIQUE_HUES.map((hue) => [hue.task, [hue.hueMinDeg, hue.hueMaxDeg]]),
    );
    expect(arcs).toEqual({
      [RED]: [-20, 70],
      [YELLOW]: [45, 135],
      [GREEN]: [115, 205],
      [BLUE]: [205, 295],
    });
    const expected: Record<string, number> = {
      [RED]: 25,
      [YELLOW]: 90,
      [GREEN]: 160,
      [BLUE]: 250,
    };
    for (const hue of UNIQUE_HUES) {
      expect(hue.hueMaxDeg - hue.hueMinDeg).toBe(90);
      expect((hue.hueMinDeg + hue.hueMaxDeg) / 2).toBe(expected[hue.task]);
    }
  });

  test("an arc that crosses 0 deg keeps going, rather than jumping to 360", () => {
    for (const hue of UNIQUE_HUES)
      expect(hue.hueMaxDeg).toBeGreaterThan(hue.hueMinDeg);
    expect(uniqueHueOfTask(RED)!.hueMinDeg).toBeLessThan(0);
  });
});

describe("sRGB and CIELAB (D65)", () => {
  /** [L*, a*, b*] to two decimals, as the specification gives them. */
  const lab2 = (rgb: RGB) =>
    srgbToLab(rgb).map((x) => Math.round(x * 100) / 100 + 0);

  test("the white is D65", () => {
    expect(D65_WHITE_XYZ).toEqual([0.95047, 1, 1.08883]);
  });

  test("known colors have their known CIELAB values", () => {
    expect(lab2([0, 0, 0])).toEqual([0, 0, 0]);
    expect(lab2([1, 1, 1])).toEqual([100, 0, 0]);
    expect(lab2([0.5, 0.5, 0.5])).toEqual([53.39, 0, 0]);
    expect(lab2([1, 0, 0])).toEqual([53.24, 80.09, 67.2]);
    expect(lab2([0, 1, 0])).toEqual([87.73, -86.18, 83.18]);
    expect(lab2([0, 0, 1])).toEqual([32.3, 79.19, -107.86]);
  });

  test("a gray has no chroma, whatever its lightness", () => {
    for (const gray of [0.1, 0.35, 0.5, 0.92]) {
      const [, a, b] = srgbToLab([gray, gray, gray]);
      expect(Math.hypot(a, b)).toBeLessThan(1e-3);
    }
  });

  test("the two conversions undo each other", () => {
    // To about a millionth: the two matrices are given to seven digits.
    for (const rgb of [
      [0.2, 0.4, 0.6],
      [0.9, 0.1, 0.3],
      [0.02, 0.01, 0.03],
      [0.5, 0.5, 0.5],
    ] as RGB[])
      labToSrgb(srgbToLab(rgb)).forEach((channel, i) =>
        expect(channel).toBeCloseTo(rgb[i], 5),
      );
  });

  test("a color outside the gamut is not clipped: its channels leave 0…1", () => {
    // More chroma than any red of this lightness has.
    const [r, g, b] = lchToSrgb(50, 150, 30);
    expect(r).toBeGreaterThan(1);
    expect(Math.min(g, b)).toBeLessThan(0);
    expect(isInSrgbGamut([r, g, b])).toBe(false);
  });

  test("lchToSrgb puts the chroma at the hue angle", () => {
    const { chroma, hueDeg } = chromaAndHueOf(lchToSrgb(60, 20, 250));
    expect(chroma).toBeCloseTo(20, 4);
    expect(hueDeg).toBeCloseTo(250, 4);
    // Angles are continuous: -20 deg is 340 deg.
    lchToSrgb(60, 20, -20).forEach((channel, i) =>
      expect(channel).toBeCloseTo(lchToSrgb(60, 20, 340)[i], 12),
    );
  });
});

describe("isInSrgbGamut", () => {
  test("every channel is from 0 to 1, inclusive", () => {
    expect(isInSrgbGamut([0, 0.5, 1])).toBe(true);
    expect(isInSrgbGamut([0, 0, 0])).toBe(true);
    expect(isInSrgbGamut([1, 1, 1])).toBe(true);
  });

  test("a channel beyond either end is outside, however slightly", () => {
    expect(isInSrgbGamut([-1e-9, 0.5, 0.5])).toBe(false);
    expect(isInSrgbGamut([0.5, 1 + 1e-9, 0.5])).toBe(false);
  });

  test("so is a channel that is not a number", () => {
    expect(isInSrgbGamut([NaN, 0.5, 0.5])).toBe(false);
    expect(isInSrgbGamut([0.5, Infinity, 0.5])).toBe(false);
  });
});

describe("maxChromaAtHue", () => {
  test("is the edge of the gamut: inside at that chroma, outside just beyond", () => {
    for (const lightness of [30, 53.39, 80])
      for (const hueDeg of [-20, 25, 90, 160, 250, 295]) {
        const chroma = maxChromaAtHue(lightness, hueDeg);
        expect(chroma).toBeGreaterThan(1);
        expect(isInSrgbGamut(lchToSrgb(lightness, chroma, hueDeg))).toBe(true);
        expect(
          isInSrgbGamut(lchToSrgb(lightness, chroma + 0.001, hueDeg)),
        ).toBe(false);
      }
  });

  test("the sRGB primaries lie on it", () => {
    for (const primary of [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ] as RGB[]) {
      const [lightness] = srgbToLab(primary);
      const { chroma, hueDeg } = chromaAndHueOf(primary);
      expect(maxChromaAtHue(lightness, hueDeg)).toBeCloseTo(chroma, 2);
    }
  });

  test("black and white have no room for chroma", () => {
    for (const hueDeg of [25, 90, 160, 250]) {
      expect(maxChromaAtHue(0, hueDeg)).toBeLessThan(0.001);
      expect(maxChromaAtHue(100, hueDeg)).toBeLessThan(0.001);
    }
  });

  test("is zero for a lightness that no sRGB gray has", () => {
    expect(maxChromaAtHue(120, 90)).toBe(0);
    expect(maxChromaAtHue(-10, 90)).toBe(0);
    expect(maxChromaAtHue(NaN, 90)).toBe(0);
  });
});

describe("safeChromaOf", () => {
  const LIGHTNESS = srgbToLab([0.5, 0.5, 0.5])[0];

  test("the chroma is 95% of the greatest that the arc allows", () => {
    for (const { hueMinDeg, hueMaxDeg } of UNIQUE_HUES) {
      const { chroma, chromaMax } = safeChromaOf(
        LIGHTNESS,
        hueMinDeg,
        hueMaxDeg,
      );
      expect(chroma).toBeCloseTo(0.95 * chromaMax, 12);
    }
  });

  test("the greatest is that of the hue of the arc with the least room", () => {
    for (const { hueMinDeg, hueMaxDeg } of UNIQUE_HUES) {
      const { chromaMax } = safeChromaOf(LIGHTNESS, hueMinDeg, hueMaxDeg);
      let least = Infinity;
      for (let hueDeg = hueMinDeg; hueDeg <= hueMaxDeg; hueDeg += 1)
        least = Math.min(least, maxChromaAtHue(LIGHTNESS, hueDeg));
      // No hue has less room, and the hue with the least is found to
      // within what 1 deg can hide.
      expect(chromaMax).toBeLessThanOrEqual(least);
      expect(chromaMax).toBeGreaterThan(least - 0.5);
    }
  });

  test("so every hue of the arc is within the gamut, between the hues checked too", () => {
    for (const lightness of [20, LIGHTNESS, 75, 93])
      for (const { hueMinDeg, hueMaxDeg } of UNIQUE_HUES) {
        const { chroma } = safeChromaOf(lightness, hueMinDeg, hueMaxDeg);
        // 0.013 deg falls between the 0.1 deg at which the arc is checked.
        for (let hueDeg = hueMinDeg; hueDeg <= hueMaxDeg; hueDeg += 0.013)
          expect(isInSrgbGamut(lchToSrgb(lightness, chroma, hueDeg))).toBe(
            true,
          );
        expect(isInSrgbGamut(lchToSrgb(lightness, chroma, hueMaxDeg))).toBe(
          true,
        );
      }
  });

  test("on a mid-gray screen, red and yellow get about twice the chroma of green and blue", () => {
    const chromaOf = (task: string) =>
      Math.round(arcOf(task, GRAY).chroma * 10) / 10;
    expect(TASKS.map(chromaOf)).toEqual([61.2, 55.8, 29.8, 29.5]);
  });

  test("the same arc gets the same answer", () => {
    expect(safeChromaOf(LIGHTNESS, 45, 135)).toBe(
      safeChromaOf(LIGHTNESS, 45, 135),
    );
  });
});

describe("the arc of a condition", () => {
  test("has the lightness of the screen color", () => {
    for (const screen of ["0.2, 0.2, 0.2, 1", GRAY, "0.3, 0.5, 0.7, 1"]) {
      const arc = arcOf(RED, screen);
      const rgb = screen.split(",").slice(0, 3).map(Number) as RGB;
      expect(arc.screenRGB).toEqual(rgb);
      expect(arc.lightness).toBe(srgbToLab(rgb)[0]);
    }
    expect(arcOf(RED, GRAY).lightness).toBeCloseTo(53.39, 2);
  });

  test("the A of the screen color does not matter: the screen ignores it", () => {
    expect(arcOf(BLUE, "0.5, 0.5, 0.5, 0.3")).toEqual(arcOf(BLUE, GRAY));
    expect(arcOf(BLUE, "0.5, 0.5, 0.5")).toEqual(arcOf(BLUE, GRAY));
  });

  test("has the task's hue, name and ends", () => {
    const arc = arcOf(GREEN);
    expect(arc.task).toBe(GREEN);
    expect(arc.colorName).toBe("UniqueGreen");
    expect([arc.hueMinDeg, arc.hueMaxDeg]).toEqual([115, 205]);
  });

  test("is undefined unless the task asks for a hue and the screen is a color", () => {
    expect(hueArcOf("adjustToEquiluminance", GRAY)).toBeUndefined();
    expect(hueArcOf("identify", GRAY)).toBeUndefined();
    expect(hueArcOf(RED, "gray")).toBeUndefined();
    expect(hueArcOf(RED, "")).toBeUndefined();
    expect(hueArcOf(RED, undefined)).toBeUndefined();
  });

  describe("the slider", () => {
    test("sets the hue angle in proportion to its position", () => {
      const arc = arcOf(YELLOW);
      expect(hueAtPosition(arc, 0)).toBe(45);
      expect(hueAtPosition(arc, 1)).toBe(135);
      expect(hueAtPosition(arc, 0.5)).toBe(90);
      expect(hueAtPosition(arc, 0.25)).toBe(67.5);
      // Red starts below zero.
      expect(hueAtPosition(arcOf(RED), 0)).toBe(-20);
      expect(hueAtPosition(arcOf(RED), 0.5)).toBe(25);
    });

    test("changes only the hue: lightness and chroma stay the same", () => {
      for (const task of TASKS) {
        const arc = arcOf(task);
        for (let position = 0; position <= 1; position += 0.05) {
          const hueDeg = hueAtPosition(arc, position);
          const rgb = colorAtHue(arc, hueDeg)!;
          const [lightness] = srgbToLab(rgb);
          const { chroma, hueDeg: shown } = chromaAndHueOf(rgb);
          expect(lightness).toBeCloseTo(arc.lightness, 4);
          expect(chroma).toBeCloseTo(arc.chroma, 4);
          expect(shown).toBeCloseTo((hueDeg + 360) % 360, 4);
        }
      }
    });

    test("so every color of the slider has the luminance of the screen", () => {
      for (const task of TASKS) {
        const arc = arcOf(task, "0.35, 0.35, 0.35, 1");
        const screenLuminance = luminanceOf(arc.screenRGB);
        for (let position = 0; position <= 1; position += 0.1)
          expect(
            luminanceOf(colorAtHue(arc, hueAtPosition(arc, position))!),
          ).toBeCloseTo(screenLuminance, 6);
      }
    });

    test("yellow goes from a reddish yellow to a greenish yellow", () => {
      const arc = arcOf(YELLOW);
      const [redR, redG] = colorAtHue(arc, hueAtPosition(arc, 0))!;
      const [greenR, greenG] = colorAtHue(arc, hueAtPosition(arc, 1))!;
      expect(redR).toBeGreaterThan(redG);
      expect(greenG).toBeGreaterThan(greenR);
    });

    test("no color is clipped, or rounded to 8 bits", () => {
      const arc = arcOf(BLUE);
      const rgb = colorAtHue(arc, 251.234)!;
      expect(rgb).toEqual(lchToSrgb(arc.lightness, arc.chroma, 251.234));
      for (const channel of rgb)
        expect(Number.isInteger(channel * 255)).toBe(false);
    });

    test("a color outside the gamut is not given at all", () => {
      const beyond = { ...arcOf(RED), chroma: 2 * arcOf(RED).chromaMax };
      expect(colorAtHue(beyond, 25)).toBeUndefined();
    });
  });

  describe("needs a screen that leaves room for chroma", () => {
    const usable = (task: string, screen: string) =>
      hueArcIsUsable(arcOf(task, screen));

    test("a mid-gray screen does, for every hue", () => {
      for (const task of TASKS)
        for (const screen of ["0.2, 0.2, 0.2, 1", "0.35, 0.35, 0.35, 1", GRAY])
          expect(usable(task, screen)).toBe(true);
    });

    test("black and white do not", () => {
      for (const task of TASKS) {
        expect(usable(task, "0, 0, 0, 1")).toBe(false);
        expect(usable(task, "1, 1, 1, 1")).toBe(false);
      }
    });

    test("nor does a screen that is nearly black or nearly white", () => {
      for (const task of TASKS) {
        expect(usable(task, "0.03, 0.03, 0.03, 1")).toBe(false);
        expect(usable(task, "0.99, 0.99, 0.99, 1")).toBe(false);
      }
    });

    test("how near depends on the hue: green keeps its chroma closest to white", () => {
      const nearWhite = "0.97, 0.97, 0.97, 1";
      expect(usable(GREEN, nearWhite)).toBe(true);
      for (const task of [RED, YELLOW, BLUE])
        expect(usable(task, nearWhite)).toBe(false);
    });

    test("the chroma must be at least MIN_CHROMA", () => {
      expect(MIN_CHROMA).toBe(5);
      const arc = arcOf(RED);
      expect(hueArcIsUsable({ ...arc, chroma: MIN_CHROMA })).toBe(true);
      expect(hueArcIsUsable({ ...arc, chroma: MIN_CHROMA - 0.01 })).toBe(false);
    });

    test("the default screen, a light gray, leaves a little: a pale disk", () => {
      const chromas = TASKS.map(
        (task) => Math.round(arcOf(task, DEFAULT_SCREEN).chroma * 10) / 10,
      );
      expect(chromas).toEqual([9.1, 9.9, 24.9, 10.2]);
      for (const task of TASKS) expect(usable(task, DEFAULT_SCREEN)).toBe(true);
    });
  });
});

describe("opaqueColorRGBACell", () => {
  test("writes the color like a fontColorRGBA cell, opaque", () => {
    expect(opaqueColorRGBACell([0.25, 0.5, 1])).toBe("0.25, 0.5, 1, 1");
    expect(opaqueColorRGBACell([0.1234567891, 0, 0.7])).toBe(
      "0.123457, 0, 0.7, 1",
    );
  });
});

describe("circularMeanDeg", () => {
  test("of angles that are close is their ordinary mean", () => {
    expect(circularMeanDeg([20, 30])).toBeCloseTo(25, 10);
    expect(circularMeanDeg([250])).toBeCloseTo(250 - 360, 10);
    expect(circularMeanDeg([10, 20, 30])).toBeCloseTo(20, 10);
  });

  test("goes the short way around: the mean of 350 and 10 is 0, not 180", () => {
    expect(circularMeanDeg([350, 10])).toBeCloseTo(0, 10);
    expect(circularMeanDeg([-10, 10])).toBeCloseTo(0, 10);
    expect(circularMeanDeg([340, 380])).toBeCloseTo(0, 10);
  });

  test("an angle counts the same however it is written", () => {
    expect(circularMeanDeg([-20, 40])).toBeCloseTo(
      circularMeanDeg([340, 400]),
      10,
    );
  });

  test("is NaN for no angles", () => {
    expect(circularMeanDeg([])).toBeNaN();
  });
});

describe("meanHueDeg", () => {
  test("is the circular mean, written the way the arc writes its angles", () => {
    expect(meanHueDeg(arcOf(BLUE), [240, 260])).toBeCloseTo(250, 10);
    expect(meanHueDeg(arcOf(YELLOW), [80, 90, 100])).toBeCloseTo(90, 10);
    // Red's arc runs from -20 to 70, so its mean can be below zero.
    expect(meanHueDeg(arcOf(RED), [-15, -5])).toBeCloseTo(-10, 10);
    expect(meanHueDeg(arcOf(RED), [-10, 10])).toBeCloseTo(0, 10);
  });

  test("stays on the arc, at either end of it", () => {
    for (const task of TASKS) {
      const arc = arcOf(task);
      expect(meanHueDeg(arc, [arc.hueMinDeg, arc.hueMinDeg])).toBeCloseTo(
        arc.hueMinDeg,
        10,
      );
      expect(meanHueDeg(arc, [arc.hueMaxDeg])).toBeCloseTo(arc.hueMaxDeg, 10);
    }
  });
});

describe("a block's results", () => {
  /** A setting of the hue angle, by a condition with this task. */
  const setting = (
    block: number,
    blockCondition: string,
    task: string,
    hueDeg: number,
    screenColorRGBA = GRAY,
  ) =>
    recordUniqueHueSetting({
      block,
      blockCondition,
      arc: arcOf(task, screenColorRGBA),
      hueDeg,
    });
  /** The color that a later condition gets for fontColorRGBA = name. */
  const colorNamed = (name: string) =>
    fontColorOf(
      {
        read: (parameter: string) =>
          parameter === "fontColorRGBA" ? name : "",
      },
      "9_1",
    ).colorRGBA;
  const rgbOf = (cell: string) =>
    cell.split(",").slice(0, 3).map(Number) as RGB;

  beforeEach(() => useGlossary({ fontColorRGBA: "0, 0, 0, 1" }));

  test("each condition gets the circular mean of its hues, and the color that gives", () => {
    // Interleaved, as the trials are.
    setting(1, "1_1", RED, 20);
    setting(1, "1_2", BLUE, 240);
    setting(1, "1_1", RED, 30);
    setting(1, "1_2", BLUE, 250);
    setting(1, "1_2", BLUE, 260);

    const [red, blue] = summarizeUniqueHueBlock(1);
    expect(red.blockCondition).toBe("1_1");
    expect(red.settings).toEqual([20, 30]);
    expect(red.hueMeanDeg).toBeCloseTo(25, 10);
    expect(red.colorRGBA).toBe(
      opaqueColorRGBACell(colorAtHue(arcOf(RED), red.hueMeanDeg)!),
    );

    expect(blue.blockCondition).toBe("1_2");
    expect(blue.settings).toEqual([240, 250, 260]);
    expect(blue.hueMeanDeg).toBeCloseTo(250, 10);
    expect(blue.colorRGBA).toBe(
      opaqueColorRGBACell(colorAtHue(arcOf(BLUE), blue.hueMeanDeg)!),
    );
  });

  test("the color has the mean hue, at the lightness and chroma of the slider", () => {
    setting(1, "1_1", GREEN, 150);
    setting(1, "1_1", GREEN, 170);
    const [green] = summarizeUniqueHueBlock(1);
    const arc = arcOf(GREEN);
    const rgb = rgbOf(green.colorRGBA);
    const { chroma, hueDeg } = chromaAndHueOf(rgb);
    expect(hueDeg).toBeCloseTo(160, 3);
    expect(chroma).toBeCloseTo(arc.chroma, 3);
    expect(srgbToLab(rgb)[0]).toBeCloseTo(arc.lightness, 3);
    // Opaque, and within the gamut.
    expect(green.colorRGBA.split(",").map(Number)[3]).toBe(1);
    expect(isInSrgbGamut(rgb)).toBe(true);
  });

  test("the mean of red hues on both sides of 0 deg is between them", () => {
    setting(1, "1_1", RED, -12);
    setting(1, "1_1", RED, 4);
    const [red] = summarizeUniqueHueBlock(1);
    expect(red.hueMeanDeg).toBeCloseTo(-4, 10);
  });

  test("the color is saved under the name of the hue, when the block ends", () => {
    setting(1, "1_1", RED, 25);
    // Not before the block ends.
    expect(colorNamed("UniqueRed")).toBeUndefined();
    const [red] = summarizeUniqueHueBlock(1);
    expect(red.colorName).toBe("UniqueRed");
    expect(colorNamed("UniqueRed")).toBe(red.colorRGBA);
    // Only that name.
    expect(colorNamed("UniqueBlue")).toBeUndefined();
  });

  test("one block can measure all four hues", () => {
    setting(1, "1_1", RED, 25);
    setting(1, "1_2", YELLOW, 90);
    setting(1, "1_3", GREEN, 160);
    setting(1, "1_4", BLUE, 250);
    expect(summarizeUniqueHueBlock(1).map((s) => s.colorName)).toEqual([
      "UniqueRed",
      "UniqueYellow",
      "UniqueGreen",
      "UniqueBlue",
    ]);
    for (const name of [
      "UniqueRed",
      "UniqueYellow",
      "UniqueGreen",
      "UniqueBlue",
    ])
      expect(colorNamed(name)).toBeDefined();
  });

  test("the color depends on the screen it was measured on", () => {
    setting(1, "1_1", RED, 25, "0.3, 0.3, 0.3, 1");
    const [dark] = summarizeUniqueHueBlock(1);
    setting(2, "2_1", RED, 25, GRAY);
    const [mid] = summarizeUniqueHueBlock(2);
    expect(dark.colorRGBA).not.toBe(mid.colorRGBA);
    expect(srgbToLab(rgbOf(dark.colorRGBA))[0]).toBeCloseTo(
      srgbToLab([0.3, 0.3, 0.3])[0],
      3,
    );
  });

  test("a block's results come only from its own settings", () => {
    setting(1, "1_1", RED, 25);
    setting(2, "2_1", BLUE, 250);
    expect(summarizeUniqueHueBlock(2).map((s) => s.blockCondition)).toEqual([
      "2_1",
    ]);
    expect(summarizeUniqueHueBlock(3)).toEqual([]);
    // A block that has not ended has saved nothing.
    expect(colorNamed("UniqueRed")).toBeUndefined();
  });

  test("a condition without a setting has no result", () => {
    setting(1, "1_2", BLUE, 250);
    expect(summarizeUniqueHueBlock(1).map((s) => s.blockCondition)).toEqual([
      "1_2",
    ]);
  });

  test("a block that starts again forgets the settings of its abandoned run", () => {
    setting(1, "1_1", RED, 60);
    setting(2, "2_1", BLUE, 250);
    beginUniqueHueBlock(1);
    setting(1, "1_1", RED, 20);
    const [red] = summarizeUniqueHueBlock(1);
    expect(red.settings).toEqual([20]);
    // The other block keeps its settings.
    expect(summarizeUniqueHueBlock(2)[0].settings).toEqual([250]);
  });

  test("measured again in a later block, a hue keeps the later result", () => {
    setting(1, "1_1", RED, 20);
    summarizeUniqueHueBlock(1);
    setting(2, "2_1", RED, 30);
    const [later] = summarizeUniqueHueBlock(2);
    expect(colorNamed("UniqueRed")).toBe(later.colorRGBA);
  });
});

describe("the compiler", () => {
  const check = (name: string) => TABLE_CHECKS.find((c) => c.name === name)!;
  const table = (rows: string[][]) => new ExperimentTable(rows);
  const alertsOf = (rows: string[][], checkName: string) =>
    check(checkName)(table(rows));
  const names = (rows: string[][], checkName: string) =>
    alertsOf(rows, checkName).map((alert) => alert.name);
  /** An alert's message or hint as the scientist reads it, without markup. */
  const plain = (html: string) => html.replace(/<[^>]+>/g, "");

  beforeEach(() =>
    useGlossary({
      block: "",
      blockShuffleGroups1: "",
      fontColorName: "",
      fontColorRGBA: "0, 0, 0, 1",
      screenColorRGBA: DEFAULT_SCREEN,
      targetKind: "",
      targetTask: "",
    }),
  );

  test("a unique hue condition needs no targetKind", () => {
    expect(
      names(
        [
          ["block", "", "1", "1", "1", "1"],
          ["targetKind", "", "", "", "", ""],
          ["targetTask", "", RED, YELLOW, GREEN, BLUE],
        ],
        "checkTargetKindPresent",
      ),
    ).toEqual([]);
  });

  describe("a block is all unique hue tasks or none of them", () => {
    const SHARES = "A unique hue task shares a block with another task";
    /** What the compiler says of these tasks, all in block 1 unless told. */
    const alertsFor = (tasks: string[], blocks = tasks.map(() => "1")) =>
      alertsOf(
        [
          ["block", "", ...blocks],
          ["targetTask", "", ...tasks],
        ],
        "checkBlockUniqueValuesConsistent",
      );

    test("the four tasks may share a block, in any mix", () => {
      expect(alertsFor([RED, YELLOW, GREEN, BLUE])).toEqual([]);
      expect(alertsFor([RED, RED])).toEqual([]);
      expect(alertsFor([BLUE])).toEqual([]);
      // Each block is judged by itself.
      expect(alertsFor([RED, "identify"], ["1", "2"])).toEqual([]);
    });

    test("another task in their block is an error, which names the conditions that have one", () => {
      const [alert, ...rest] = alertsFor(
        [RED, "identify", BLUE, "adjust", "identify"],
        ["1", "1", "1", "1", "2"],
      );
      expect(rest).toEqual([]);
      expect(alert.name).toBe(SHARES);
      expect(alert.parameters).toEqual(["targetTask"]);
      expect(plain(alert.message)).toBe(
        "The unique hue tasks (targetTask=adjustToUniqueRed, adjustToUniqueYellow, adjustToUniqueGreen, and adjustToUniqueBlue) are a kind of trial of their own, and a block is all one kind of trial. Every condition of their block must have one of those tasks, and no other.",
      );
      expect(plain(alert.hint)).toBe(
        "Check columns D and F. Set targetTask to one of those tasks there, or move those conditions to another block.",
      );
    });

    test("a condition with no task has another task", () => {
      const [alert, ...rest] = alertsFor([YELLOW, ""]);
      expect(rest).toEqual([]);
      expect(alert.name).toBe(SHARES);
      expect(plain(alert.hint)).toBe(
        "Check column D. Set targetTask to one of those tasks there, or move that condition to another block.",
      );
    });

    test("so does a condition that names another task beside it", () => {
      const [alert, ...rest] = alertsFor(["adjustToUniqueRed,identify"]);
      expect(rest).toEqual([]);
      expect(alert.name).toBe(SHARES);
      expect(plain(alert.hint)).toContain("Check column C.");
    });

    test("adjustToEquiluminance is another kind of trial, so each objects to the other", () => {
      expect(
        alertsFor([RED, "adjustToEquiluminance"]).map((alert) => [
          alert.name,
          plain(alert.hint).split(".")[0],
        ]),
      ).toEqual([
        [
          "adjustToEquiluminance shares a block with another task",
          "Check column C",
        ],
        [SHARES, "Check column D"],
      ]);
    });
  });

  describe("the name of a unique hue is a color name", () => {
    const colorNames = (rows: string[][]) => names(rows, "checkFontColorNames");

    test("a later block can use it", () => {
      expect(
        colorNames([
          ["block", "", "1", "1", "2", "2"],
          ["fontColorRGBA", "", "", "", "UniqueRed", "UniqueBlue"],
          ["targetTask", "", RED, BLUE, "identify", "identify"],
        ]),
      ).toEqual([]);
    });

    test("its own block cannot, nor an earlier one: it is saved when the block ends", () => {
      const [alert, ...rest] = alertsOf(
        [
          ["block", "", "1", "2", "2"],
          ["fontColorRGBA", "", "UniqueRed", "", "UniqueRed"],
          ["targetTask", "", "identify", RED, BLUE],
        ],
        "checkFontColorNames",
      );
      expect(rest).toEqual([]);
      expect(alert.name).toBe("Color name has no color");
      expect(plain(alert.message)).toContain("saved when block 2 ends");
      expect(plain(alert.hint)).toBe("Check columns C and E.");
    });

    test("without its task, the name has no color, and the error names the task", () => {
      const [alert, ...rest] = alertsOf(
        [
          ["block", "", "1", "2"],
          ["fontColorRGBA", "", "", "UniqueGreen"],
          ["targetTask", "", RED, "identify"],
        ],
        "checkFontColorNames",
      );
      expect(rest).toEqual([]);
      expect(alert.name).toBe("Color name has no color");
      expect(plain(alert.message)).toBe(
        "fontColorRGBA uses the color name UniqueGreen, but no color has that name when it is needed. The color UniqueGreen is saved by targetTask=adjustToUniqueGreen, and no condition has that task.",
      );
    });

    test("a misspelled name gets the likely one", () => {
      const [alert] = alertsOf(
        [
          ["block", "", "1", "2"],
          ["fontColorRGBA", "", "", "UniqeRed"],
          ["targetTask", "", RED, "identify"],
        ],
        "checkFontColorNames",
      );
      expect(alert.name).toBe("Color name has no color");
      expect(plain(alert.hint)).toBe("Check column D. Did you mean UniqueRed?");
    });

    test("fontColorName cannot give that name to another color", () => {
      expect(
        colorNames([
          ["block", "", "1", "2"],
          ["fontColorName", "", "", "UniqueRed"],
          ["fontColorRGBA", "", "", "1, 0, 0, 1"],
          ["targetTask", "", RED, "identify"],
        ]),
      ).toEqual(["Color name is both given and saved"]);
    });

    test("a unique hue can then be adjusted to equiluminance: UniqueRed gives UniqueRedEq", () => {
      const rows = (lastBlock: string) => [
        ["block", "", "1", "2", lastBlock],
        ["fontColorRGBA", "", "", "UniqueRed", "UniqueRedEq"],
        ["targetTask", "", RED, "adjustToEquiluminance", "identify"],
      ];
      expect(colorNames(rows("3"))).toEqual([]);
      // Not in the block that saves it.
      expect(colorNames(rows("2"))).toContain("Color name has no color");
    });

    test("shuffling must keep a use after the block that saves the hue", () => {
      const rows = (groups: string[]) => [
        ["block", "", "1", "2"],
        ["blockShuffleGroups1", "", ...groups],
        ["fontColorRGBA", "", "", "UniqueBlue"],
        ["targetTask", "", BLUE, "identify"],
      ];
      expect(colorNames(rows(["", ""]))).toEqual([]);
      expect(colorNames(rows(["a", "b"]))).toEqual([
        "Shuffling can leave a color name without a color",
      ]);
    });

    test("two conditions of a block that find the same hue leave its color to chance", () => {
      expect(
        colorNames([
          ["block", "", "1", "1", "2"],
          ["fontColorRGBA", "", "", "", "UniqueRed"],
          ["targetTask", "", RED, RED, "identify"],
        ]),
      ).toEqual(["Color name is saved by more than one condition of a block"]);
    });
  });

  describe("the screen must leave room for chroma", () => {
    const TOO = "screenColorRGBA is too dark or too light for a unique hue";
    const alertsFor = (tasks: string[], screens: string[]) =>
      alertsOf(
        [
          ["block", "", ...tasks.map(() => "1")],
          ["screenColorRGBA", "", ...screens],
          ["targetTask", "", ...tasks],
        ],
        "checkUniqueHueScreenColor",
      );

    test("a mid-gray screen is fine", () => {
      expect(
        alertsFor(
          TASKS,
          TASKS.map(() => GRAY),
        ),
      ).toEqual([]);
      expect(alertsFor([RED], ["0.35, 0.35, 0.35, 1"])).toEqual([]);
    });

    test("so is the default screen, though its disk is pale", () => {
      expect(
        alertsFor(
          TASKS,
          TASKS.map(() => ""),
        ),
      ).toEqual([]);
    });

    test("black and white are errors, which say what chroma is left, and what to use", () => {
      const [alert, ...rest] = alertsFor(
        [RED, BLUE, GREEN],
        ["0, 0, 0, 1", GRAY, "1, 1, 1, 1"],
      );
      expect(rest).toEqual([]);
      expect(alert.name).toBe(TOO);
      expect(alert.kind).toBe("error");
      expect(alert.parameters).toEqual(["screenColorRGBA"]);
      expect(plain(alert.message)).toBe(
        "A unique hue trial (targetTask=adjustToUniqueRed, adjustToUniqueYellow, adjustToUniqueGreen, and adjustToUniqueBlue) shows a disk that has the lightness of screenColorRGBA, with the chroma that the display can show for every hue of the slider at that lightness. Near black and near white that is hardly any: here it is less than 5, too little for the hue to be adjusted.",
      );
      expect(plain(alert.hint)).toBe(
        "Check columns C and E, where the chroma would be 0.0 and 0.0. Use a mid-gray screenColorRGBA, such as 0.5, 0.5, 0.5, 1.",
      );
    });

    test("so is a screen that is nearly white", () => {
      const [alert, ...rest] = alertsFor([YELLOW], ["0.98, 0.98, 0.98, 1"]);
      expect(rest).toEqual([]);
      expect(alert.name).toBe(TOO);
      expect(plain(alert.hint)).toContain(
        "Check column C, where the chroma would be 2.3.",
      );
    });

    test("only unique hue conditions are checked", () => {
      expect(
        alertsFor(
          ["identify", "adjustToEquiluminance", "adjust"],
          ["0, 0, 0, 1", "1, 1, 1, 1", "0, 0, 0, 1"],
        ),
      ).toEqual([]);
    });

    test("whether the screen color is a color is for another check to say", () => {
      expect(alertsFor([RED], ["gray"])).toEqual([]);
    });
  });
});
