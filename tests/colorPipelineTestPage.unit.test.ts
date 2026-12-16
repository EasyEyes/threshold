/**
 * _screenColorCheckBool — in-app ColorCAL test page for the color
 * pipeline. Source contracts: the page runs inside displayNeedsPage after
 * camera choice and before RC size/distance calibration (after the
 * display-precision test when that also runs); the probe installs when the
 * parameter requests it (no URL parameter needed); the page registers its
 * tests in an extensible registry and packages each run as a zip (CSV +
 * report.html).
 *
 * @jest-environment node
 */
import { readFileSync } from "fs";
import * as path from "path";

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

describe("color pipeline test page (source contracts)", () => {
  test("threshold.js runs the page inside displayNeedsPage before RC size/distance calibration", () => {
    const src = read("threshold.js");
    const order = [
      "flowScheduler.add(displayNeedsPage)",
      "flowScheduler.add(startSoundCalibration)",
      "flowScheduler.add(experimentInit)",
    ].map((s) => src.indexOf(s));
    expect(order.every((i) => i !== -1)).toBe(true);
    expect([...order]).toEqual([...order].sort((a, b) => a - b));
    expect(src).not.toMatch(
      /flowScheduler\.add\(colorPipelineTestPageRoutine\)/,
    );
    const needsPage = src.slice(
      src.indexOf("async function displayNeedsPage"),
      src.indexOf("async function experimentInit"),
    );
    const colorCalAt = needsPage.indexOf(
      "await colorPipelineTestPageRoutine()",
    );
    const rcAt = needsPage.indexOf('setCurrentFn("rcCalibration")');
    expect(colorCalAt).toBeGreaterThan(-1);
    expect(rcAt).toBeGreaterThan(colorCalAt);
    // The routine is gated on the parameter and shows the page.
    expect(src).toMatch(/colorPipelineTestRequested\(paramReader\)/);
    expect(src).toMatch(/showColorPipelineTestPage\(\{ rc \}\)/);
  });

  test("the probe installs when the test parameter requests it", () => {
    const src = read("threshold.js");
    expect(src).toMatch(
      /installColorPipelineProbe\(psychoJS,\s*\{\s*force:\s*colorPipelineTestRequested\(paramReader\),?\s*\}\s*\)/,
    );
  });

  test("screenColorPipeline resolves the parameter and unlocks URL overrides for it", () => {
    const src = read(path.join("components", "screenColorPipeline.js"));
    expect(src).toMatch(/export const colorPipelineTestRequested/);
    expect(src).toMatch(/_screenColorCheckBool/);
    expect(src).toMatch(
      /instrumentationActive\(\)\s*\|\|\s*colorPipelineTestRequested\(paramReader\)/,
    );
  });

  test("the page offers the two perceptual demos without a ColorCAL", () => {
    const src = read(path.join("components", "colorPipelineTestPage.js"));
    expect(src).toMatch(/showColorPipelineDemo/);
    for (const id of ["stairs", "green"])
      expect(src).toMatch(new RegExp(`id: "${id}"`));
    expect(src).not.toMatch(/id: "whisper"/);
    expect(src).toMatch(/dataset\.eeDemo = spec\.id/);
    // Collapsed <details> so the ColorCAL cards stay at the top.
    expect(src).toMatch(/el\("details"/);
    expect(src).toMatch(/el\(\s*"summary"/);
    expect(src).toMatch(/dataset\.eeColorDemos/);
    // Demo buttons are not the photometer Run buttons.
    expect(src).not.toMatch(/watch\.disabled = !colorCALConnected/);
  });

  test("the page registers Tests 3, 6, 9 and 10 in an extensible registry", () => {
    const src = read(path.join("components", "colorPipelineTestPage.js"));
    expect(src).toMatch(/const TESTS = \[/);
    expect(src).toMatch(/id: "bitDepth"/);
    expect(src).toMatch(/id: "chromaticity"/);
    expect(src).toMatch(/id: "transferFunction"/);
    expect(src).toMatch(/id: "transparencyLinearity"/);
    // Every test declares explained, parseable fields.
    expect(src).toMatch(/fields: \[/);
    expect(src).toMatch(/explain:/);
  });

  test("Test 9 measures the visual test's exact codes with EasyEyes' dither suspended", () => {
    const src = read(path.join("components", "colorPipelineTestPage.js"));
    // Same step series and pedestal as the digit test: one source of truth.
    expect(src).toMatch(
      /import \{\s*DISPLAY_PRECISION_LEVELS,\s*PEDESTAL_CODE,?\s*\} from "\.\/displayPrecisionScoring\.js"/,
    );
    expect(src).toMatch(/default: `0; \$\{PEDESTAL_CODE\}; 0\.08`/);
    // Dither off for the run (as in the digit test), restored in finally,
    // and the report documents the state DURING the run.
    const suspendAt = src.indexOf("suspendDither()");
    const measureAt = src.indexOf("probe.measureTextWithColorCAL", suspendAt);
    const resumeAt = src.indexOf("resumeDither()", measureAt);
    expect(suspendAt).toBeGreaterThan(-1);
    expect(measureAt).toBeGreaterThan(suspendAt);
    expect(resumeAt).toBeGreaterThan(measureAt);
    expect(src).toMatch(
      /finally\s*\{\s*if \(ditherSuspended\) resumeDither\(\);/,
    );
    expect(src).toMatch(/report: out\.pipelineReport \?\? probe\.report\(\)/);
    // The three plots: transfer function, Δ nits per base, normalized steps.
    expect(src).toMatch(/Display transfer function/);
    expect(src).toMatch(/Light added by each precision step/);
    expect(src).toMatch(/units of the 1\/255 step/);
    // The new CSV columns are in the glossary.
    for (const col of ["series", "baseCode", "stepCode", "stepLabel"])
      expect(src).toContain(`"${col} (Test 9 only)"`);
  });

  test("Test 10 measures the colors the app itself draws for fontTransparency", () => {
    const src = read(path.join("components", "colorPipelineTestPage.js"));
    // The mix under test is the shipped one, not a copy of its formula.
    expect(src).toMatch(
      /import \{\s*getDrawnFont,[^}]*\} from "\.\/fontTransparency\.ts"/,
    );
    expect(src).toMatch(
      /drawnRGB: \(t\) => drawnTextRGB\(fontColor, screenColor, t\)/,
    );
    // The levels and their comparison with the straight line come from an
    // import-free module, which has its own tests
    // (tests/transparencyLinearity.unit.test.ts).
    expect(src).toMatch(
      /import \{[^}]*analyzeTransparencyLinearity,[^}]*buildTransparencyPlan,[^}]*\} from "\.\/transparencyLinearity\.js"/,
    );
    expect(
      read(path.join("components", "transparencyLinearity.js")),
    ).not.toMatch(/^import /m);
    // Defaults: white text on black, sampling the sRGB knee and tenths.
    expect(src).toMatch(
      /default:\s*"0; 0\.0005; 0\.001; 0\.002; 0\.003; 0\.0031308; 0\.004; 0\.005; 0\.01; 0\.02; 0\.05; 0\.1; 0\.2; 0\.3; 0\.4; 0\.5; 0\.6; 0\.7; 0\.8; 0\.9; 1"/,
    );
    expect(src).toMatch(/parse: parseTransparencies/);
    // The three plots, with categories placed at their transparencies:
    // luminance, with the ideal as a dashed reference line and R² in the
    // legend; the luminance residual in cd/m² about a zero line; and the
    // departures of X, Y and Z in percent.
    expect(src).toMatch(/Text luminance vs fontTransparency/);
    expect(src).toMatch(/Residual analysis of linear-light mixing/);
    expect(src).toMatch(/Departure from the straight line/);
    expect(src).toMatch(/xValues,/);
    expect(src).toMatch(/name: "Ideal linear response",[^}]*reference: true/);
    expect(src).toMatch(/\(R² = \$\{rSquaredText\(linearLight\)\}\)/);
    expect(src).toMatch(/yLabel: "Luminance residual \(cd\/m²/);
    expect(src).toMatch(/name: "Measured − ideal luminance"/);
    expect(src).toMatch(/zeroLine\("Ideal response \(zero residual\)"\)/);
    // A reference line is dashed, and has no points.
    expect(src).toMatch(/s\.reference \? REFERENCE_DASH : ""/);
    expect(src).toMatch(/if \(s\.reference\) return;/);
    // The new CSV columns are in the glossary, and the zip is named.
    for (const col of ["mix", "transparency"])
      expect(src).toContain(`"${col} (Test 10 only)"`);
    expect(src).toMatch(/colorcal-test10-transparencyLinearity/);
  });

  test("each run downloads a zip holding the CSV and a report with a labeled plot", () => {
    const src = read(path.join("components", "colorPipelineTestPage.js"));
    expect(src).toMatch(/from "jszip"/);
    expect(src).toMatch(/zip\.file\(`\$\{out\.baseName\}\.csv`/);
    expect(src).toMatch(/zip\.file\(\s*"report\.html"/);
    // The report's plots are self-describing: title + axis labels + legend.
    expect(src).toMatch(/svgLineChart/);
    expect(src).toMatch(/svgChromaticityPlot/);
    expect(src).toMatch(/xLabel/);
    expect(src).toMatch(/yLabel/);
    expect(src).toMatch(/CSV_COLUMN_GLOSSARY/);
  });

  test("sweeps support zip packaging (no forced download) and progress callbacks", () => {
    const src = read(path.join("components", "colorPipelineProbe.js"));
    expect(src).toMatch(/download = true/);
    expect(src).toMatch(/onProgress/);
    expect(src).toMatch(/export const ensureColorCAL/);
    expect(src).toMatch(/export const csvFromRecords/);
  });
});
