import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// Run the real Skip button and the skip exit from trialInstructionRoutineEnd.
// Stub the study state and clocks so this test needs no calibration or canvas.
test.beforeEach(async ({ page }) => {
  const source = readFileSync("threshold.js", "utf8");
  const start = source.indexOf('setCurrentFn("trialInstructionRoutineEnd")');
  const end = source.indexOf("// Undraw backGrid and dot", start);
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  const modules = {
    "/components/global.js": `
      export const status = { trial: 1, block: 1 };
      export const skipTrialOrBlock = {};
      export const thisExperimentInfo = {};
      export const rc = { language: { value: "en" } };
    `,
    "/components/utils.js": "export const loggerText = () => {};",
    "/parameters/paramReader.ts":
      "export const paramReader = { read: () => window.enabled };",
    "/components/readPhrases.js":
      'export const readi18nPhrases = () => "Skip Trial";',
  };
  for (const [path, body] of Object.entries(modules)) {
    await page.route(
      (url) => url.pathname === path,
      (route) => route.fulfill({ contentType: "text/javascript", body }),
    );
  }
  await page.route("**/skip-test", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html>
        <link rel="stylesheet" href="/components/css/instructions.css">
        <button id="threshold-proceed-button">Proceed</button>
        <button id="next" style="position:fixed;inset:0">Next</button>
        <script type="module">
          import { addSkipTrialButton, removeSkipTrialButton } from "/components/skipTrialOrBlock.js";
          import { skipTrialOrBlock, status } from "/components/global.js";
          import { disposeStudyInteractions } from "/components/interaction/termination.ts";
          const keypad = {}, markingShowCursorBool = { current: false };
          const Scheduler = { Event: { NEXT: "next" } };
          const psychoJS = { experiment: { addData() {} } };
          const routineClock = { getTime: () => 1, reset() {} }, routineTimer = routineClock;
          const setCurrentFn = () => {}, loggerText = () => {};
          const toShowCursor = () => skipTrialOrBlock.skipTrial;
          const removeProceedButton = () => document.querySelector("#threshold-proceed-button")?.remove();
          const endInstructions = () => { ${source.slice(start, end)} };
          window.enabled = true;
          window.clicks = 0;
          document.querySelector("#next").onclick = () => window.clicks++;
          addSkipTrialButton();
          window.oldButton = document.querySelector("#skipTrialButton");
          window.terminate = disposeStudyInteractions;
          window.retryTrial = addSkipTrialButton;
          window.nextTrial = () => {
            const result = endInstructions();
            const removedOnExit = !window.oldButton.isConnected;
            window.enabled = false;
            status.trial++;
            skipTrialOrBlock.skipTrial = false;
            addSkipTrialButton();
            return { result, removedOnExit };
          };
          window.skipState = skipTrialOrBlock;
        </script>`,
    }),
  );
  await page.goto("/skip-test");
});

test("E3: a disabled trial receives the first click at the former Skip position", async ({
  page,
}) => {
  const skip = page.getByRole("button", { name: "Skip Trial" });
  await skip.click();
  const box = (await skip.boundingBox())!;
  expect(await page.evaluate(() => (window as any).nextTrial())).toEqual({
    result: "next",
    removedOnExit: true,
  });
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  expect(await page.evaluate(() => (window as any).clicks)).toBe(1);
  await expect(
    page.locator("#skipTrialButton, #threshold-proceed-button"),
  ).toHaveCount(0);
  await page.evaluate(() => (window as any).oldButton.click());
  expect(await page.evaluate(() => (window as any).skipState.skipTrial)).toBe(
    false,
  );
});

test("E5: retrying the same trial replaces the old control", async ({
  page,
}) => {
  await page.evaluate(() => {
    (window as any).retryTrial();
    (window as any).oldButton.click();
  });
  const skip = page.locator("#skipTrialButton");
  await expect(skip).toHaveCount(1);
  expect(
    await page.evaluate(() => (window as any).skipState.skipTrial),
  ).toBeFalsy();
  await skip.click();
  expect(await page.evaluate(() => (window as any).skipState)).toMatchObject({
    skipTrial: true,
    trialId: 1,
    blockId: 1,
  });
});

test("E8: termination releases the Skip button without skipping", async ({
  page,
}) => {
  await expect(page.locator("#skipTrialButton")).toBeVisible();
  await page.evaluate(() => {
    (window as any).terminate();
    (window as any).oldButton.click();
  });
  expect(await page.locator("#skipTrialButton").count()).toBe(0);
  expect(
    await page.evaluate(() => (window as any).skipState.skipTrial),
  ).toBeFalsy();
});
