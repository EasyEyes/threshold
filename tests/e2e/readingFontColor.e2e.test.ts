/**
 * e2e test of the color of ordinary reading (targetKind=reading).
 *
 * Every kind of reading draws its text the same way: in fontColorRGBA
 * (four numbers, or the name of a color) at fontTransparency. With color A
 * and fontTransparency a, the effective transparency is t = a*A, and a
 * fully covered pixel shows the RGB value whose light is
 *
 *   t * light(R, G, B) + (1 - t) * light(screen)
 *
 * The text is drawn opaque in that color (components/fontTransparency.ts).
 * fontTransparency.e2e.test.ts checks this for rsvpReading; this file
 * checks it for the page of text of ordinary reading (the Paragraph of
 * components/readingAddons.js), which used to be drawn in markingColorRGBA.
 *
 * It runs the REAL app with the simulated participant, and asserts on the
 * stims and on pixels read back from the drawing buffer.
 *
 * Requires the compiled, simulated example. Build it with:
 *   cp tests/sim/assets/reading-color-sim.csv examples/tables/
 *   cp tests/sim/assets/texts/short-reading.txt examples/texts/
 *   (cd examples && npx tsx buildExamples.ts reading-color-sim.csv --simulate)
 * (Tests skip themselves if it is absent, as elsewhere in tests/e2e/.)
 *
 * The table itself turns color management on (_needColorFloat16Bool and
 * _screenDitherBool TRUE); the 8-bit run switches it off by URL, which the
 * app honors only under ?colorPipelineProbe.
 */
import { test, expect } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import Papa from "papaparse";

const EXPERIMENT_DIR = "examples/generated/reading-color-sim";
const EXPERIMENT = `/${EXPERIMENT_DIR}/index.html`;

const experimentExists = () =>
  fs.existsSync(path.join(__dirname, "..", "..", EXPERIMENT_DIR, "index.html"));

const PIPELINE_OFF = "_needColorFloat16Bool=FALSE&_screenDitherBool=FALSE";

const LSB = 1 / 255;

// screenColorRGBA of every block in the table.
const SCREEN = 0.25;
// markingColorRGBA of every block in the table. It must not color the text.
const MARKING_RGB = [0, 1, 0];

// The table, block by block: the R, G, B and A of the font color (block 3
// gives it by the name that block 1 gave it), and fontTransparency.
const BLOCKS = [
  { blockCondition: "1_1", rgb: [1, 0, 0], alpha: 1, fontTransparency: 0.32 },
  { blockCondition: "2_1", rgb: [0, 0, 1], alpha: 0.5, fontTransparency: 0.1 },
  { blockCondition: "3_1", rgb: [1, 0, 0], alpha: 1, fontTransparency: 0.1 },
  { blockCondition: "4_1", rgb: [1, 1, 1], alpha: 1, fontTransparency: 1 },
];
const PAGES_PER_BLOCK = 2;

// The results CSV keeps about ten significant digits; compare to six
// decimal places.
const CSV_DIGITS = 6;

// The sRGB transfer curve (RGB value <-> linear light), written out here
// so that the check does not lean on the app's own copy.
const toLight = (value: number) =>
  value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
const toRgbValue = (light: number) =>
  light <= 0.0031308 ? 12.92 * light : 1.055 * Math.pow(light, 1 / 2.4) - 0.055;

/** The color of the text: its font color mixed with the screen, in light. */
const mixedColor = (fontRgb: number[], transparency: number): number[] =>
  fontRgb.map((c) =>
    toRgbValue(
      transparency * toLight(c) + (1 - transparency) * toLight(SCREEN),
    ),
  );

type Sample = {
  name: string;
  text: string;
  opacity: number;
  /** The color the stim was given, as R, G, B in 0…1. */
  color: number[];
  min: number[];
  max: number[];
};

/**
 * Each animation frame, look for lines of the reading page being drawn; for
 * each new one, render a frame and read back the pixels of the middle of
 * the screen, which holds the page and bare screen and nothing else.
 */
const installPageSampler = () => {
  (window as any).__readingSamples = [];
  const seen = new WeakSet();
  const tick = () => {
    const probe = (window as any).__EEcolorProbe;
    const drawList = probe?.psychoJS?.window?._drawList;
    if (Array.isArray(drawList)) {
      for (const stim of drawList) {
        if (!/^readingParagraph-/.test(String(stim._name))) continue;
        if (seen.has(stim) || !stim._pixi) continue;
        seen.add(stim);
        probe.renderFrames(1);
        const at = probe.readRect(0, 0, 600, 240);
        (window as any).__readingSamples.push({
          name: String(stim._name),
          text: String(stim._text),
          opacity: stim._opacity,
          // The page's stims are given a util.Color, which keeps R, G, B
          // in 0…1.
          color: Array.from(stim._color.rgb),
          min: at.min.slice(0, 3),
          max: at.max.slice(0, 3),
        });
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

const runStudy = async (page: any, query: string) => {
  const errors: string[] = [];
  page.on("pageerror", (e: Error) => errors.push(e.message));
  await page.addInitScript(installPageSampler);
  const download = page.waitForEvent("download", {
    predicate: (d: any) => d.suggestedFilename().endsWith(".csv"),
    timeout: 200000,
  });
  await page.goto(
    `${EXPERIMENT}?colorPipelineProbe=1${query ? `&${query}` : ""}&seed=1`,
  );
  const csvPath = await (await download).path();
  const rows = Papa.parse(fs.readFileSync(csvPath, "utf8"), {
    header: true,
    skipEmptyLines: true,
  }).data as Record<string, string>[];
  const samples: Sample[] = await page.evaluate(
    () => (window as any).__readingSamples,
  );
  const trials = rows.filter((r) => (r.actualFontTransparency ?? "") !== "");
  return { errors, samples, trials };
};

/** The color a sampled line's stim was given, as R, G, B in 0…1. */
const stimColor = (s: Sample): number[] => s.color;

/** Covered-pixel error of one sampled line, against the color expected. */
const pixelError = (s: Sample, expected: number[]): number =>
  Math.max(
    ...expected.map((e, i) => {
      // The covered pixel is the extreme on the far side of the screen color.
      const measured = e >= SCREEN ? s.max[i] : s.min[i];
      return Math.abs(measured - e);
    }),
  );

const sameColor = (a: number[], b: number[]) =>
  a.every((v, i) => Math.abs(v - b[i]) < 1e-6);

const checkStudy = (
  { errors, samples, trials }: Awaited<ReturnType<typeof runStudy>>,
  pixelTolerance: number,
) => {
  expect(errors).toEqual([]);

  // One trial per page. Each reports the transparency its text was drawn
  // with, as rsvpReading does.
  expect(trials).toHaveLength(BLOCKS.length * PAGES_PER_BLOCK);
  for (const b of BLOCKS) {
    const ofBlock = trials.filter(
      (r) => r.block_condition === b.blockCondition,
    );
    expect(ofBlock).toHaveLength(PAGES_PER_BLOCK);
    for (const r of ofBlock) {
      expect(r.targetKind).toBe("reading");
      expect(Number(r.actualFontTransparency)).toBe(b.fontTransparency);
      expect(Number(r.actualFontEffectiveTransparency)).toBeCloseTo(
        b.fontTransparency * b.alpha,
        CSV_DIGITS,
      );
    }
  }
  // A color given by name is reported as the color it stands for.
  for (const r of trials.filter((r) => r.block_condition === "3_1"))
    expect(r.actualFontColorRGBA.replace(/\s/g, "")).toBe("1,0,0,1");

  // The lines of text that were drawn. Blocks run in order, so the colors
  // drawn, in order, are the colors of the blocks.
  expect(samples.length).toBeGreaterThanOrEqual(trials.length);
  const expectedColors = BLOCKS.map((b) =>
    mixedColor(b.rgb, b.fontTransparency * b.alpha),
  );
  const drawnColors: number[][] = [];
  for (const s of samples) {
    const c = stimColor(s);
    if (!drawnColors.length || !sameColor(drawnColors.at(-1)!, c))
      drawnColors.push(c);
  }
  expect(drawnColors).toHaveLength(expectedColors.length);
  drawnColors.forEach((drawn, block) =>
    drawn.forEach((c, channel) =>
      expect(c, `block ${block + 1}, channel ${channel}`).toBeCloseTo(
        expectedColors[block][channel],
        CSV_DIGITS,
      ),
    ),
  );

  // Every line is drawn opaque, never in the marking color, and its covered
  // pixels show the color its stim was given.
  samples.forEach((s, i) => {
    const line = `line ${i} (${s.name}, "${s.text}")`;
    expect(s.opacity, line).toBe(1);
    expect(sameColor(stimColor(s), MARKING_RGB), line).toBe(false);
    expect(pixelError(s, stimColor(s)), line).toBeLessThan(pixelTolerance);
  });
};

test.describe("color of ordinary reading text", () => {
  test.beforeEach(() => {
    test.skip(
      !experimentExists(),
      `${EXPERIMENT_DIR} not compiled (see the header of this file)`,
    );
  });

  test("simulated study, color management on", async ({ page }) => {
    test.setTimeout(240000);
    const run = await runStudy(page, "");
    const pipeline = await page.evaluate(
      () => (window as any).__EEcolorPipeline,
    );
    test.skip(
      !pipeline.floatColorPath,
      `float color path inactive here: ${pipeline.failures.join("; ")}`,
    );
    // Dither adds up to half a step of noise to the extremes read back.
    checkStudy(run, 1 * LSB);
  });

  test("simulated study, color management off", async ({ page }) => {
    test.setTimeout(240000);
    const run = await runStudy(page, PIPELINE_OFF);
    const pipeline = await page.evaluate(
      () => (window as any).__EEcolorPipeline,
    );
    expect(pipeline.applied).toBe(false);
    // 8-bit color, then 8-bit output: up to two steps from the ideal mix.
    checkStudy(run, 2 * LSB);
  });
});
