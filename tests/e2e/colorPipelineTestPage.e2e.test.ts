/**
 * e2e smoke test for the in-app ColorCAL test page
 * (_screenColorCheckBool → components/colorPipelineTestPage.js).
 *
 * Uses the compiled simulated example (like color-pipeline.e2e.test.ts): the
 * sim participant self-drives through the compatibility page (including
 * camera choice); the test page then appears before RC size/distance
 * calibration. No ColorCAL hardware is needed — the page renders and
 * Continue dismisses it; running an actual sweep requires the device and
 * stays manual. One test stands a simulated photometer in for the ColorCAL
 * to cover the path from a Run button to the downloaded zip.
 */
import { test, expect } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import JSZip from "jszip";

const EXPERIMENT_DIR = "examples/generated/PersianFontsCrwdngRdngCmfrtSim";
const EXPERIMENT = `/${EXPERIMENT_DIR}/index.html`;

const experimentExists = () =>
  fs.existsSync(path.join(__dirname, "..", "..", EXPERIMENT_DIR, "index.html"));

test.describe("color pipeline test page", () => {
  test.beforeEach(() => {
    test.skip(
      !experimentExists(),
      `${EXPERIMENT_DIR} not compiled (run: npm run examples -- --simulate)`,
    );
  });

  test("page appears before the first block; Continue dismisses it", async ({
    page,
  }) => {
    test.setTimeout(180000);
    await page.goto(`${EXPERIMENT}?_screenColorCheckBool=TRUE&seed=1`);

    // The probe must be installed WITHOUT ?colorPipelineProbe (force path).
    await page.waitForFunction(
      () => typeof (window as any).__EEcolorProbe !== "undefined",
      null,
      { timeout: 60000 },
    );

    // The sim participant walks the compatibility + calibration flow; the
    // test page then appears.
    const testPage = page.locator("[data-ee-color-pipeline-test-page]");
    await testPage.waitFor({ state: "attached", timeout: 150000 });

    // Connect button, center target square, and one Run button per test.
    await expect(
      page.getByText("Connect ColorCAL", { exact: false }),
    ).toBeVisible();
    await expect(
      page.getByText("Rest the ColorCAL photocell here"),
    ).toBeVisible();
    const runButtons = page.locator("[data-ee-run-test]");
    await expect(runButtons).toHaveCount(4);
    // Demos are stimuli, not photometer runs, so they stay clickable
    // before the ColorCAL connects. The section is collapsed until opened.
    const demoSection = page.locator("[data-ee-color-demos]");
    await expect(demoSection).toBeVisible();
    await expect(demoSection).not.toHaveAttribute("open");
    const demoButtons = page.locator("[data-ee-demo]");
    await expect(demoButtons).toHaveCount(2);
    await demoSection.locator("summary").click();
    await expect(demoSection).toHaveJSProperty("open", true);
    for (const b of await demoButtons.all()) await expect(b).toBeEnabled();
    // Run buttons are disabled until the device connects.
    for (const b of await runButtons.all()) await expect(b).toBeDisabled();

    // Parameter fields render with defaults.
    await expect(
      page.locator('[data-ee-field="bitDepth.stepDenominator"]'),
    ).toHaveValue("1023");
    await expect(
      page.locator('[data-ee-field="chromaticity.colors"]'),
    ).toHaveValue("1,0,0; 0,1,0; 0,0,1; 1,1,1");
    // Test 9: black, the digit test's float16(1/3) pedestal, the mid-code 0.08.
    await expect(
      page.locator('[data-ee-field="transferFunction.bases"]'),
    ).toHaveValue("0; 0.333251953125; 0.08");
    await expect(
      page.locator('[data-ee-field="transferFunction.ditherDuringTest"]'),
    ).toHaveValue("off");
    // Test 10: white text on a black screen at tenths of fontTransparency.
    await expect(
      page.locator('[data-ee-field="transparencyLinearity.fontColor"]'),
    ).toHaveValue("1, 1, 1");
    await expect(
      page.locator('[data-ee-field="transparencyLinearity.screenColor"]'),
    ).toHaveValue("0, 0, 0");
    await expect(
      page.locator('[data-ee-field="transparencyLinearity.transparencies"]'),
    ).toHaveValue("0; 0.1; 0.2; 0.3; 0.4; 0.5; 0.6; 0.7; 0.8; 0.9; 1");
    await expect(
      page.locator('[data-ee-field="transparencyLinearity.control"]'),
    ).toHaveValue("off");

    // Stairs opens on the canvas and Esc returns to this page.
    await page.locator('[data-ee-demo="stairs"]').click();
    const demo = page.locator('[data-ee-color-demo="stairs"]');
    await demo.waitFor({ state: "visible", timeout: 20000 });
    await expect(demo).toContainText("0.300");
    await page.keyboard.press("Escape");
    await expect(demo).toHaveCount(0);
    await expect(testPage).toBeVisible();

    // Continue dismisses the page and the experiment proceeds.
    await page.locator("[data-ee-color-test-continue]").click();
    await expect(testPage).toHaveCount(0);
  });

  test("Test 10 runs from its Run button to the zip, with a simulated photometer", async ({
    page,
  }) => {
    test.setTimeout(180000);
    await page.goto(`${EXPERIMENT}?_screenColorCheckBool=TRUE&seed=1`);
    const testPage = page.locator("[data-ee-color-pipeline-test-page]");
    await testPage.waitFor({ state: "attached", timeout: 150000 });

    // Stand in for the ColorCAL: a display that follows the sRGB curve
    // exactly. The light of text mixed by the app must then fall on the
    // straight line, and the light of text mixed on RGB values must not.
    await page.evaluate(() => {
      const light = (value: number) =>
        value <= 0.04045
          ? value / 12.92
          : Math.pow((value + 0.055) / 1.055, 2.4);
      (window as any).__EEcolorProbe.measureTextWithColorCAL = async ({
        pairs,
        samplesPerLevel,
      }: any) =>
        pairs.flatMap((pair: any, i: number) => {
          const Y = 0.25 + 400 * light(pair.fg[0]);
          return Array.from({ length: samplesPerLevel }, (_, s) => ({
            step: i + 1,
            sample: s + 1,
            nits: Y,
            X: 0.95 * Y,
            Y,
            Z: 1.09 * Y,
          }));
        });
      // Run buttons wait for the device to connect.
      (
        document.querySelector(
          '[data-ee-run-test="transparencyLinearity"]',
        ) as HTMLButtonElement
      ).disabled = false;
    });

    // The tenths, plus one transparency near zero, and the control.
    await page
      .locator('[data-ee-field="transparencyLinearity.transparencies"]')
      .fill("0; 0.01; 0.1; 0.2; 0.3; 0.4; 0.5; 0.6; 0.7; 0.8; 0.9; 1");
    await page
      .locator('[data-ee-field="transparencyLinearity.control"]')
      .fill("on");
    const download = page.waitForEvent("download");
    await page.locator('[data-ee-run-test="transparencyLinearity"]').click();
    const saved = await download;
    expect(saved.suggestedFilename()).toMatch(
      /^colorcal-test10-transparencyLinearity-.*\.zip$/,
    );

    const zip = await JSZip.loadAsync(fs.readFileSync(await saved.path()));
    const csvName = Object.keys(zip.files).find((n) => n.endsWith(".csv"));
    const rows = (await zip.file(csvName!)!.async("string")).trim().split("\n");
    // 12 transparencies mixed on light, then the 10 between the two ends
    // mixed on RGB values; 3 readings each.
    expect(rows).toHaveLength(1 + (12 + 10) * 3);
    expect(rows[0].split(",").slice(-2)).toEqual(["mix", "transparency"]);
    expect(rows[1].endsWith(",linearLight,0")).toBe(true);
    expect(rows[rows.length - 1].endsWith(",rgbValues,0.9")).toBe(true);

    const report = await zip.file("report.html")!.async("string");
    // Three plots: luminance, its residual, and the departures of X, Y, Z.
    expect(report.match(/<svg /g)).toHaveLength(3);
    expect(report).toContain("Text luminance vs fontTransparency");
    expect(report).toContain("Residual analysis of linear-light mixing");
    expect(report).toContain("Luminance residual (cd/m²");
    expect(report).toContain("Departure from the straight line");
    // On this display the app's mix is a perfect straight line...
    expect(report).toContain("Linear-light mixing (R² = 1.000000)");
    expect(report).toMatch(
      /Linear-light mixing\.<\/strong> The largest departure from the straight line is [+-]?0\.00% of the brighter end/,
    );
    // ...and the control is not: RGB 0.5 emits 21% of white's light where
    // the line asks for 50%.
    expect(report).toMatch(
      /Control: RGB-value mixing\.<\/strong> The largest departure is -28\.\d\d% of the brighter end's luminance \(-114\.\d\d nits, at transparency 0\.5\)/,
    );
    expect(report).toMatch(
      /Control: RGB-value mixing\.<\/strong>[^<]*R² = 0\.8969\d\d\./,
    );
    // The ideal and the zero line are dashed reference lines.
    expect(report.match(/stroke-dasharray="6 4"/g)!.length).toBeGreaterThan(5);
    // The display's exponent is fitted above the darkest levels only: the
    // gray drawn for 0.01 (RGB 0.1) is left out, and so the simulated sRGB
    // display fits the same exponent as sRGB. With that gray in the fit
    // both would read 2.01.
    expect(report).toContain(
      "For the drawn grays of 0.2 or more, luminance = black + b·RGB<sup>γ</sup> fits with γ = 2.19; an exact sRGB display gives γ = 2.19 on the same values.",
    );
    expect(report).toContain(
      "Nearer black the sRGB curve is a straight segment",
    );

    // The page is back, and reports the saved file.
    await expect(testPage).toBeVisible();
    await expect(testPage).toContainText("Done. Saved colorcal-test10");
  });

  test("without the parameter the page never appears", async ({ page }) => {
    await page.goto(`${EXPERIMENT}?colorPipelineProbe=1&seed=1`);
    await page.waitForFunction(
      () => typeof (window as any).__EEcolorProbe !== "undefined",
      null,
      { timeout: 60000 },
    );
    // Give the flow a moment; the page element must not exist.
    await page.waitForTimeout(3000);
    await expect(
      page.locator("[data-ee-color-pipeline-test-page]"),
    ).toHaveCount(0);
  });
});
