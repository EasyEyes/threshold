/**
 * transparencyLinearity — the pure logic of the ColorCAL page's
 * fontTransparency test (components/colorPipelineTestPage.js, protocol
 * Test 10): which levels to present, and how far the readings fall from a
 * straight line.
 *
 * Deliberately import-free so unit tests
 * (tests/transparencyLinearity.unit.test.ts) can run it in node without
 * dragging in PIXI/PsychoJS.
 *
 * THE CLAIM UNDER TEST. fontTransparency t mixes the font color with the
 * screen color in linear light (components/fontTransparency.ts). Light
 * adds, so each tristimulus value the photometer reports (X, Y, Z; Y is
 * luminance) should be
 *
 *   (1 - t) * value(screen) + t * value(font color)
 *
 * a straight line in t between the reading at t = 0 (the screen alone) and
 * the reading at t = 1 (the font color at full strength). The line is exact
 * only if the display, driven through the browser's color management,
 * follows the transfer curve the mix assumes (sRGB's). The departures from
 * the line measure how far it does not.
 */

/** Mixed on light: what fontTransparency does. */
export const MIX_LINEAR_LIGHT = "linearLight";
/** Mixed on RGB values: what a stimulus's own opacity does. The control. */
export const MIX_RGB_VALUES = "rgbValues";

export const MAX_TRANSPARENCY_LEVELS = 64;

// The step from the screen is compared with its ideal only when the two
// ends differ in luminance by at least this fraction of the brighter end.
// For a font color near the screen's luminance the ideal step is close to
// zero, and its ratio to the measured step swings widely on departures
// that are a small fraction of a percent of the luminance.
export const STEP_MIN_FRACTION = 0.25;

const TRISTIMULUS = ["X", "Y", "Z"];

/**
 * Parse a list of transparencies ("0; 0.1; …; 1"): numbers in 0…1,
 * returned ascending without repeats. The list must include 0 and 1 (the
 * two ends of the straight line) and at least one value between them.
 */
export const parseTransparencies = (s) => {
  const values = String(s)
    .split(";")
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => {
      const v = Number(t);
      if (!Number.isFinite(v) || v < 0 || v > 1)
        throw new Error(
          `Each transparency must be a number in 0–1 (got "${t}")`,
        );
      return v;
    });
  const levels = [...new Set(values)].sort((a, b) => a - b);
  if (levels[0] !== 0 || levels[levels.length - 1] !== 1)
    throw new Error(
      "Transparencies must include 0 (the screen alone) and 1 (the font color at full strength): the two ends of the straight line",
    );
  if (levels.length < 3)
    throw new Error("Give at least one transparency between 0 and 1");
  if (levels.length > MAX_TRANSPARENCY_LEVELS)
    throw new Error(`Give at most ${MAX_TRANSPARENCY_LEVELS} transparencies`);
  return levels;
};

/**
 * The levels to present, in order: one { mix, transparency, fg, bg } per
 * photometer level, with fg the color the text block is drawn in and bg
 * the screen color.
 *
 * Every transparency is presented mixed on light, with fg = drawnRGB(t):
 * the caller asks the app what it draws, so the test measures the shipped
 * mix and not a copy of its formula. With `control`, the transparencies
 * between 0 and 1 are presented again mixed on RGB values,
 * t * font + (1 - t) * screen. The two mixes are the same color at 0 and
 * at 1, so the control reuses those two readings.
 */
export const buildTransparencyPlan = ({
  transparencies,
  fontRGB,
  screenRGB,
  drawnRGB,
  control = false,
}) => {
  const plan = transparencies.map((t) => ({
    mix: MIX_LINEAR_LIGHT,
    transparency: t,
    fg: drawnRGB(t),
    bg: screenRGB,
  }));
  if (control)
    for (const t of transparencies) {
      if (t === 0 || t === 1) continue;
      plan.push({
        mix: MIX_RGB_VALUES,
        transparency: t,
        fg: fontRGB.map((c, i) => t * c + (1 - t) * screenRGB[i]),
        bg: screenRGB,
      });
    }
  return plan;
};

const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;

/** Sample standard deviation; NaN with fewer than two readings. */
const standardDeviation = (values) => {
  if (values.length < 2) return NaN;
  const m = mean(values);
  return Math.sqrt(
    values.reduce((a, v) => a + (v - m) ** 2, 0) / (values.length - 1),
  );
};

/** One plan level with the mean of its readings. */
const measuredLevel = (planEntry, readings) => {
  const sdY = standardDeviation(readings.map((r) => r.Y));
  return {
    ...planEntry,
    n: readings.length,
    X: mean(readings.map((r) => r.X)),
    Y: mean(readings.map((r) => r.Y)),
    Z: mean(readings.map((r) => r.Z)),
    sdY,
    // Standard error of the mean luminance.
    seY: sdY / Math.sqrt(readings.length),
  };
};

/**
 * R² of the least-squares straight line through the points (x, y): the
 * squared correlation of y with x. NaN when either does not vary.
 */
const rSquaredOfLine = (xs, ys) => {
  const mx = mean(xs);
  const my = mean(ys);
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < xs.length; i++) {
    sxx += (xs[i] - mx) ** 2;
    sxy += (xs[i] - mx) * (ys[i] - my);
    syy += (ys[i] - my) ** 2;
  }
  return sxx > 0 && syy > 0 ? (sxy * sxy) / (sxx * syy) : NaN;
};

/** The item with the largest |value(item)|, ignoring non-finite values. */
const largestBy = (items, value) =>
  items
    .filter((item) => Number.isFinite(value(item)))
    .reduce(
      (best, item) =>
        best === null || Math.abs(value(item)) > Math.abs(value(best))
          ? item
          : best,
      null,
    );

/**
 * One mix's levels (ascending transparency, the two ends included)
 * against the straight line between the two ends.
 */
const analyzeSeries = (levels, screen, font) => {
  // Departures are given as a percentage of the larger end value, which
  // stays meaningful when the two ends are nearly equal (a font color with
  // the screen's luminance).
  const scale = {};
  for (const c of TRISTIMULUS) scale[c] = Math.max(screen[c], font[c]);
  const stepDefined =
    Math.abs(font.Y - screen.Y) >= STEP_MIN_FRACTION * scale.Y;

  const analyzed = levels.map((level) => {
    const t = level.transparency;
    const isEnd = t === 0 || t === 1;
    const ideal = {};
    const departure = {};
    const departurePct = {};
    for (const c of TRISTIMULUS) {
      ideal[c] = (1 - t) * screen[c] + t * font[c];
      departure[c] = level[c] - ideal[c];
      departurePct[c] = scale[c] > 0 ? (100 * departure[c]) / scale[c] : NaN;
    }
    return {
      ...level,
      ideal,
      departure,
      departurePct,
      // Standard error of the luminance departure: the level's own error
      // and the errors of the two ends that define the line.
      seDepartureY: isEnd
        ? NaN
        : Math.sqrt(
            level.seY ** 2 + ((1 - t) * screen.seY) ** 2 + (t * font.seY) ** 2,
          ),
      // Luminance step from the screen, measured ÷ ideal. With the screen
      // as background this is also measured ÷ ideal contrast.
      stepRatio:
        !isEnd && stepDefined
          ? (level.Y - screen.Y) / (t * (font.Y - screen.Y))
          : NaN,
    };
  });

  const between = analyzed.filter(
    (l) => l.transparency > 0 && l.transparency < 1,
  );
  // For each tristimulus value, the level that departs most from the line.
  const worst = {};
  for (const c of TRISTIMULUS)
    worst[c] = largestBy(between, (l) => l.departurePct[c]);
  const stepRatios = between
    .map((l) => l.stepRatio)
    .filter((r) => Number.isFinite(r));
  const noiseKnown = between.every((l) => Number.isFinite(l.seDepartureY));
  return {
    levels: analyzed,
    screen,
    font,
    worst,
    stepDefined,
    stepRatioMin: stepRatios.length ? Math.min(...stepRatios) : NaN,
    stepRatioMax: stepRatios.length ? Math.max(...stepRatios) : NaN,
    // How well a straight line fits luminance against transparency: R² of
    // the least-squares line through all the levels. (That line is fitted;
    // the departures above are from the line between the two ends.) Like
    // the step ratio, it says little when the line is nearly flat.
    rSquared: stepDefined
      ? rSquaredOfLine(
          analyzed.map((l) => l.transparency),
          analyzed.map((l) => l.Y),
        )
      : NaN,
    // Whether there are repeated readings to estimate the noise from, and
    // how many levels depart from the line by more than twice their
    // standard error.
    noiseKnown,
    beyondNoise: noiseKnown
      ? between.filter((l) => Math.abs(l.departure.Y) > 2 * l.seDepartureY)
          .length
      : NaN,
    levelsBetween: between.length,
  };
};

/**
 * Compare a run's readings with the straight line.
 *
 * @param {object[]} plan - from buildTransparencyPlan
 * @param {object[]} records - one per photometer reading, with `step`
 *   (1-based index into the plan) and the tristimulus values X, Y, Z
 * @returns {{linearLight: object, rgbValues: object|null}} one analysis
 *   per mix; rgbValues is null when the control was not measured
 */
export const analyzeTransparencyLinearity = ({ plan, records }) => {
  const levels = plan.map((entry, i) =>
    measuredLevel(
      entry,
      records.filter((r) => r.step === i + 1),
    ),
  );
  const linear = levels.filter((l) => l.mix === MIX_LINEAR_LIGHT);
  const screen = linear.find((l) => l.transparency === 0);
  const font = linear.find((l) => l.transparency === 1);
  const control = levels.filter((l) => l.mix === MIX_RGB_VALUES);
  return {
    linearLight: analyzeSeries(linear, screen, font),
    rgbValues: control.length
      ? analyzeSeries([screen, ...control, font], screen, font)
      : null,
  };
};
