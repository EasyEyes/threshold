/**
 * Visual display-precision test (components/displayPrecisionTest.js +
 * components/displayPrecisionScoring.js), gated by _screenMeasurePrecision
 * (assume8Bit = no test; test1Digit / test2Digits run the perceptual test
 * with one or two digits per precision level).
 *
 * Part 1 tests the pure logic directly (the scoring and layout modules are
 * deliberately import-free so they load in node). Part 2 pins source contracts the same
 * way colorPipelineTestPage.unit.test.ts does: parameter gating, scheduling
 * position, the dither-off measurement discipline, i18n with fallback,
 * non-Latin-keyboard support, the results columns, and the simulated
 * participant's stand-down rule. Browser behavior (real suspension of the
 * dither filter, the digits on the canvas, auto-submit) is covered by
 * tests/e2e/displayPrecisionTest.e2e.test.ts.
 *
 * @jest-environment node
 */
import { readFileSync } from "fs";
import * as path from "path";

import {
  DEFAULT_FLICKER_HZ,
  DEFAULT_PRECISION_SHOW,
  DISPLAY_PRECISION_LEVELS,
  DEFAULT_DITHER_LSB,
  MAX_FLICKER_HZ,
  MAX_PRECISION_BACKGROUND,
  PEDESTAL_CODE,
  PRECISION_SHOW_VALUES,
  digitsPerLevelForMode,
  browserBitDepthHints,
  fillMeasuredPrecision,
  flickerPhaseAt,
  isOnCodeGrid,
  normalizeResponse,
  parseFlickerHz,
  parsePrecisionBackground,
  parsePrecisionShow,
  randomTargetDigits,
  scoreDisplayPrecisionResponse,
  toAsciiDigits,
  toFloat16,
} from "../components/displayPrecisionScoring.js";
import {
  CELL_MARGIN_PER_EM,
  fitPrecisionLayout,
  placePrecisionLabels,
  precisionNumberRects,
} from "../components/displayPrecisionLayout.js";
import { holdFaceTracking } from "../components/faceTrackingHold.js";

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

describe("precision levels", () => {
  test("six levels, each the LSB of a 7…12-bit pipe, brightest first", () => {
    expect(DISPLAY_PRECISION_LEVELS).toHaveLength(6);
    expect(DISPLAY_PRECISION_LEVELS.map((l) => l.bits)).toEqual([
      7, 8, 9, 10, 11, 12,
    ]);
    for (const { value, bits } of DISPLAY_PRECISION_LEVELS) {
      expect(value).toBeCloseTo(1 / (2 ** bits - 1), 12);
    }
    // Strictly decreasing left to right: visibility is then monotone, so
    // what a participant can read is a run from the left.
    const values = DISPLAY_PRECISION_LEVELS.map((l) => l.value);
    for (let i = 1; i < values.length; i++)
      expect(values[i]).toBeLessThan(values[i - 1]);
    // The exact series: 1/127, 1/255, 1/511, 1/1023, 1/2047, 1/4095.
    expect(values).toEqual([
      1 / 127,
      1 / 255,
      1 / 511,
      1 / 1023,
      1 / 2047,
      1 / 4095,
    ]);
  });

  test("digits per level: 1 for test1Digit, 2 for test2Digits", () => {
    expect(digitsPerLevelForMode("test1Digit")).toBe(1);
    expect(digitsPerLevelForMode("test2Digits")).toBe(2);
  });

  test("fallback dither LSB is the compiled 8-bit default", () => {
    expect(DEFAULT_DITHER_LSB).toBeCloseTo(1 / 255, 12);
  });
});

describe("randomTargetDigits", () => {
  test("all digits, requested length, adjacent digits distinct", () => {
    for (const n of [6, 12]) {
      const s = randomTargetDigits(n);
      expect(s).toMatch(new RegExp(`^[0-9]{${n}}$`));
      for (let i = 1; i < s.length; i++) expect(s[i]).not.toBe(s[i - 1]);
    }
  });

  test("deterministic under a seeded rng", () => {
    const rngA = () => 0.42;
    const rngB = () => 0.42;
    expect(randomTargetDigits(12, rngA)).toBe(randomTargetDigits(12, rngB));
  });
});

describe("scoreDisplayPrecisionResponse — test1Digit (1 digit per level)", () => {
  const TARGET = "391607"; // 6 digits, one per level (7…12 bits)

  test("all six digits reported → 12-bit bound, dither LSB 1/4095", () => {
    const s = scoreDisplayPrecisionResponse(TARGET, "391607", 1);
    expect(s.digitsCorrect).toBe(6);
    expect(s.levelsCorrect).toBe(6);
    expect(s.effectiveBits).toBe(12);
    expect(s.chosenDitherLsb).toBeCloseTo(1 / 4095, 12);
  });

  test("first two digits → 8-bit bound, dither LSB 1/255", () => {
    const s = scoreDisplayPrecisionResponse(TARGET, "39", 1);
    expect(s.digitsCorrect).toBe(2);
    expect(s.levelsCorrect).toBe(2);
    expect(s.effectiveBits).toBe(8);
    expect(s.chosenDitherLsb).toBeCloseTo(1 / 255, 12);
  });

  test("first four digits → 10-bit bound, dither LSB 1/1023", () => {
    const s = scoreDisplayPrecisionResponse(TARGET, "3916", 1);
    expect(s.levelsCorrect).toBe(4);
    expect(s.effectiveBits).toBe(10);
    expect(s.chosenDitherLsb).toBeCloseTo(1 / 1023, 12);
  });

  test("each typed digit is right or wrong by position", () => {
    const s = scoreDisplayPrecisionResponse(TARGET, "398607", 1);
    expect(s.digitRight).toEqual([true, true, false, true, true, true]);
    expect(s.digitsCorrect).toBe(5);
    expect(s.levelRight).toEqual([true, true, false, true, true, true]);
    expect(s.levelsCorrect).toBe(5);
  });

  test("a wrong digit ends the run: the precision is the highest at which that digit and all lower ones are right", () => {
    // Third digit wrong: 10, 11 and 12 bit are right but not backed by 9.
    const s = scoreDisplayPrecisionResponse(TARGET, "398607", 1);
    expect(s.reportedLevel).toBe(1);
    expect(s.effectiveBits).toBe(8);
    expect(s.chosenDitherLsb).toBeCloseTo(1 / 255, 12);
  });

  test("a wrong first digit leaves no precision, whatever follows", () => {
    const s = scoreDisplayPrecisionResponse(TARGET, "291607", 1);
    expect(s.digitsCorrect).toBe(5);
    expect(s.reportedLevel).toBeNull();
    expect(s.effectiveBits).toBeNull();
    expect(s.chosenDitherLsb).toBeCloseTo(DEFAULT_DITHER_LSB, 12);
  });

  test("scoring is by position: a skipped digit shifts the rest out of place", () => {
    // "91607" is the target without its first digit: nothing lines up.
    const s = scoreDisplayPrecisionResponse(TARGET, "91607", 1);
    expect(s.digitsCorrect).toBe(0);
    expect(s.effectiveBits).toBeNull();
  });

  test("empty response → nothing learned, keep the 1/255 default", () => {
    const s = scoreDisplayPrecisionResponse(TARGET, "", 1);
    expect(s.digitsCorrect).toBe(0);
    expect(s.levelsCorrect).toBe(0);
    expect(s.effectiveBits).toBeNull();
    expect(s.effectiveLsb).toBeNull();
    expect(s.chosenDitherLsb).toBeCloseTo(DEFAULT_DITHER_LSB, 12);
  });

  test("responses are normalized: spaces, punctuation, non-digits", () => {
    expect(normalizeResponse(" 39 16-0a7 ")).toBe("391607");
    const s = scoreDisplayPrecisionResponse(TARGET, " 3 9 1 6", 1);
    expect(s.response).toBe("3916");
    expect(s.digitsCorrect).toBe(4);
  });

  test("digits typed past the end of the target are not scored", () => {
    const s = scoreDisplayPrecisionResponse(TARGET, "39160799", 1);
    expect(s.digitRight).toHaveLength(6);
    expect(s.effectiveBits).toBe(12);
  });
});

describe("toAsciiDigits — digits of any script", () => {
  test("ASCII digits pass, everything else is dropped", () => {
    expect(toAsciiDigits("a1 b2-3")).toBe("123");
    expect(toAsciiDigits("")).toBe("");
    expect(toAsciiDigits(null as any)).toBe("");
  });

  test("a non-Latin keyboard's own digits become the digits they stand for", () => {
    expect(toAsciiDigits("٠١٢٣٤٥٦٧٨٩")).toBe("0123456789"); // Arabic-Indic
    expect(toAsciiDigits("۰۱۲۳۴۵۶۷۸۹")).toBe("0123456789"); // Persian, Urdu
    expect(toAsciiDigits("०१२३४५६७८९")).toBe("0123456789"); // Devanagari
    expect(toAsciiDigits("০১২৩৪৫৬৭৮৯")).toBe("0123456789"); // Bengali
    expect(toAsciiDigits("๐๑๒๓๔๕๖๗๘๙")).toBe("0123456789"); // Thai
    expect(toAsciiDigits("０１２３４５６７８９")).toBe("0123456789"); // fullwidth
    // …and are scored like any other digit.
    expect(
      scoreDisplayPrecisionResponse("391607", "٣٩١٦", 1).effectiveBits,
    ).toBe(10);
  });
});

describe("scoreDisplayPrecisionResponse — test2Digits (2 digits per level)", () => {
  const TARGET = "298713460529"; // 12 digits, two per level

  test("a level counts only when BOTH of its digits are reported", () => {
    // 7 correct digits = 3 full levels + 1 dangling digit → 9-bit bound.
    const s = scoreDisplayPrecisionResponse(TARGET, "2987134", 2);
    expect(s.digitsCorrect).toBe(7);
    expect(s.levelsCorrect).toBe(3);
    expect(s.effectiveBits).toBe(9);
    expect(s.chosenDitherLsb).toBeCloseTo(1 / 511, 12);
  });

  test("eight correct digits → 4 levels → 10-bit bound (the typical case)", () => {
    const s = scoreDisplayPrecisionResponse(TARGET, "29871346", 2);
    expect(s.levelsCorrect).toBe(4);
    expect(s.effectiveBits).toBe(10);
    expect(s.chosenDitherLsb).toBeCloseTo(1 / 1023, 12);
  });

  test("all twelve digits → 12-bit bound", () => {
    const s = scoreDisplayPrecisionResponse(TARGET, TARGET, 2);
    expect(s.digitsCorrect).toBe(12);
    expect(s.levelsCorrect).toBe(6);
    expect(s.effectiveBits).toBe(12);
  });

  test("one lone correct digit is not enough for any level", () => {
    const s = scoreDisplayPrecisionResponse(TARGET, "2", 2);
    expect(s.digitsCorrect).toBe(1);
    expect(s.levelsCorrect).toBe(0);
    expect(s.effectiveBits).toBeNull();
    expect(s.chosenDitherLsb).toBeCloseTo(DEFAULT_DITHER_LSB, 12);
  });

  test("the precision is the highest at which both digits are right, ignoring lower precisions", () => {
    // Third digit wrong (8 bit fails), but both 9-bit digits are right.
    const s = scoreDisplayPrecisionResponse(TARGET, "2917134", 2);
    expect(s.digitRight).toEqual([true, true, false, true, true, true, true]);
    expect(s.digitsCorrect).toBe(6);
    expect(s.levelRight).toEqual([true, false, true, false, false, false]);
    expect(s.levelsCorrect).toBe(2);
    expect(s.reportedLevel).toBe(2);
    expect(s.effectiveBits).toBe(9);
    expect(s.chosenDitherLsb).toBeCloseTo(1 / 511, 12);
    // Even the brightest pair may be wrong.
    const t = scoreDisplayPrecisionResponse(TARGET, "00871346", 2);
    expect(t.levelRight).toEqual([false, true, true, true, false, false]);
    expect(t.effectiveBits).toBe(10);
  });

  test("one wrong digit of a pair fails that precision", () => {
    // 29 87 13 4_: the 10-bit pair has one wrong digit.
    const s = scoreDisplayPrecisionResponse(TARGET, "29871340", 2);
    expect(s.effectiveBits).toBe(9);
  });

  test("the two rules differ on the same kind of slip", () => {
    // One wrong digit low down, everything above it right.
    expect(
      scoreDisplayPrecisionResponse("391607", "301607", 1).effectiveBits,
    ).toBe(7);
    expect(
      scoreDisplayPrecisionResponse(TARGET, "290713460529", 2).effectiveBits,
    ).toBe(12);
  });
});

describe("_screenMeasurePrecisionShow helpers", () => {
  test("three values; an old glossary or a bad value means never", () => {
    expect(PRECISION_SHOW_VALUES).toEqual(["now", "later", "never"]);
    expect(DEFAULT_PRECISION_SHOW).toBe("never");
  });

  test("parsePrecisionShow: one of the three, case and spaces ignored; else undefined", () => {
    expect(parsePrecisionShow("now")).toBe("now");
    expect(parsePrecisionShow(" Later ")).toBe("later");
    expect(parsePrecisionShow("NEVER")).toBe("never");
    for (const bad of ["", "soon", "true", null, undefined, 1, true])
      expect(parsePrecisionShow(bad as any)).toBeUndefined();
  });

  test("fillMeasuredPrecision puts the number of bits in EE_ShowMeasuredPrecision", () => {
    expect(
      fillMeasuredPrecision(
        "Thank you. With your help, the screen achieved [[NN]] bits per channel. ",
        10,
      ),
    ).toBe(
      "Thank you. With your help, the screen achieved 10 bits per channel.",
    );
    // A translation may place the number anywhere, without spaces around it.
    expect(fillMeasuredPrecision("המסך הגיע ל[[NN]] סיביות", 8)).toBe(
      "המסך הגיע ל8 סיביות",
    );
  });
});

describe("page layout (displayPrecisionLayout.js)", () => {
  // Bold Arial digits: advance 0.556 em, ink 0.716 em above the baseline.
  const ARIAL = {
    advancePerEm: 0.556,
    inkAscentPerEm: 0.716,
    inkDescentPerEm: 0.012,
  };
  const fit = (over: Record<string, number> = {}) =>
    fitPrecisionLayout({
      canvasWidthPx: 1512,
      canvasHeightPx: 982,
      digitCount: 6,
      ...ARIAL,
      labelWidthPx: 234,
      labelGapPx: 20,
      topPx: 160,
      belowPx: 250,
      sideMarginPx: 48,
      maxDigitHeightPx: 288,
      minDigitHeightPx: 48,
      ...over,
    });

  test("single line spacing: the typed baseline is one font size below the target's", () => {
    for (const layout of [
      fit(),
      fit({ digitCount: 12 }),
      fit({ canvasHeightPx: 640 }),
    ])
      expect(layout.typedBaselinePx - layout.targetBaselinePx).toBe(
        layout.digitHeightPx,
      );
  });

  test("six digits get the preferred 288 px on a large canvas; the group is centered", () => {
    const layout = fit();
    expect(layout.digitHeightPx).toBe(288);
    expect(layout.fits).toBe(true);
    const groupWidth = 234 + 20 + layout.numberWidthPx;
    expect(layout.labelLeftPx).toBeCloseTo((1512 - groupWidth) / 2, 0);
    expect(layout.numberLeftPx).toBe(layout.labelLeftPx + 234 + 20);
  });

  test("twelve digits shrink until the number fits beside its label, inside the side margins", () => {
    const layout = fit({ digitCount: 12 });
    expect(layout.digitHeightPx).toBeLessThan(288);
    // The group fills the width between the margins; the few pixels left
    // over (the digit height is a whole number) are shared by both sides.
    expect(layout.labelLeftPx).toBeGreaterThanOrEqual(48);
    expect(layout.labelLeftPx).toBeLessThan(48 + 12 * 0.556);
    const rightMargin = 1512 - (layout.numberLeftPx + layout.numberWidthPx);
    expect(rightMargin).toBeGreaterThanOrEqual(48);
    expect(Math.abs(rightMargin - layout.labelLeftPx)).toBeLessThanOrEqual(1);
    // As large as fits: one pixel taller would not.
    expect(
      layout.numberLeftPx + 12 * (layout.digitHeightPx + 1) * 0.556,
    ).toBeGreaterThan(1512 - 48);
  });

  test("a short canvas limits the digits by height: both numbers stay between the instructions and the buttons", () => {
    const layout = fit({ canvasHeightPx: 640 });
    expect(layout.digitHeightPx).toBeLessThan(288);
    expect(layout.targetBaselinePx - layout.inkAscentPx).toBeGreaterThanOrEqual(
      160 - 1,
    );
    expect(layout.belowTopPx).toBeLessThanOrEqual(640 - 250 + 1);
    expect(layout.fits).toBe(true);
  });

  test("never below the minimum size, and it says so when that overflows", () => {
    const layout = fit({ canvasHeightPx: 420 });
    expect(layout.digitHeightPx).toBe(48);
    expect(layout.fits).toBe(false);
  });

  test("flicker cells tile the number edge to edge, on whole device pixels", () => {
    for (const resolution of [1, 1.25, 1.5, 2, 3]) {
      const layout = fit({ digitCount: 12 });
      const { cells, strip } = precisionNumberRects({
        layout,
        digitCount: 12,
        resolution,
        canvasWidthPx: 1512,
        canvasHeightPx: 982,
      });
      expect(cells).toHaveLength(12);
      const onGrid = (v: number) =>
        expect(
          Math.abs(v * resolution - Math.round(v * resolution)),
        ).toBeLessThan(1e-6);
      cells.forEach((cell, i) => {
        onGrid(cell.x);
        onGrid(cell.y);
        onGrid(cell.width);
        onGrid(cell.height);
        if (i > 0)
          expect(cell.x).toBeCloseTo(cells[i - 1].x + cells[i - 1].width, 9);
        // Each cell is its digit's slot, to within a device pixel.
        expect(
          Math.abs(cell.x - (layout.numberLeftPx + i * layout.advancePx)),
        ).toBeLessThanOrEqual(0.5 / resolution + 1e-9);
      });
      // A cell covers its digit's ink, with a margin above and below.
      const inkTop = layout.targetBaselinePx - layout.inkAscentPx;
      expect(cells[0].y).toBeLessThan(inkTop);
      expect(cells[0].y).toBeCloseTo(
        inkTop - CELL_MARGIN_PER_EM * layout.digitHeightPx,
        0,
      );
      expect(cells[0].y + cells[0].height).toBeGreaterThan(
        layout.targetBaselinePx + layout.inkDescentPx,
      );
      // …and stays clear of the typed number one line below.
      expect(cells[0].y + cells[0].height).toBeLessThan(
        layout.typedBaselinePx - layout.inkAscentPx,
      );
      // The pre-rendered strip holds every cell, on the grid, on the canvas.
      for (const v of [strip.x, strip.y, strip.width, strip.height]) onGrid(v);
      expect(strip.x).toBeLessThan(cells[0].x);
      expect(strip.y).toBeLessThan(cells[0].y);
      expect(strip.x + strip.width).toBeGreaterThan(
        cells[11].x + cells[11].width,
      );
      expect(strip.y + strip.height).toBeGreaterThan(
        cells[0].y + cells[0].height,
      );
      expect(strip.x).toBeGreaterThanOrEqual(0);
      expect(strip.x + strip.width).toBeLessThanOrEqual(1512);
    }
  });

  test("each label is centered on its number; the lower one moves down rather than touch the upper", () => {
    const layout = fit();
    const inkCenter = (baseline: number) => baseline - layout.inkAscentPx / 2;
    const roomy = placePrecisionLabels({
      layout,
      lookHeightPx: 50,
      typeHeightPx: 100,
      gapPx: 8,
    });
    expect(roomy.lookTopPx).toBeCloseTo(
      inkCenter(layout.targetBaselinePx) - 25,
      0,
    );
    expect(roomy.typeTopPx).toBeCloseTo(
      inkCenter(layout.typedBaselinePx) - 50,
      0,
    );
    expect(roomy.typeBottomPx).toBe(roomy.typeTopPx + 100);
    // Small digits, tall labels: centering both would overlap them.
    const small = fit({ canvasHeightPx: 420 });
    const tight = placePrecisionLabels({
      layout: small,
      lookHeightPx: 50,
      typeHeightPx: 150,
      gapPx: 8,
    });
    expect(tight.typeTopPx).toBe(tight.lookTopPx + 50 + 8);
  });
});

describe("face tracking hold (faceTrackingHold.js)", () => {
  // RemoteCalibrator's camera loop, as far as the hold is concerned: the
  // loop runs the face model on every pass unless params.paused is true.
  const fakeRc = (params: Record<string, unknown>) => {
    const calls = { pause: 0, resume: 0 };
    const webgazer = {
      params,
      pause: () => {
        calls.pause++;
      },
      resume: () => {
        calls.resume++;
      },
    };
    return { rc: { gazeTracker: { webgazer } }, calls };
  };

  test("holds a running camera loop and gives it back", () => {
    const params = { videoIsOn: true, paused: false };
    const { rc } = fakeRc(params);
    const hold = holdFaceTracking(rc);
    expect(hold.held).toBe(true);
    expect(params.paused).toBe(true);
    hold.release();
    expect(params.paused).toBe(false);
  });

  test("writes the flag itself: webgazer.resume() would start a second loop", () => {
    const { rc, calls } = fakeRc({ videoIsOn: true, paused: false });
    holdFaceTracking(rc).release();
    expect(calls).toEqual({ pause: 0, resume: 0 });
  });

  test("release works once: it does not undo a pause made later by RemoteCalibrator", () => {
    const params = { videoIsOn: true, paused: false };
    const hold = holdFaceTracking(fakeRc(params).rc);
    hold.release();
    params.paused = true;
    hold.release();
    expect(params.paused).toBe(true);
  });

  test("leaves a loop alone that is already paused, or whose camera is off", () => {
    const paused = { videoIsOn: true, paused: true };
    const a = holdFaceTracking(fakeRc(paused).rc);
    expect(a.held).toBe(false);
    a.release();
    expect(paused.paused).toBe(true);

    const cameraOff = { videoIsOn: false, paused: false };
    const b = holdFaceTracking(fakeRc(cameraOff).rc);
    expect(b.held).toBe(false);
    expect(cameraOff.paused).toBe(false);
    b.release();
    expect(cameraOff.paused).toBe(false);
  });

  test("no tracker (a study without a camera, or no RemoteCalibrator): nothing to hold, no throw", () => {
    for (const rc of [undefined, null, {}, { gazeTracker: {} }]) {
      const hold = holdFaceTracking(rc);
      expect(hold.held).toBe(false);
      expect(() => hold.release()).not.toThrow();
    }
  });
});

describe("browserBitDepthHints", () => {
  afterEach(() => {
    delete (global as any).screen;
    delete (global as any).matchMedia;
  });

  test("node (no screen/matchMedia): every hint is undefined, no throw", () => {
    const hints = browserBitDepthHints();
    expect(hints.reportedRGBBits).toBeUndefined();
    expect(hints.reportsAtLeast10BitsPerChannel).toBeUndefined();
    expect(hints.reportsHDRCapability).toBeUndefined();
  });

  test("reads screen.colorDepth and the two media queries", () => {
    (global as any).screen = { colorDepth: 30 };
    (global as any).matchMedia = (q: string) => ({
      matches: q === "(min-color: 10)",
    });
    const hints = browserBitDepthHints();
    expect(hints.reportedRGBBits).toBe(30);
    expect(hints.reportsAtLeast10BitsPerChannel).toBe(true);
    expect(hints.reportsHDRCapability).toBe(false);
  });
});

describe("_screenMeasurePrecisionBackground helpers", () => {
  test("toFloat16 rounds to the RGBA16F value the buffer stores (ties to even)", () => {
    // 1/3 and the glossary default 0.3333 both land on the same float16.
    expect(toFloat16(1 / 3)).toBe(0.333251953125);
    expect(toFloat16(0.3333)).toBe(0.333251953125);
    expect(toFloat16(PEDESTAL_CODE)).toBe(PEDESTAL_CODE);
    // The first-cut background, as the buffer held it (measured 0.0800171).
    expect(toFloat16(0.08)).toBeCloseTo(0.080017089844, 12);
    // Exactly representable values are unchanged.
    for (const v of [0, 0.25, 0.5, 0.75, 1, 1.5, 0.08001708984375]) {
      expect(toFloat16(v)).toBe(v);
    }
    // Ties go to even: 1 + 1.5 ulp (ulp = 2^-10 in [1,2)) → 1 + 2 ulp.
    expect(toFloat16(1 + 1.5 * Math.pow(2, -10))).toBe(
      1 + 2 * Math.pow(2, -10),
    );
    // Subnormals share the fixed spacing 2^-24.
    expect(toFloat16(Math.pow(2, -24) * 3.4)).toBe(Math.pow(2, -24) * 3);
    expect(toFloat16(-0.08)).toBeCloseTo(-0.080017089844, 12);
  });

  test("parsePrecisionBackground: number or string in [0, 1 − 1/127], float16-snapped; else undefined", () => {
    expect(MAX_PRECISION_BACKGROUND).toBeCloseTo(0.992126, 6);
    expect(parsePrecisionBackground("0.3333")).toBe(PEDESTAL_CODE);
    expect(parsePrecisionBackground(1 / 3)).toBe(PEDESTAL_CODE);
    expect(parsePrecisionBackground(" 0 ")).toBe(0);
    expect(parsePrecisionBackground(0.08)).toBeCloseTo(0.080017089844, 12);
    for (const bad of [
      "",
      "  ",
      "abc",
      -0.01,
      0.995,
      1,
      NaN,
      Infinity,
      null,
      undefined,
      true,
    ])
      expect(parsePrecisionBackground(bad as any)).toBeUndefined();
  });

  test("isOnCodeGrid: only 0, 1/3, 2/3 (within 0.0005) sit on every even bit depth's grid", () => {
    for (const ok of [0, 1 / 3, 2 / 3, PEDESTAL_CODE, 0.3333, 0.6667, 0.0004])
      expect(isOnCodeGrid(ok)).toBe(true);
    for (const off of [0.08, 0.5, 0.33, 0.34, 0.25, 0.9])
      expect(isOnCodeGrid(off)).toBe(false);
  });
});

describe("_screenMeasurePrecisionFlicker helpers", () => {
  test("defaults and ceiling: 8 Hz default; 30 Hz = one swap per 60 Hz frame", () => {
    expect(DEFAULT_FLICKER_HZ).toBe(8);
    expect(MAX_FLICKER_HZ).toBe(30);
  });

  test("parseFlickerHz: number or string in (0, 30]; else undefined", () => {
    expect(parseFlickerHz("8")).toBe(8);
    expect(parseFlickerHz(8)).toBe(8);
    expect(parseFlickerHz(" 0.5 ")).toBe(0.5);
    expect(parseFlickerHz(30)).toBe(30);
    for (const bad of [
      "",
      "abc",
      0,
      -1,
      30.01,
      60,
      NaN,
      Infinity,
      null,
      undefined,
    ])
      expect(parseFlickerHz(bad as any)).toBeUndefined();
  });

  test("flickerPhaseAt: two phases per cycle, 2·hz changes per second, phase 0 first", () => {
    // At 8 Hz a half-cycle lasts 62.5 ms.
    expect(flickerPhaseAt(0, 8)).toBe(0);
    expect(flickerPhaseAt(0.03, 8)).toBe(0);
    expect(flickerPhaseAt(0.07, 8)).toBe(1);
    expect(flickerPhaseAt(0.13, 8)).toBe(0);
    // Count phase changes over one second of 1 ms samples: 2·hz.
    for (const hz of [1, 4, 8]) {
      let changes = 0;
      let last = flickerPhaseAt(0, hz);
      for (let ms = 1; ms <= 1000; ms++) {
        const p = flickerPhaseAt(ms / 1000, hz);
        if (p !== last) changes++;
        last = p;
      }
      expect(changes).toBe(2 * hz);
    }
  });
});

describe("display precision test (source contracts)", () => {
  test("_screenMeasurePrecisionFlickerBool/Hz resolve like the other _screen* parameters and drive a color exchange", () => {
    const pipeline = read(path.join("components", "screenColorPipeline.js"));
    expect(pipeline).toMatch(
      /resolveScreenParam\(\s*paramReader,\s*"_screenMeasurePrecisionFlickerBool",\s*parseBoolLike,?\s*\)\s*\?\?\s*false/,
    );
    expect(pipeline).toMatch(
      /resolveScreenParam\(\s*paramReader,\s*"_screenMeasurePrecisionFlickerHz",\s*parseFlickerHz,?\s*\)\s*\?\?\s*DEFAULT_FLICKER_HZ/,
    );
    const threshold = read("threshold.js");
    expect(threshold).toMatch(
      /flicker:\s*resolveScreenMeasurePrecisionFlickerBool\(paramReader\)/,
    );
    expect(threshold).toMatch(
      /flickerHz:\s*resolveScreenMeasurePrecisionFlickerHz\(paramReader\)/,
    );
    const src = read(path.join("components", "displayPrecisionTest.js"));
    expect(src).toMatch(/flicker = false,/);
    expect(src).toMatch(/flickerHz = DEFAULT_FLICKER_HZ,/);
    // A cell per digit, drawn beneath it and colored by the float filter
    // that colors the text, and the two colors exchanged each half-cycle:
    // the digit takes the pedestal's color while its cell shows the step.
    expect(src).toMatch(/cell\.name = `displayPrecisionCell-\$\{i\}`/);
    expect(src).toMatch(/syncTextColorFilter\(cell, stepColors\[i\], 1\)/);
    expect(src).toMatch(
      /digits\[i\]\.setColor\(phase \? pedestalColor : stepColors\[i\]\)/,
    );
    expect(src).toMatch(/if \(cells\[i\]\) cells\[i\]\.visible = phase === 1/);
    expect(src).toMatch(/flickerPhaseAt\(/);
    // Recorded: request, achieved rate, and the CSV columns.
    expect(src).toMatch(/hzMeasured:/);
    expect(src).toMatch(/addData\(\s*"displayPrecisionFlickerBool"/);
    expect(src).toMatch(/addData\(\s*"displayPrecisionFlickerHz"/);
    // The compiler validates the rate and cautions about flicker without a test.
    const validator = read(
      path.join("preprocess", "validateExperimentTable.ts"),
    );
    expect(validator).toMatch(/const checkScreenMeasurePrecisionFlicker/);
    expect(validator).toMatch(/^\s*checkScreenMeasurePrecisionFlicker,$/m);
  });

  test("each frame is drawn once into a float16 texture, checked against the live rendering, and then only shown", () => {
    const src = read(path.join("components", "displayPrecisionTest.js"));
    const build = src.slice(
      src.indexOf("const buildScene = ("),
      src.indexOf("export const showDisplayPrecisionTest"),
    );
    // Drawn by the live path into a float16 texture that is copied to the
    // canvas without resampling.
    expect(build).toMatch(/PIXI\.RenderTexture\.create\(\{/);
    expect(build).toMatch(/type: PIXI\.TYPES\.HALF_FLOAT/);
    expect(build).toMatch(/scaleMode: PIXI\.SCALE_MODES\.NEAREST/);
    expect(build).toMatch(/renderTexture: texture,/);
    // Trusted only if it reproduces the live rendering, value for value…
    const liveAt = build.indexOf("renderer.render(root);");
    const copyAt = build.indexOf("renderer.render(stage);");
    expect(liveAt).toBeGreaterThan(-1);
    expect(copyAt).toBeGreaterThan(liveAt);
    expect(build).toMatch(/readDrawingBufferRect\(/);
    expect(build).toMatch(/if \(a\[i\] !== b\[i\]\) return false/);
    // …else the scene keeps rendering live, as it used to.
    expect(build).toMatch(
      /if \(prerendered\) renderer\.render\(stage\);\s*else win\.render\(\);/,
    );
    // The page's loop draws only when the frame changes (or to keep a
    // static page alive), and never through Window.render itself.
    const loop = src.slice(
      src.indexOf("const loop = () => {"),
      src.indexOf("    loop();"),
    );
    expect(loop).toMatch(
      /if \(redraw \|\| now - lastRenderAt >= KEEP_ALIVE_MS\) \{\s*scene\.render\(\);/,
    );
    expect(loop).not.toMatch(/win\.render\(\)/);
    // The result says which rendering was used.
    expect(src).toMatch(
      /rendering: scene && scene\.prerendered \? "prerendered" : "live"/,
    );
  });

  test("_screenMeasurePrecisionShow resolves like the other _screen* parameters and decides when the result is shown", () => {
    const pipeline = read(path.join("components", "screenColorPipeline.js"));
    expect(pipeline).toMatch(
      /resolveScreenParam\(\s*paramReader,\s*"_screenMeasurePrecisionShow",\s*parsePrecisionShow,?\s*\)\s*\?\?\s*DEFAULT_PRECISION_SHOW/,
    );
    const threshold = read("threshold.js");
    expect(threshold).toMatch(
      /show:\s*resolveScreenMeasurePrecisionShow\(paramReader\)/,
    );
    const src = read(path.join("components", "displayPrecisionTest.js"));
    expect(src).toMatch(/show = DEFAULT_PRECISION_SHOW,/);
    expect(src).toMatch(
      /const showMode = parsePrecisionShow\(show\) \?\? DEFAULT_PRECISION_SHOW/,
    );
    // The translated sentence, with an English fallback.
    expect(src).toContain('"EE_ShowMeasuredPrecision"');
    expect(src).toContain(
      "Thank you. With your help, the screen achieved [[NN]] bits per channel.",
    );
    // now: scored and marked live. later: the first RETURN freezes the
    // number and shows the result; the second ends the page. never: neither.
    expect(src).toMatch(
      /const marking = show === "now" \|\| stage === "review"/,
    );
    expect(src).toMatch(
      /if \(show === "later" && typed\.length > 0\) \{\s*stage = "review";/,
    );
    expect(src).toMatch(/if \(stage !== "typing"\) return;/);
    expect(src).toMatch(/if \(show !== "never"\) below\.appendChild\(result\)/);
    // A held or bounced RETURN does not skip the result.
    expect(src).toMatch(/if \(!e\.repeat\) proceedNow\(\)/);
    expect(src).toMatch(/performance\.now\(\) - reviewSince < REVIEW_GUARD_MS/);
    expect(src).toMatch(/show: showMode,/);
  });

  test("_screenMeasurePrecisionBackground resolves like the other _screen* parameters and reaches the test", () => {
    const pipeline = read(path.join("components", "screenColorPipeline.js"));
    expect(pipeline).toMatch(
      /export const resolveScreenMeasurePrecisionBackground/,
    );
    expect(pipeline).toMatch(
      /resolveScreenParam\(\s*paramReader,\s*"_screenMeasurePrecisionBackground",\s*parsePrecisionBackground,?\s*\)\s*\?\?\s*PEDESTAL_CODE/,
    );
    // threshold.js hands the resolved value to the routine…
    const threshold = read("threshold.js");
    expect(threshold).toMatch(
      /background:\s*resolveScreenMeasurePrecisionBackground\(paramReader\)/,
    );
    // …which snaps it to float16, defaults to PEDESTAL_CODE, draws the digits
    // one step above it, and records the value used plus its grid status.
    const src = read(path.join("components", "displayPrecisionTest.js"));
    expect(src).toMatch(/background = PEDESTAL_CODE,/);
    expect(src).toMatch(/parsePrecisionBackground\(background\)/);
    expect(src).toMatch(/const stepColor = gray\(pedestal \+ v\)/);
    expect(src).toMatch(
      /pedestalOnCodeGrid: isOnCodeGrid\(pedestal\)|const pedestalOnCodeGrid = isOnCodeGrid\(pedestal\)/,
    );
    expect(src).toMatch(/pedestal,\s*pedestalOnCodeGrid,/);
    expect(src).toMatch(
      /addData\(\s*"displayPrecisionBackground",\s*pedestal\)/,
    );
    // The compiler validates the range and cautions about off-grid values.
    const validator = read(
      path.join("preprocess", "validateExperimentTable.ts"),
    );
    expect(validator).toMatch(/const checkScreenMeasurePrecisionBackground/);
    expect(validator).toMatch(/^\s*checkScreenMeasurePrecisionBackground,$/m);
  });

  test("_screenMeasurePrecision resolves like the other _screen* parameters", () => {
    const src = read(path.join("components", "screenColorPipeline.js"));
    expect(src).toMatch(/export const resolveScreenMeasurePrecision/);
    // The three canonical values, defaulting to assume8Bit.
    expect(src).toContain('"assume8Bit"');
    expect(src).toContain('"test1Digit"');
    expect(src).toContain('"test2Digits"');
    expect(src).toMatch(
      /resolveScreenParam\(\s*paramReader,\s*"_screenMeasurePrecision"/,
    );
    expect(src).toMatch(/\?\?\s*"assume8Bit"/);
  });

  test("threshold.js runs the screen tests after camera choice and before RC size/distance calibration", () => {
    const src = read("threshold.js");
    // Still on the main flow after displayNeedsPage; sound cal stays after.
    const order = [
      "flowScheduler.add(displayNeedsPage)",
      "flowScheduler.add(startSoundCalibration)",
      "flowScheduler.add(experimentInit)",
    ].map((s) => src.indexOf(s));
    expect(order.every((i) => i !== -1)).toBe(true);
    expect([...order]).toEqual([...order].sort((a, b) => a - b));
    // Not scheduled after sound calibration anymore — invoked inside
    // displayNeedsPage just before rcCalibration.
    expect(src).not.toMatch(
      /flowScheduler\.add\(displayPrecisionTestRoutine\)/,
    );
    expect(src).not.toMatch(
      /flowScheduler\.add\(colorPipelineTestPageRoutine\)/,
    );
    const needsPage = src.slice(
      src.indexOf("async function displayNeedsPage"),
      src.indexOf("async function experimentInit"),
    );
    const screenTestsAt = needsPage.indexOf(
      "await displayPrecisionTestRoutine()",
    );
    const colorCalAt = needsPage.indexOf(
      "await colorPipelineTestPageRoutine()",
    );
    const rcAt = needsPage.indexOf('setCurrentFn("rcCalibration")');
    expect(screenTestsAt).toBeGreaterThan(-1);
    expect(colorCalAt).toBeGreaterThan(screenTestsAt);
    expect(rcAt).toBeGreaterThan(colorCalAt);
    // The routine gates the page on _screenMeasurePrecision, records the
    // browser hints for every experiment, and re-records the pipeline
    // report once the ExperimentHandler exists (and the LSB is final).
    expect(src).toMatch(/recordDisplayBitDepthHints\(psychoJS\)/);
    expect(src).toMatch(/displayPrecisionTestMode\(paramReader\)/);
    const routineBody = src.slice(
      src.indexOf("async function displayPrecisionTestRoutine"),
      src.indexOf("async function colorPipelineTestPageRoutine"),
    );
    expect(routineBody).toMatch(/showDisplayPrecisionTest\(\{/);
    expect(routineBody).toMatch(/logScreenColorPipelineReport\(psychoJS, rc\)/);
  });

  test("RemoteCalibrator's face model is held off the GPU while the page is up", () => {
    const src = read(path.join("components", "displayPrecisionTest.js"));
    const holdAt = src.indexOf("const faceTracking = holdFaceTracking(rc);");
    // Held only when the test really runs (after the float16 guard), and
    // before the page and its flicker start.
    expect(holdAt).toBeGreaterThan(
      src.indexOf("if (!bootReport.float16Backbuffer)"),
    );
    expect(holdAt).toBeLessThan(src.indexOf("ui = mountResponseUi({"));
    // Given back in finally, so an error cannot leave tracking off.
    expect(src).toMatch(/finally\s*\{[\s\S]*faceTracking\.release\(\)/);
    // The result says whether there was a running loop to hold.
    expect(src).toMatch(/faceTrackingPaused: faceTracking\.held/);
  });

  test("the test suspends dither, measures, sets the LSB, then resumes", () => {
    const src = read(path.join("components", "displayPrecisionTest.js"));
    const suspendAt = src.indexOf("suspendDither()");
    const chooseAt = src.indexOf("setDitherLsb(score.chosenDitherLsb)");
    const resumeAt = src.indexOf("resumeDither()");
    expect(suspendAt).toBeGreaterThan(-1);
    expect(chooseAt).toBeGreaterThan(suspendAt);
    expect(resumeAt).toBeGreaterThan(chooseAt);
    // Restoration lives in finally so an error cannot leave dither off.
    expect(src).toMatch(/finally\s*\{[\s\S]*resumeDither\(\)/);
  });

  test("stimulus prefers 216 pt (288 px) bold Arial digits, scaled to keep side and bottom margins, LTR, on an on-grid gray pedestal", () => {
    const src = read(path.join("components", "displayPrecisionTest.js"));
    expect(src).toMatch(/DIGIT_HEIGHT_PX = 288/);
    expect(src).toMatch(/DIGIT_SIDE_MARGIN_PX = 48/);
    expect(src).toMatch(/fitPrecisionLayout\(\{/);
    expect(src).toMatch(/maxDigitHeightPx: DIGIT_HEIGHT_PX,/);
    expect(src).toMatch(/BOTTOM_MARGIN_PX/);
    expect(src).toMatch(/Arial/);
    expect(src).toMatch(/bold: true/);
    expect(src).toMatch(/randomTargetDigits/);
    expect(src).toContain('input.dir = "ltr"');
    // Digits sit one code-step above a gray pedestal (off the sRGB toe, so
    // visibility does not depend on the display's black level or ICC
    // profile) that is float16(1/3) EXACTLY: on the code grid of every even
    // bit depth. A mid-code pedestal (e.g. the first-cut 0.08 = 20.40 in
    // 8-bit codes) lets sub-LSB steps cross a rounding boundary and read as
    // full codes — an 8-bit display then over-reads as 10-bit. The constant
    // lives in the import-free scoring module, shared with the ColorCAL
    // transfer-function test (colorPipelineTestPage.js, Test 9).
    const scoringSrc = read(
      path.join("components", "displayPrecisionScoring.js"),
    );
    expect(scoringSrc).toMatch(/export const PEDESTAL_CODE = 0\.333251953125/);
    expect(src).toMatch(
      /import \{[^}]*\bPEDESTAL_CODE\b[^}]*\} from "\.\/displayPrecisionScoring\.js"/,
    );
    // The pedestal is the resolved _screenMeasurePrecisionBackground
    // (default PEDESTAL_CODE); each digit is one precision step above it.
    expect(src).toMatch(/const pedestal = parsedBackground \?\? PEDESTAL_CODE/);
    expect(src).toMatch(/const stepColor = gray\(pedestal \+ v\)/);
  });

  test("float16 guard: refuses to run and marks the result invalid without RGBA16F", () => {
    const src = read(path.join("components", "displayPrecisionTest.js"));
    // The run checks the achieved buffer and bails before showing anything.
    expect(src).toMatch(/if \(!bootReport\.float16Backbuffer\)/);
    expect(src).toMatch(/valid: false/);
    expect(src).toMatch(/float16Achieved: false/);
    expect(src).toMatch(/skippedReason/);
    // The successful path marks the run valid.
    expect(src).toMatch(/valid: true/);
    expect(src).toMatch(/float16Achieved: true/);
  });

  test("instructions and Look/Type-here labels come from International Phrases with English fallbacks", () => {
    const src = read(path.join("components", "displayPrecisionTest.js"));
    expect(src).toContain('"EE_typeNumberToMeasurePrecision"');
    expect(src).toContain(
      "Type the very faint number into the space below it. Then press **Return** or click **Proceed**.",
    );
    expect(src).toContain('"EE_LookHere"');
    expect(src).toContain("Look here:");
    expect(src).toContain('"EE_TypeHere"');
    expect(src).toContain("Type here (or click below):");
    expect(src).toContain("eeDisplayPrecisionLookHere");
    expect(src).toContain("eeDisplayPrecisionTypeHere");
    // Instructions, labels and result share one text size: 2.5rem, double
    // the former 1.25rem.
    expect(src).toMatch(/const TEXT_REM = 2\.5;/);
    // The typed number is set like the target: same font and size, one
    // slot per digit, a line one font size tall.
    expect(src).toMatch(/fontSize: `\$\{h\}px`,\s*lineHeight: `\$\{h\}px`,/);
    expect(src).toMatch(/left: `\$\{i \* advancePx\}px`,/);
    // **…** (and the endpoint's pre-converted <strong>) render bold via the
    // codebase-wide phrase renderer.
    expect(src).toMatch(/renderMarkdown\(/);
    expect(src).toMatch(/from "\.\/markdownInline\.js"/);
    // The Proceed button label is the translated T_proceed.
    expect(src).toContain('"T_proceed"');
  });

  test("non-Latin keyboards: clickable digits 0…9 and an on-screen delete", () => {
    const src = read(path.join("components", "displayPrecisionTest.js"));
    expect(src).toContain("eeDisplayPrecisionDigit");
    expect(src).toContain("eeDisplayPrecisionDelete");
    expect(src).toContain("⌫");
  });

  test("results carry the three hint columns and the precision columns", () => {
    const src = read(path.join("components", "displayPrecisionTest.js"));
    for (const column of [
      "reportedRGBBits",
      "reportsAtLeast10BitsPerChannel",
      "reportsHDRCapability",
      "displayPrecisionValid",
      "displayPrecisionBackground",
      "displayPrecisionTargetString",
      "displayPrecisionResponse",
      "displayPrecisionDigitsCorrect",
      "displayPrecisionBits",
      "displayPrecisionLsb",
      "screenDitherLsb",
      "displayPrecisionTest",
    ])
      expect(src).toMatch(new RegExp(`addData\\(\\s*"${column}"`));
    // Hints come from the recommended browser reports.
    const scoring = read(path.join("components", "displayPrecisionScoring.js"));
    expect(scoring).toContain("screen.colorDepth");
    expect(scoring).toContain("(min-color: 10)");
    expect(scoring).toContain("(dynamic-range: high)");
  });

  test("simulated runs self-drive: page auto-submits, sim loop stands down", () => {
    const page = read(path.join("components", "displayPrecisionTest.js"));
    expect(page).toMatch(/targetString\.slice\(0, 2 \* digitsPerLevel\)/);
    expect(page).toContain("window.__EEdisplayPrecisionSubmit");
    const sim = read(path.join("components", "simulatedParticipant.ts"));
    expect(sim).toContain("[data-ee-display-precision-page]");
  });

  test("blackout detection scales its threshold with the active dither LSB", () => {
    const src = read(path.join("components", "boundingNew.js"));
    const fn = src.slice(src.indexOf("const isPointBlack"));
    expect(fn).toMatch(/getColorPipelineReport\(\)/);
    expect(fn).toMatch(/0\.5 \/ 255 \+[\s\S]*ditherLsb/);
  });
});
