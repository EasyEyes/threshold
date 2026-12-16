/**
 * e2e test of which color parameter colors what.
 *
 *   fontColorRGBA     every letter: the target and flankers of crowding
 *                     (targetKind=letter), and the targets and border
 *                     characters of targetKind=repeatedLetters.
 *   markingColorRGBA  the fixation crosshair, and no letter.
 *
 * repeatedLetters used to draw its letters in markingColorRGBA.
 *
 * It runs the REAL app with the simulated participant. Every animation
 * frame it notes the color of each letter stim and each crosshair stim
 * that is being drawn, and, for repeatedLetters, reads the pixels of a
 * border character and of a target back from the drawing buffer.
 *
 * The table (tests/sim/assets/letter-color-sim.csv) has a gray screen, a
 * green marking color, and three blocks:
 *   1. crowding with separate flankers (spacingRelationToSize=ratio), blue.
 *   2. crowding with target and flankers in one string (typographic), yellow.
 *   3. repeatedLetters, red.
 *
 * The test ends when the repeated letters have been drawn, not at the end
 * of the study: the simulated participant gives one answer per screen, and
 * repeatedLetters waits for two. That is why repeatedLetters is last.
 *
 * Requires the compiled, simulated example. Build it with:
 *   cp tests/sim/assets/letter-color-sim.csv examples/tables/
 *   (cd examples && npx tsx buildExamples.ts letter-color-sim.csv --simulate)
 * (Tests skip themselves if it is absent, as elsewhere in tests/e2e/.)
 */
import { test, expect } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

const EXPERIMENT_DIR = "examples/generated/letter-color-sim";
const EXPERIMENT = `/${EXPERIMENT_DIR}/index.html`;

const experimentExists = () =>
  fs.existsSync(path.join(__dirname, "..", "..", EXPERIMENT_DIR, "index.html"));

const LSB = 1 / 255;

// From the table.
const SCREEN = 0.25;
const MARKING_RGB = [0, 1, 0];
const BLUE = [0, 0, 1];
const YELLOW = [1, 1, 0];
const RED = [1, 0, 0];

type Seen = {
  /** "target", "flanker", "repeatedTarget", "repeatedBorder" or "fixation". */
  kind: string;
  /** The color the stim was given, as R, G, B in 0…1. */
  color: number[];
  opacity: number;
};
type Pixels = { kind: string; min: number[]; max: number[] };

/**
 * Each animation frame, note every letter and crosshair stim being drawn.
 * `__seen` keeps one entry per new (kind, color, opacity);
 * `__repeatedPixels` keeps the pixels of one border character and one
 * target of the repeated letters.
 */
const installSampler = () => {
  const w = window as any;
  w.__seen = [];
  w.__repeatedPixels = [];
  w.__samplerErrors = [];
  // A stim's color is a util.Color (R, G, B in 0…1) or an "rgba(…)" string
  // (R, G, B in 0…255).
  const rgbOf = (c: any): number[] | undefined => {
    if (c == null) return undefined;
    if (c.rgb && typeof c.rgb.length === "number") return Array.from(c.rgb);
    const m = String(c).match(/rgba?\(([^)]+)\)/);
    return m
      ? m[1]
          .split(",")
          .slice(0, 3)
          .map((v) => Number(v) / 255)
      : undefined;
  };
  const kindOf = (name: string) =>
    /^target-\d+-target[12]$/.test(name)
      ? "repeatedTarget"
      : /^target-\d+-border$/.test(name)
      ? "repeatedBorder"
      : name === "target"
      ? "target"
      : /^flanker[1-4]$/.test(name)
      ? "flanker"
      : /^fixation-\d+$/.test(name)
      ? "fixation"
      : undefined;
  const known = new Set<string>();
  const sample = () => {
    const probe = w.__EEcolorProbe;
    const drawList = probe?.psychoJS?.window?._drawList;
    if (!Array.isArray(drawList)) return;
    const repeated: Record<string, any[]> = {
      repeatedTarget: [],
      repeatedBorder: [],
    };
    for (const stim of drawList) {
      const kind = kindOf(String(stim._name));
      if (!kind) continue;
      // An empty letter stim draws nothing, and nor does one at opacity 0
      // (crowding draws its letters that way before the target's onset).
      if (kind !== "fixation" && String(stim._text ?? "") === "") continue;
      if (kind !== "fixation" && stim._opacity === 0) continue;
      // The crosshair is made of lines; a letter has a (fill) color.
      const color = rgbOf(kind === "fixation" ? stim._lineColor : stim._color);
      if (!color) {
        w.__samplerErrors.push(`no color for ${stim._name}`);
        continue;
      }
      const key = `${kind}|${color.join(",")}|${stim._opacity}`;
      if (!known.has(key)) {
        known.add(key);
        w.__seen.push({ kind, color, opacity: stim._opacity });
      }
      if (repeated[kind] && stim._pixi) repeated[kind].push(stim);
    }
    // Once, when the repeated letters are up: the pixels of the border
    // character and of the target that are farthest from the middle of
    // the screen, clear of the crosshair there.
    if (
      !w.__repeatedPixels.length &&
      repeated.repeatedTarget.length &&
      repeated.repeatedBorder.length
    ) {
      probe.renderFrames(1);
      for (const kind of ["repeatedBorder", "repeatedTarget"]) {
        const far = repeated[kind].reduce((a: any, b: any) =>
          Math.hypot(b._pos[0], b._pos[1]) > Math.hypot(a._pos[0], a._pos[1])
            ? b
            : a,
        );
        const side = Math.max(8, Number(far._height) || 8);
        const at = probe.readRect(far._pos[0], far._pos[1], side, side);
        w.__repeatedPixels.push({
          kind,
          min: at.min.slice(0, 3),
          max: at.max.slice(0, 3),
        });
      }
    }
  };
  const tick = () => {
    try {
      sample();
    } catch (e) {
      // Never let the sampler disturb the experiment.
      w.__samplerErrors.push(String(e));
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

const sameColor = (a: number[], b: number[]) =>
  a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-6);

test.describe("color of letters and of the fixation crosshair", () => {
  test.beforeEach(() => {
    test.skip(
      !experimentExists(),
      `${EXPERIMENT_DIR} not compiled (see the header of this file)`,
    );
  });

  test("letters are fontColorRGBA; only the crosshair is markingColorRGBA", async ({
    page,
  }) => {
    test.setTimeout(240000);
    const errors: string[] = [];
    page.on("pageerror", (e: Error) => errors.push(e.message));
    await page.addInitScript(installSampler);
    await page.goto(`${EXPERIMENT}?colorPipelineProbe=1&seed=1`);
    // The repeated letters are the last thing the study draws.
    await page.waitForFunction(
      () =>
        (window as any).__repeatedPixels?.length === 2 ||
        (window as any).__samplerErrors?.length > 0,
      null,
      { timeout: 200000 },
    );
    const seen: Seen[] = await page.evaluate(() => (window as any).__seen);
    const repeatedPixels: Pixels[] = await page.evaluate(
      () => (window as any).__repeatedPixels,
    );
    const samplerErrors: string[] = await page.evaluate(
      () => (window as any).__samplerErrors,
    );

    expect(errors).toEqual([]);
    expect(samplerErrors).toEqual([]);

    const colorsOf = (kind: string) =>
      seen.filter((s) => s.kind === kind).map((s) => s.color);

    // Crowding: the target is the font color of its block (blue, then
    // yellow), and so is every flanker (block 1 has separate flankers; in
    // block 2 they are part of the target's string).
    expect(colorsOf("target")).toEqual([BLUE, YELLOW]);
    expect(colorsOf("flanker")).toEqual([BLUE]);

    // repeatedLetters: targets and border characters, all in the font color.
    expect(colorsOf("repeatedTarget")).toEqual([RED]);
    expect(colorsOf("repeatedBorder")).toEqual([RED]);

    // The crosshair is the marking color, whenever one is shown.
    const fixationColors = colorsOf("fixation");
    expect(fixationColors.length).toBeGreaterThan(0);
    for (const c of fixationColors) expect(c).toEqual(MARKING_RGB);

    // No letter was ever drawn in the marking color, and all were opaque.
    for (const s of seen.filter((s) => s.kind !== "fixation")) {
      expect(sameColor(s.color, MARKING_RGB), s.kind).toBe(false);
      expect(s.opacity, s.kind).toBe(1);
    }

    // The pixels of a repeated border character and of a repeated target:
    // red ink on a gray screen. Red reaches the font's red, and green and
    // blue never rise above the screen, as they would if the letter were
    // drawn in the (green) marking color.
    expect(repeatedPixels.map((p) => p.kind)).toEqual([
      "repeatedBorder",
      "repeatedTarget",
    ]);
    for (const p of repeatedPixels) {
      expect(p.max[0], p.kind).toBeGreaterThan(1 - 2 * LSB);
      expect(p.max[1], p.kind).toBeLessThan(SCREEN + 2 * LSB);
      expect(p.max[2], p.kind).toBeLessThan(SCREEN + 2 * LSB);
    }
  });
});
