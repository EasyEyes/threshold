/**
 * Early compatibility gate: decisive failures go straight to the explanatory
 * report before title/camera interaction; recoverable screen-size failures
 * still follow the existing refresh/fullscreen flow.
 */
import { readFileSync } from "fs";
import * as path from "path";
import { shouldRejectEarlyCompatibility } from "../components/compatibilityCheck";

describe("early rejection decision", () => {
  test("wrong browser is decisive", () => {
    expect(
      shouldRejectEarlyCompatibility({
        proceed: false,
        promptRefresh: false,
        unmetNeeds: ["_needBrowser"],
      }),
    ).toBe(true);
  });

  test("screen-size-only failure remains recoverable", () => {
    expect(
      shouldRejectEarlyCompatibility({
        proceed: false,
        promptRefresh: true,
        unmetNeeds: ["_needScreenWidthDeg"],
      }),
    ).toBe(false);
  });

  test("compatible device continues", () => {
    expect(
      shouldRejectEarlyCompatibility({
        proceed: true,
        promptRefresh: false,
        unmetNeeds: [],
      }),
    ).toBe(false);
  });
});

describe("routine stamping is owned by the flow", () => {
  const threshold = readFileSync(
    path.join(__dirname, "..", "threshold.js"),
    "utf8",
  );
  const flow = readFileSync(
    path.join(__dirname, "..", "components", "compatibilityFlow.js"),
    "utf8",
  );
  const flowBody = flow.slice(
    flow.indexOf("export const runDeviceCompatibilityFlow"),
  );

  test("threshold.js does not stamp the compatibility phase before the flow", () => {
    // The flow reports compatibilityFlow → titlePage → compatibilityFlow, so
    // an extra stamp upstream published the phase twice and announced it
    // before the title page.
    expect(threshold).not.toMatch(
      /setCurrentFn\(\s*["']compatibilityFlow["']\s*\)/,
    );
    expect(threshold).not.toMatch(
      /publishPhaseEntered\(\s*SIM_PHASE\.COMPATIBILITY\s*\)/,
    );
  });

  test("the flow stamps itself before the gate and again after the title page", () => {
    const stamps = [...flowBody.matchAll(/setCurrentFn\(\s*["']([\w]+)["']/g)];
    expect(stamps.map((s) => s[1])).toEqual([
      "compatibilityFlow",
      "titlePage",
      "compatibilityFlow",
    ]);
    expect(flowBody.indexOf('setCurrentFn("compatibilityFlow")')).toBeLessThan(
      flowBody.indexOf("await checkSystemCompatibility("),
    );
  });
});

describe("early-gate runtime ordering", () => {
  const threshold = readFileSync(
    path.join(__dirname, "..", "threshold.js"),
    "utf8",
  );
  const flow = readFileSync(
    path.join(__dirname, "..", "components", "compatibilityFlow.js"),
    "utf8",
  );
  const flowBody = flow.slice(
    flow.indexOf("export const runDeviceCompatibilityFlow"),
  );

  test("device metadata is captured before the flow starts", () => {
    const updateInfo = threshold.indexOf("await updateInfo(");
    const runFlow = threshold.indexOf("await runDeviceCompatibilityFlow(");
    expect(updateInfo).toBeGreaterThan(-1);
    expect(runFlow).toBeGreaterThan(updateInfo);
  });

  test("initial evaluation precedes title, preview, and camera", () => {
    const initialCheck = flowBody.indexOf("await checkSystemCompatibility(");
    const title = flowBody.indexOf("await showTitlePage(");
    const preview = flowBody.indexOf("await showCompatibilityPreviewPage(");
    const camera = flowBody.indexOf("await runCameraSelectionStep(");

    expect(initialCheck).toBeGreaterThan(-1);
    expect(title).toBeGreaterThan(initialCheck);
    expect(preview).toBeGreaterThan(title);
    expect(camera).toBeGreaterThan(preview);
  });

  test("decisive failure goes directly to the explanatory report", () => {
    expect(flowBody).toMatch(
      /shouldRejectEarlyCompatibility\([\s\S]{0,200}runFinalCompatibilityReportStep/,
    );
  });

  test("final re-evaluation reuses the browser name resolved initially", () => {
    const reportStep = flow.slice(
      flow.indexOf("const runFinalCompatibilityReportStep"),
      flow.indexOf("export const runDeviceCompatibilityFlow"),
    );
    expect(reportStep).not.toContain(
      'paramReader.read("_needBrowserActualName")',
    );
    expect(reportStep).toContain('"allowSpoofing"');
  });

  test("a recovered early report is unmounted before the title page", () => {
    expect(flowBody).toMatch(
      /if \(!earlyReport\.proceedBool\) return earlyReport;\s*previewEvaluation = earlyReport\.evaluation;\s*hideCompatibilityMessage\(\);/,
    );
  });

  test("title page breadcrumb is observed like every other startup routine", () => {
    // threshold.js stamps routines through setCurrentFn, which also feeds
    // observeRoutine (interaction phase), logNotice, the sim's EE state and
    // chaos injection. The flow moved the title page but only assigns
    // status.currentFunction directly, so those side channels are skipped.
    expect(flow).toMatch(
      /setCurrentFn\(\s*["']titlePage["']\s*\)|observeRoutine\(\s*["']titlePage["']\s*\)/,
    );
    // The flow's fallback is a bare assignment, so the real stamp must be
    // wired in by the caller.
    expect(threshold).toMatch(
      /runDeviceCompatibilityFlow\(\{[\s\S]{0,600}?setCurrentFn,[\s\S]{0,40}?\}\)/,
    );
  });
});
