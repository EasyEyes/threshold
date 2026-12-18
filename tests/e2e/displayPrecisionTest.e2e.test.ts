/**
 * e2e for the visual display-precision test
 * (_screenMeasurePrecision → components/displayPrecisionTest.js).
 *
 * Uses the compiled simulated example (like colorPipelineTestPage.e2e.
 * test.ts): the sim participant walks the compatibility page (including
 * camera choice); the precision page then appears before RC size/distance
 * calibration and SELF-DRIVES (types the two brightest levels' digits
 * ~600 ms after mount — the deterministic 8-bit answer — and, when
 * _screenMeasurePrecisionShow=later shows the result, moves on from it
 * ~600 ms after that). The published
 * result object carries a pipeline snapshot taken DURING the test, so the
 * dither-suspension claim is asserted without racing the auto-submit. URL
 * overrides of _screen* parameters require instrumentation mode
 * (?colorPipelineProbe or the ColorCAL page's parameter), which these
 * tests use.
 */
import { test, expect } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

const EXPERIMENT_DIR = "examples/generated/PersianFontsCrwdngRdngCmfrtSim";
const EXPERIMENT = `/${EXPERIMENT_DIR}/index.html`;

const experimentExists = () =>
  fs.existsSync(path.join(__dirname, "..", "..", EXPERIMENT_DIR, "index.html"));

/** Boot with the probe, wait for the sim to reach the precision page and
 * auto-submit, and return the published result. */
const runToResult = async (page: any, urlParams: string) => {
  await page.goto(`${EXPERIMENT}?colorPipelineProbe=1&${urlParams}&seed=1`);
  await page.waitForFunction(
    () => typeof (window as any).__EEcolorProbe !== "undefined",
    null,
    { timeout: 60000 },
  );
  await page.waitForFunction(
    () => typeof (window as any).__EEdisplayPrecision !== "undefined",
    null,
    { timeout: 150000 },
  );
  return page.evaluate(() => (window as any).__EEdisplayPrecision);
};

test.describe("visual display-precision test", () => {
  test.beforeEach(() => {
    test.skip(
      !experimentExists(),
      `${EXPERIMENT_DIR} not compiled (run: npm run examples -- --simulate)`,
    );
  });

  test("test1Digit: dither suspends, sim reports two digits (8 bits), LSB chosen, dither resumes", async ({
    page,
  }) => {
    test.setTimeout(180000);
    const result = await runToResult(
      page,
      "_screenMeasurePrecision=test1Digit&_screenDitherBool=TRUE&_needColorFloat16Bool=TRUE",
    );

    expect(result.mode).toBe("test1Digit");
    expect(result.digitsPerLevel).toBe(1);
    expect(result.targetString).toMatch(/^[0-9]{6}$/);
    expect(result.levelValues).toHaveLength(6);

    // Float16 guard passed (RGBA16F achieved), so the run is valid, and the
    // digits sit on the gray pedestal — float16(1/3) exactly, on the code
    // grid of every even bit depth (a mid-code pedestal would inflate the
    // measured precision).
    expect(result.valid).toBe(true);
    expect(result.float16Achieved).toBe(true);
    expect(result.pedestal).toBe(0.333251953125);
    expect(result.pedestalOnCodeGrid).toBe(true);

    // Deterministic sim answer: the two brightest digits → 8-bit bound.
    expect(result.simulated).toBe(true);
    expect(result.response).toBe(result.targetString.slice(0, 2));
    expect(result.digitRight).toEqual([true, true]);
    expect(result.digitsCorrect).toBe(2);
    expect(result.levelsCorrect).toBe(2);
    expect(result.effectiveBits).toBe(8);
    expect(result.chosenDitherLsb).toBeCloseTo(1 / 255, 9);

    // The number was drawn once into float16 textures and those were shown,
    // having matched the live rendering value for value on this GPU.
    expect(result.rendering).toBe("prerendered");

    // During the test our dither was OFF (it would synthesize the very
    // steps being measured) while still REQUESTED, and float16 stayed on.
    expect(result.ditherWasActive).toBe(true);
    expect(result.pipelineDuringTest.dither).toBe(false);
    expect(result.pipelineDuringTest.requested.ditherBool).toBe(true);

    // Browser hints were acquired.
    expect(result.hints.reportedRGBBits).toBeGreaterThan(0);

    // Afterwards: page gone, dither resumed at the chosen LSB.
    await expect(page.locator("[data-ee-display-precision-page]")).toHaveCount(
      0,
    );
    const after = await page.evaluate(() =>
      (window as any).__EEcolorProbe.report(),
    );
    expect(after.dither).toBe(true);
    expect(after.ditherLsb).toBeCloseTo(1 / 255, 9);
  });

  test("test2Digits: twelve digits, two per level; sim's four digits = two levels (8 bits)", async ({
    page,
  }) => {
    test.setTimeout(180000);
    const result = await runToResult(
      page,
      "_screenMeasurePrecision=test2Digits&_screenDitherBool=TRUE&_needColorFloat16Bool=TRUE",
    );

    expect(result.mode).toBe("test2Digits");
    expect(result.digitsPerLevel).toBe(2);
    expect(result.targetString).toMatch(/^[0-9]{12}$/);
    expect(result.valid).toBe(true);
    expect(result.float16Achieved).toBe(true);
    expect(result.pedestal).toBe(0.333251953125);

    expect(result.response).toBe(result.targetString.slice(0, 4));
    expect(result.digitsCorrect).toBe(4);
    expect(result.levelsCorrect).toBe(2);
    expect(result.effectiveBits).toBe(8);
    expect(result.chosenDitherLsb).toBeCloseTo(1 / 255, 9);
  });

  test("_screenMeasurePrecisionBackground override reaches the test, float16-snapped, with its grid status", async ({
    page,
  }) => {
    test.setTimeout(180000);
    // 0.08 is the first-cut (mid-code) background; the buffer holds
    // float16(0.08) = 0.080017089844, and it is NOT on the 8-/10-bit grid.
    const result = await runToResult(
      page,
      "_screenMeasurePrecision=test1Digit&_screenDitherBool=TRUE&_needColorFloat16Bool=TRUE&_screenMeasurePrecisionBackground=0.08",
    );
    expect(result.valid).toBe(true);
    expect(result.pedestal).toBeCloseTo(0.080017089844, 9);
    expect(result.pedestalOnCodeGrid).toBe(false);
    // The sim's answer (two levels) is unaffected by the background.
    expect(result.levelsCorrect).toBe(2);
    expect(result.effectiveBits).toBe(8);
  });

  test("_screenMeasurePrecisionFlickerBool/Hz: the colors exchange at the requested rate and the run records it", async ({
    page,
  }) => {
    test.setTimeout(180000);
    const result = await runToResult(
      page,
      "_screenMeasurePrecision=test1Digit&_screenDitherBool=TRUE&_needColorFloat16Bool=TRUE&_screenMeasurePrecisionFlickerBool=TRUE&_screenMeasurePrecisionFlickerHz=8",
    );
    expect(result.valid).toBe(true);
    expect(result.flicker.enabled).toBe(true);
    expect(result.flicker.hz).toBe(8);
    // The sim submits ~600 ms after the page mounts; at 8 Hz (16 swaps/s)
    // several swaps must have happened, and the achieved rate is a
    // frame-quantized approximation of 8 complete cycles per second.
    expect(result.flicker.swaps).toBeGreaterThanOrEqual(4);
    expect(result.flicker.hzMeasured).toBeGreaterThan(2);
    expect(result.flicker.hzMeasured).toBeLessThanOrEqual(8.5);
    // Flicker does not change the scoring.
    expect(result.levelsCorrect).toBe(2);
    expect(result.effectiveBits).toBe(8);
  });

  test("the page: typed number under the target, same size, one line below; labels to the left", async ({
    page,
  }) => {
    test.setTimeout(180000);
    await page.goto(
      `${EXPERIMENT}?colorPipelineProbe=1&_screenMeasurePrecision=test2Digits&_screenDitherBool=TRUE&_needColorFloat16Bool=TRUE&seed=1`,
    );
    // Read the page as soon as it is laid out (the sim answers ~600 ms on).
    const seen = await page
      .waitForFunction(
        () => {
          const pg = document.querySelector<HTMLElement>(
            "[data-ee-display-precision-page]",
          );
          const json = pg?.dataset.eeDisplayPrecisionGeometry;
          if (!pg || !json) return null;
          const box = (selector: string) => {
            const r = pg.querySelector(selector)!.getBoundingClientRect();
            return {
              left: r.left,
              right: r.right,
              top: r.top,
              bottom: r.bottom,
            };
          };
          const geometry = JSON.parse(json);
          return {
            geometry,
            // Where the page found the PsychoJS canvas, in the viewport.
            canvas: { left: geometry.canvasLeftPx, top: geometry.canvasTopPx },
            look: box("[data-ee-display-precision-look-here]"),
            type: box("[data-ee-display-precision-type-here]"),
            typed: box("[data-ee-display-precision-typed]"),
            slots: [
              ...pg.querySelectorAll("[data-ee-display-precision-slot]"),
            ].map((slot) => slot.getBoundingClientRect().left),
            typedFontPx: parseFloat(
              getComputedStyle(
                pg.querySelector("[data-ee-display-precision-typed]")!,
              ).fontSize,
            ),
            labelFontPx: parseFloat(
              getComputedStyle(
                pg.querySelector("[data-ee-display-precision-look-here]")!,
              ).fontSize,
            ),
            remPx: parseFloat(
              getComputedStyle(document.documentElement).fontSize,
            ),
          };
        },
        null,
        { timeout: 150000 },
      )
      .then((handle) => handle.jsonValue());
    const g = seen.geometry;
    // Single line spacing, and the typed digits are the target's size.
    expect(g.typedBaselinePx - g.targetBaselinePx).toBe(g.digitHeightPx);
    expect(seen.typedFontPx).toBe(g.digitHeightPx);
    // Left aligned: typed slot i starts where target digit i starts.
    expect(seen.slots).toHaveLength(12);
    seen.slots.forEach((left: number, i: number) =>
      expect(left).toBeCloseTo(
        seen.canvas.left + g.numberLeftPx + i * g.advancePx,
        0,
      ),
    );
    // Each label ends to the left of its number, beside it.
    for (const label of [seen.look, seen.type])
      expect(label.right).toBeLessThanOrEqual(seen.typed.left);
    const targetInkMiddle =
      seen.canvas.top + g.targetBaselinePx - g.inkAscentPx / 2;
    expect((seen.look.top + seen.look.bottom) / 2).toBeCloseTo(
      targetInkMiddle,
      -1,
    );
    expect(seen.type.top).toBeGreaterThanOrEqual(seen.look.bottom);
    // Label text is 2.5rem (double the former 1.25rem), unless the window
    // is too small for that.
    expect(seen.labelFontPx).toBeLessThanOrEqual(2.5 * seen.remPx);
    expect(seen.labelFontPx).toBeCloseTo(g.labelPx, 3);
  });

  for (const show of ["now", "never"])
    test(`_screenMeasurePrecisionShow=${show}: one RETURN ends the page`, async ({
      page,
    }) => {
      test.setTimeout(180000);
      const result = await runToResult(
        page,
        `_screenMeasurePrecision=test1Digit&_screenDitherBool=TRUE&_needColorFloat16Bool=TRUE&_screenMeasurePrecisionShow=${show}`,
      );
      expect(result.show).toBe(show);
      expect(result.effectiveBits).toBe(8);
      await expect(
        page.locator("[data-ee-display-precision-page]"),
      ).toHaveCount(0);
    });

  test("_screenMeasurePrecisionShow=later: the first RETURN freezes the number and shows the precision, the second ends the page", async ({
    page,
  }) => {
    test.setTimeout(180000);
    await page.goto(
      `${EXPERIMENT}?colorPipelineProbe=1&_screenMeasurePrecision=test1Digit&_screenDitherBool=TRUE&_needColorFloat16Bool=TRUE&_screenMeasurePrecisionShow=later&seed=1`,
    );
    // The sim types the two brightest digits and presses RETURN: the page
    // stays, in review. Read it in one go; the sim moves on ~600 ms later.
    const review = await page
      .waitForFunction(
        () => {
          const pg = document.querySelector<HTMLElement>(
            "[data-ee-display-precision-page]",
          );
          if (pg?.dataset.eeDisplayPrecisionStage !== "review") return null;
          return {
            result: pg.querySelector("[data-ee-display-precision-result]")
              ?.textContent,
            typed: pg.querySelector<HTMLElement>(
              "[data-ee-display-precision-typed]",
            )?.dataset.value,
            wrong: pg.querySelectorAll("[data-ee-display-precision-wrong]")
              .length,
            buttonsDisabled: [
              ...pg.querySelectorAll<HTMLButtonElement>(
                "[data-ee-display-precision-digit], [data-ee-display-precision-delete]",
              ),
            ].every((button) => button.disabled),
            proceedDisabled: pg.querySelector<HTMLButtonElement>(
              "[data-ee-display-precision-proceed]",
            )?.disabled,
          };
        },
        null,
        { timeout: 150000 },
      )
      .then((handle) => handle.jsonValue());
    // EE_ShowMeasuredPrecision with its [[NN]] filled in: 8 bits.
    expect(review.result).toMatch(/\b8\b/);
    expect(review.result).not.toContain("[[");
    expect(review.typed).toHaveLength(2);
    expect(review.wrong).toBe(0);
    expect(review.buttonsDisabled).toBe(true);
    expect(review.proceedDisabled).toBe(false);

    await page.waitForFunction(
      () => typeof (window as any).__EEdisplayPrecision !== "undefined",
      null,
      { timeout: 30000 },
    );
    const result = await page.evaluate(
      () => (window as any).__EEdisplayPrecision,
    );
    expect(result.show).toBe("later");
    expect(result.response).toBe(result.targetString.slice(0, 2));
    expect(result.effectiveBits).toBe(8);
    await expect(page.locator("[data-ee-display-precision-page]")).toHaveCount(
      0,
    );
  });

  test("without the flicker parameter the run records flicker off", async ({
    page,
  }) => {
    test.setTimeout(180000);
    const result = await runToResult(
      page,
      "_screenMeasurePrecision=test1Digit&_screenDitherBool=TRUE&_needColorFloat16Bool=TRUE",
    );
    expect(result.flicker.enabled).toBe(false);
    expect(result.flicker.swaps).toBe(0);
    expect(result.flicker.hzMeasured).toBeNull();
  });

  test("float16 guard: test requested without float16 is skipped and marked invalid", async ({
    page,
  }) => {
    test.setTimeout(180000);
    // Request the test but NOT float16, so the RGBA16F buffer is absent.
    // (A compiled experiment can't reach this — the preprocess check blocks
    // it — but a browser that can't provide float16 would, so the runtime
    // guard must refuse rather than report a bogus precision.)
    const result = await runToResult(
      page,
      "_screenMeasurePrecision=test1Digit",
    );

    expect(result.valid).toBe(false);
    expect(result.float16Achieved).toBe(false);
    expect(result.skippedReason).toMatch(/float16/i);
    // The test never drew: the digits page must not have appeared.
    await expect(page.locator("[data-ee-display-precision-page]")).toHaveCount(
      0,
    );
  });

  test("dither alone does not trigger the test (default assume8Bit)", async ({
    page,
  }) => {
    test.setTimeout(180000);
    // The ColorCAL page (also instrumentation mode) is scheduled AFTER the
    // precision routine, so its appearance proves the routine ran and
    // declined even though dither is on.
    await page.goto(
      `${EXPERIMENT}?_screenColorCheckBool=TRUE&_screenDitherBool=TRUE&_needColorFloat16Bool=TRUE&seed=1`,
    );
    await page
      .locator("[data-ee-color-pipeline-test-page]")
      .waitFor({ state: "attached", timeout: 150000 });
    await expect(page.locator("[data-ee-display-precision-page]")).toHaveCount(
      0,
    );
    expect(
      await page.evaluate(() => typeof (window as any).__EEdisplayPrecision),
    ).toBe("undefined");
    // Dither itself is on (the URL override took) — only the test is off.
    const report = await page.evaluate(() => (window as any).__EEcolorPipeline);
    expect(report.requested.ditherBool).toBe(true);
  });
});
