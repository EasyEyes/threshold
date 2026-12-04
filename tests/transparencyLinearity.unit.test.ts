/**
 * The ColorCAL page's fontTransparency test (protocol Test 10): which
 * levels it presents, and how it compares the readings with a straight
 * line. The logic lives in components/transparencyLinearity.js so it can be
 * checked without PIXI or a photometer; here the photometer is a simulated
 * display.
 *
 * @jest-environment node
 */
import {
  MAX_TRANSPARENCY_LEVELS,
  MIX_LINEAR_LIGHT,
  MIX_RGB_VALUES,
  STEP_MIN_FRACTION,
  analyzeTransparencyLinearity,
  buildTransparencyPlan,
  parseTransparencies,
} from "../components/transparencyLinearity.js";
import { mixInLinearLight } from "../components/fontTransparency";

type RGB = [number, number, number];
type Curve = (value: number) => number;

// The sRGB curve, written out here so that the simulated display does not
// lean on the app's own copy.
const srgbLight: Curve = (value) =>
  value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
const srgbValue = (light: number) =>
  light <= 0.0031308 ? 12.92 * light : 1.055 * Math.pow(light, 1 / 2.4) - 0.055;
const power =
  (exponent: number): Curve =>
  (value) =>
    Math.pow(value, exponent);

// Linear sRGB to CIE XYZ, white at Y = 1.
const RGB_TO_XYZ = [
  [0.4124564, 0.3575761, 0.1804375],
  [0.2126729, 0.7151522, 0.072175],
  [0.0193339, 0.119192, 0.9503041],
];

const WHITE_NITS = 400;
const BLACK_NITS = 0.25;

/**
 * A simulated display: the [X, Y, Z] it emits (cd/m²) for an RGB value,
 * with one transfer curve per channel and a little light at black.
 */
const display =
  (curves: Curve | Curve[]) =>
  (rgb: number[]): number[] => {
    const light = rgb.map((v, i) =>
      (Array.isArray(curves) ? curves[i] : curves)(v),
    );
    return RGB_TO_XYZ.map(
      (row) =>
        BLACK_NITS +
        WHITE_NITS *
          (row[0] * light[0] + row[1] * light[1] + row[2] * light[2]),
    );
  };

/**
 * Photometer records for a plan shown on a display. The readings of a level
 * are spread evenly by `scatter` around the true value, so their mean is
 * exact and their standard deviation is known.
 */
const measure = (
  plan: { fg: number[] }[],
  show: (rgb: number[]) => number[],
  { readings = 3, scatter = 0 } = {},
) =>
  plan.flatMap((level, i) =>
    Array.from({ length: readings }, (_, s) => {
      const offset = scatter * (s - (readings - 1) / 2);
      const [X, Y, Z] = show(level.fg).map((v) => v + offset);
      return { step: i + 1, sample: s + 1, X, Y, Z };
    }),
  );

const TENTHS = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const WHITE: RGB = [1, 1, 1];
const BLACK: RGB = [0, 0, 0];
const GRAY: RGB = [0.3, 0.3, 0.3];
const BLUE: RGB = [0, 0, 1];

// Luminance of every simulated display at black, and from black to white
// (the curves used here all take 0 to 0 and 1 to 1).
const BLACK_Y = display(srgbLight)(BLACK)[1];
const RANGE_Y = display(srgbLight)(WHITE)[1] - BLACK_Y;

/**
 * Squared correlation of y with x, from raw sums: a different arithmetic
 * from the module's, to check its R² against.
 */
const squaredCorrelation = (xs: number[], ys: number[]) => {
  const n = xs.length;
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const sx = sum(xs);
  const sy = sum(ys);
  const sxy = sum(xs.map((x, i) => x * ys[i]));
  const sxx = sum(xs.map((x) => x * x));
  const syy = sum(ys.map((y) => y * y));
  return (n * sxy - sx * sy) ** 2 / ((n * sxx - sx * sx) * (n * syy - sy * sy));
};

/** The plan as the page builds it: the app's own mix gives the colors. */
const planFor = (
  font: RGB,
  screen: RGB,
  transparencies: number[],
  control = false,
) =>
  buildTransparencyPlan({
    transparencies,
    fontRGB: font,
    screenRGB: screen,
    drawnRGB: (t: number) =>
      t === 0 ? screen : t === 1 ? font : mixInLinearLight(font, screen, t),
    control,
  });

describe("parseTransparencies", () => {
  test("returns the values ascending, without repeats", () => {
    expect(parseTransparencies("1; 0.5; 0; 0.5; 0.1")).toEqual([
      0, 0.1, 0.5, 1,
    ]);
    expect(parseTransparencies(" 0;0.25 ;1 ")).toEqual([0, 0.25, 1]);
  });

  test("needs both ends of the line and something between them", () => {
    expect(() => parseTransparencies("0.1; 0.5; 1")).toThrow(/include 0/);
    expect(() => parseTransparencies("0; 0.5")).toThrow(/include 0/);
    expect(() => parseTransparencies("")).toThrow(/include 0/);
    expect(() => parseTransparencies("0; 1")).toThrow(/between 0 and 1/);
  });

  test("rejects values outside 0…1 and anything that is not a number", () => {
    expect(() => parseTransparencies("0; 1.2; 1")).toThrow(/0–1/);
    expect(() => parseTransparencies("0; -0.1; 1")).toThrow(/0–1/);
    expect(() => parseTransparencies("0; half; 1")).toThrow(/0–1/);
  });

  test("limits the number of levels", () => {
    const list = (n: number) =>
      Array.from({ length: n }, (_, i) => i / (n - 1)).join("; ");
    expect(parseTransparencies(list(MAX_TRANSPARENCY_LEVELS))).toHaveLength(
      MAX_TRANSPARENCY_LEVELS,
    );
    expect(() =>
      parseTransparencies(list(MAX_TRANSPARENCY_LEVELS + 1)),
    ).toThrow(/at most/);
  });
});

describe("buildTransparencyPlan", () => {
  test("presents every transparency mixed on light, in the color the app draws", () => {
    const drawnRGB = (t: number): RGB => [t, t / 2, 0];
    const plan = buildTransparencyPlan({
      transparencies: [0, 0.5, 1],
      fontRGB: WHITE,
      screenRGB: GRAY,
      drawnRGB,
    });
    expect(plan).toEqual(
      [0, 0.5, 1].map((t) => ({
        mix: MIX_LINEAR_LIGHT,
        transparency: t,
        fg: drawnRGB(t),
        bg: GRAY,
      })),
    );
  });

  test("the control repeats the transparencies between 0 and 1, mixed on RGB values", () => {
    const plan = planFor(BLUE, GRAY, [0, 0.25, 0.5, 1], true);
    expect(plan.map((p) => [p.mix, p.transparency])).toEqual([
      [MIX_LINEAR_LIGHT, 0],
      [MIX_LINEAR_LIGHT, 0.25],
      [MIX_LINEAR_LIGHT, 0.5],
      [MIX_LINEAR_LIGHT, 1],
      [MIX_RGB_VALUES, 0.25],
      [MIX_RGB_VALUES, 0.5],
    ]);
    // t * font + (1 - t) * screen, channel by channel.
    const control = plan.filter((p) => p.mix === MIX_RGB_VALUES);
    [0.225, 0.225, 0.475].forEach((v, c) =>
      expect(control[0].fg[c]).toBeCloseTo(v, 12),
    );
    [0.15, 0.15, 0.65].forEach((v, c) =>
      expect(control[1].fg[c]).toBeCloseTo(v, 12),
    );
    // The two mixes differ between the ends: that is what the control shows.
    expect(plan[2].fg[0]).not.toBeCloseTo(control[1].fg[0], 2);
  });
});

describe("analyzeTransparencyLinearity", () => {
  test("on a display that follows sRGB, the app's mix is a straight line", () => {
    const plan = planFor(WHITE, BLACK, TENTHS);
    const { linearLight, rgbValues } = analyzeTransparencyLinearity({
      plan,
      records: measure(plan, display(srgbLight)),
    });
    expect(rgbValues).toBeNull();
    expect(linearLight.levels.map((l: any) => l.transparency)).toEqual(TENTHS);
    for (const level of linearLight.levels) {
      for (const channel of ["X", "Y", "Z"])
        expect(level.departurePct[channel]).toBeCloseTo(0, 9);
      // Luminance is the black level plus transparency times the range.
      expect(level.Y).toBeCloseTo(BLACK_Y + RANGE_Y * level.transparency, 9);
    }
    expect(linearLight.stepDefined).toBe(true);
    expect(linearLight.stepRatioMin).toBeCloseTo(1, 9);
    expect(linearLight.stepRatioMax).toBeCloseTo(1, 9);
    expect(linearLight.levelsBetween).toBe(9);
  });

  test("a font color with the screen's luminance keeps it, and changes only in color", () => {
    // Pure blue is within 1.5% of the luminance of a 0.3 gray.
    const plan = planFor(BLUE, GRAY, TENTHS);
    const { linearLight } = analyzeTransparencyLinearity({
      plan,
      records: measure(plan, display(srgbLight)),
    });
    const { screen, font } = linearLight;
    expect(Math.abs(font.Y / screen.Y - 1)).toBeLessThan(0.015);
    // X, Y and Z each run straight from the screen's value to the font's.
    for (const level of linearLight.levels)
      for (const channel of ["X", "Y", "Z"])
        expect(level.departurePct[channel]).toBeCloseTo(0, 9);
    expect(font.Z / screen.Z).toBeGreaterThan(5);
    // The line is nearly flat in luminance, so its step has no ideal to
    // be compared with.
    expect(linearLight.stepDefined).toBe(false);
    for (const level of linearLight.levels) expect(level.stepRatio).toBeNaN();
    expect(linearLight.stepRatioMin).toBeNaN();
  });

  test("the step from the screen is compared only when the ends differ enough in luminance", () => {
    // On a display that is not sRGB, pure blue comes out about 10% darker
    // than a 0.3 gray. The ideal step is then so small that its ratio to
    // the measured step would swing widely on a departure of under 1%.
    const plan = planFor(BLUE, GRAY, TENTHS);
    const { linearLight } = analyzeTransparencyLinearity({
      plan,
      records: measure(plan, display(power(2.1))),
    });
    const darker = 1 - linearLight.font.Y / linearLight.screen.Y;
    expect(darker).toBeGreaterThan(0.05);
    expect(darker).toBeLessThan(STEP_MIN_FRACTION);
    expect(linearLight.stepDefined).toBe(false);
    for (const level of linearLight.levels) expect(level.stepRatio).toBeNaN();
    // Nor does a nearly flat line have a slope for R² to speak of.
    expect(linearLight.rSquared).toBeNaN();
    // The departures from the line are reported all the same.
    expect(Math.abs(linearLight.worst.Y.departurePct.Y)).toBeGreaterThan(0.5);
  });

  test("R² is that of the least-squares line through luminance against transparency", () => {
    const plan = planFor(WHITE, BLACK, TENTHS, true);
    const luminances = (series: any) => series.levels.map((l: any) => l.Y);

    // On a display that follows sRGB the app's mix is a perfect line, and
    // the control, mixed on RGB values, curves well away from one.
    const onLine = analyzeTransparencyLinearity({
      plan,
      records: measure(plan, display(srgbLight)),
    });
    expect(onLine.linearLight.rSquared).toBeCloseTo(1, 12);
    expect(onLine.rgbValues.rSquared).toBeCloseTo(
      squaredCorrelation(TENTHS, luminances(onLine.rgbValues)),
      12,
    );
    expect(onLine.rgbValues.rSquared).toBeCloseTo(0.903, 3);

    // Off the line by a few percent, R² stays close to 1: it is a coarse
    // measure next to the departures themselves.
    const offLine = analyzeTransparencyLinearity({
      plan,
      records: measure(plan, display(power(2.1))),
    }).linearLight;
    expect(offLine.rSquared).toBeCloseTo(
      squaredCorrelation(TENTHS, luminances(offLine)),
      12,
    );
    expect(offLine.rSquared).toBeCloseTo(0.99922, 5);
    expect(offLine.worst.Y.departurePct.Y).toBeGreaterThan(2);
  });

  test("a display with a lower exponent than sRGB is brighter than the line", () => {
    const plan = planFor(WHITE, BLACK, TENTHS);
    const { linearLight } = analyzeTransparencyLinearity({
      plan,
      records: measure(plan, display(power(2.1))),
    });
    const between = linearLight.levels.slice(1, -1);
    for (const level of between) {
      const t = level.transparency;
      // The app draws the gray whose sRGB light is t; this display emits
      // that gray raised to 2.1.
      const emitted = Math.pow(srgbValue(t), 2.1);
      expect(level.departure.Y).toBeCloseTo(RANGE_Y * (emitted - t), 9);
      expect(level.departurePct.Y).toBeCloseTo(
        (100 * RANGE_Y * (emitted - t)) / (BLACK_Y + RANGE_Y),
        9,
      );
      expect(level.stepRatio).toBeCloseTo(emitted / t, 9);
      expect(level.departure.Y).toBeGreaterThan(0);
    }
    // The ends are on the line by definition.
    for (const end of [linearLight.levels[0], linearLight.levels[10]]) {
      expect(end.departure.Y).toBe(0);
      expect(end.stepRatio).toBeNaN();
      expect(end.seDepartureY).toBeNaN();
    }
    // The step from the screen is most too large at the lowest transparency.
    expect(linearLight.stepRatioMax).toBeCloseTo(between[0].stepRatio, 12);
    expect(linearLight.stepRatioMax).toBeGreaterThan(1.08);
    // The level furthest from the line, for luminance.
    const furthest = Math.max(...between.map((l: any) => l.departurePct.Y));
    expect(furthest).toBeGreaterThan(2);
    expect(linearLight.worst.Y.departurePct.Y).toBe(furthest);
  });

  test("reproduces the first photometer run (white on black, 2026-12-04)", () => {
    // Mean luminance (cd/m²) of 3 ColorCAL readings at each transparency.
    const nits = [
      0.237, 41.211, 82.726, 122.947, 161.912, 200.215, 237.189, 273.725,
      309.415, 343.949, 377.864,
    ];
    const plan = planFor(WHITE, BLACK, TENTHS);
    const records = nits.map((Y, i) => ({ step: i + 1, X: Y, Y, Z: Y }));
    const { linearLight } = analyzeTransparencyLinearity({ plan, records });
    // Above the line at every level, most at 0.5.
    expect(linearLight.worst.Y.transparency).toBe(0.5);
    expect(linearLight.worst.Y.departure.Y).toBeCloseTo(11.16, 2);
    expect(linearLight.worst.Y.departurePct.Y).toBeCloseTo(2.95, 2);
    for (const level of linearLight.levels.slice(1, -1))
      expect(level.departure.Y).toBeGreaterThan(3);
    // Steps from the screen 1% to 9% larger than ideal, most at 0.2.
    expect(linearLight.stepRatioMin).toBeCloseTo(1.011, 3);
    expect(linearLight.stepRatioMax).toBeCloseTo(1.092, 3);
    expect(linearLight.levels[2].stepRatio).toBe(linearLight.stepRatioMax);
    expect(linearLight.rSquared).toBeCloseTo(0.9989, 4);
  });

  test("X, Y and Z each have their own largest departure", () => {
    // Only the blue channel is off the sRGB curve. Blue carries most of Z
    // and little of Y, so Z departs far more than luminance does.
    const plan = planFor(WHITE, BLACK, TENTHS);
    const { linearLight } = analyzeTransparencyLinearity({
      plan,
      records: measure(plan, display([srgbLight, srgbLight, power(1.8)])),
    });
    const { worst } = linearLight;
    const between = linearLight.levels.slice(1, -1);
    for (const channel of ["X", "Y", "Z"])
      expect(worst[channel].departurePct[channel]).toBe(
        Math.max(...between.map((l: any) => l.departurePct[channel])),
      );
    expect(worst.Z.departurePct.Z).toBeGreaterThan(5 * worst.Y.departurePct.Y);
    expect(worst.Y.departurePct.Y).toBeGreaterThan(0);
  });

  test("the control, mixed on RGB values, is far from the line on an sRGB display", () => {
    const plan = planFor(WHITE, BLACK, TENTHS, true);
    const { linearLight, rgbValues } = analyzeTransparencyLinearity({
      plan,
      records: measure(plan, display(srgbLight)),
    });
    // Mixed on light: still straight.
    expect(linearLight.worst.Y.departurePct.Y).toBeCloseTo(0, 9);
    // The control shares the two ends and has its own levels between them.
    expect(rgbValues.levels.map((l: any) => l.transparency)).toEqual(TENTHS);
    expect(rgbValues.levels.map((l: any) => l.mix)).toEqual([
      MIX_LINEAR_LIGHT,
      ...Array(9).fill(MIX_RGB_VALUES),
      MIX_LINEAR_LIGHT,
    ]);
    expect(rgbValues.screen).toBe(linearLight.screen);
    expect(rgbValues.font).toBe(linearLight.font);
    // At 0.5 the control draws RGB 0.5, which emits 21% of white's light
    // where the line asks for 50%.
    const half = rgbValues.levels[5];
    expect(half.fg).toEqual([0.5, 0.5, 0.5]);
    expect(half.stepRatio).toBeCloseTo(srgbLight(0.5) / 0.5, 9);
    expect(half.stepRatio).toBeCloseTo(0.428, 3);
    expect(half.departurePct.Y).toBeCloseTo(
      (100 * RANGE_Y * (srgbLight(0.5) - 0.5)) / (BLACK_Y + RANGE_Y),
      9,
    );
    expect(rgbValues.worst.Y.departurePct.Y).toBeLessThan(-28);
    expect(rgbValues.stepRatioMin).toBeCloseTo(srgbLight(0.1) / 0.1, 9);
  });

  test("repeated readings tell real departures from reading noise", () => {
    const plan = planFor(WHITE, BLACK, TENTHS);
    // On the line, with scatter: no level departs by more than its noise.
    const onLine = analyzeTransparencyLinearity({
      plan,
      records: measure(plan, display(srgbLight), { scatter: 0.1 }),
    }).linearLight;
    expect(onLine.noiseKnown).toBe(true);
    expect(onLine.beyondNoise).toBe(0);
    // Three readings spread by 0.1: SD 0.1, standard error 0.1 / √3.
    const level = onLine.levels[5];
    expect(level.n).toBe(3);
    expect(level.sdY).toBeCloseTo(0.1, 9);
    expect(level.seY).toBeCloseTo(0.1 / Math.sqrt(3), 9);
    // The departure's error adds the errors of the two ends of the line.
    expect(level.seDepartureY).toBeCloseTo(
      (0.1 / Math.sqrt(3)) * Math.sqrt(1 + 0.25 + 0.25),
      9,
    );

    // Off the line by far more than the scatter: every level is real.
    const offLine = analyzeTransparencyLinearity({
      plan,
      records: measure(plan, display(power(2.1)), { scatter: 0.1 }),
    }).linearLight;
    expect(offLine.beyondNoise).toBe(9);

    // One reading per level: the noise cannot be estimated.
    const single = analyzeTransparencyLinearity({
      plan,
      records: measure(plan, display(power(2.1)), { readings: 1 }),
    }).linearLight;
    expect(single.noiseKnown).toBe(false);
    expect(single.beyondNoise).toBeNaN();
    expect(single.levels[5].sdY).toBeNaN();
    // The departures themselves do not need the noise.
    expect(single.worst.Y.departurePct.Y).toBeCloseTo(
      offLine.worst.Y.departurePct.Y,
      9,
    );
  });
});
