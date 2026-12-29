import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import {
  constants,
  copyFileSync,
  existsSync,
  readFileSync,
  unlinkSync,
} from "node:fs";
import { resolve } from "node:path";

const study = "letter-break-devices";
const table = study + ".csv";
const dist = process.env.EE_KEYPAD_DIST;

test.beforeAll(() => {
  // Avoid adding a developer example to the validation snapshot inventory.
  const input = "tests/e2e/" + table;
  const temporary = "examples/tables/" + table;
  const created = !existsSync(temporary);
  if (created) copyFileSync(input, temporary, constants.COPYFILE_EXCL);
  else expect(readFileSync(temporary)).toEqual(readFileSync(input));
  try {
    const log = execFileSync("npx", ["tsx", "buildExamples.ts", table], {
      cwd: "examples",
      timeout: 90000,
      encoding: "utf8",
    });
    expect(log).toContain("SUCCESS");
  } finally {
    if (created) unlinkSync(temporary);
  }
});
test.setTimeout(120_000);
test.use({ hasTouch: true });

test("V4/V5: a connected keypad routes Return to one active visit and restores trial input", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Use the compiled page and its real libraries. Replace the scheduler
  // and the public pairing service so the test can control each boundary.
  await page.route(/\/(first|threshold)\.js$/, (r) =>
    r.fulfill({ contentType: "text/javascript", body: "" }),
  );
  await page.route("**/components/connectAPeer.js", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: `
    export const ConnectionManager = {}, CompatibilityPeer = {};
    export const ConnectionManagerDisplay = {}, qrLink = {}, SoundCalibrationPeer = {};
    export const getConnectionManagerDisplay = () => {};
  `,
    }),
  );
  if (dist) {
    await page.route(
      /\/virtual-keypad\/dist\/(Phone|Experiment)Peer\.js$/,
      (route) =>
        route.fulfill({
          path: resolve(
            dist,
            new URL(route.request().url()).pathname.split("/").pop()!,
          ),
          headers: { "Cross-Origin-Resource-Policy": "cross-origin" },
        }),
    );
  }
  await page.goto(
    "/examples/generated/" +
      study +
      "/index.html?preview-deploy=https://easyeyes.app",
    { waitUntil: "domcontentloaded" },
  );
  const label = await page.evaluate(async () => {
    const fixture = "/tests/e2e/pages/breakKeypad.js";
    return (await import(fixture)).openKeypadStudy();
  });
  expect(label.responseType).toBe(3);
  const phone = page.frameLocator("iframe#phone");
  const key = phone.getByRole("button", { name: label.label, exact: true });
  const dialog = page.locator("#participant-ui-root [role=dialog]");
  await expect(key).toBeVisible({ timeout: 10000 });
  const press = async () => {
    const before = await page.evaluate(
      () => (window as any).keypadStudy.received.length,
    );
    await key.tap();
    await expect
      .poll(() => page.evaluate(() => (window as any).keypadStudy.received))
      .toEqual(Array(before + 1).fill(label.label));
  };
  await page.evaluate(() => (window as any).keypadStudy.start());
  await press();
  await expect(dialog).toHaveAttribute("data-ready", "false");
  await expect(dialog).toHaveAttribute("data-ready", "true");
  // Touching the phone can focus its iframe. Test the desktop input path.
  await dialog.focus();
  await expect(dialog).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button")).toHaveCount(0);
  await page.evaluate(() => (window as any).keypadStudy.pause());
  await press();
  await expect(dialog).toBeVisible();
  const previous = await dialog.getAttribute("data-visit-id");
  await page.evaluate(() => (window as any).keypadStudy.restart());
  await expect(dialog).not.toHaveAttribute("data-visit-id", previous!);
  await expect(dialog).toHaveAttribute("data-ready", "true");
  await press();
  await expect(dialog).toHaveCount(0);
  await page.evaluate(() => (window as any).keypadStudy.summary());
  const legacy = page.locator("#device-container");
  await expect(legacy).toBeVisible();
  await press();
  await expect(legacy).toBeHidden();
  expect(
    await page.evaluate(() => (window as any).keypadStudy.outcomes),
  ).toEqual(["restarted", "completed", "completed"]);
  expect(
    await page.evaluate(() => (window as any).keypadStudy.trialKeys()),
  ).toEqual([]);
  await page.evaluate(() => (window as any).keypadStudy.restoreTrial());
  await phone.getByRole("button", { name: "a", exact: true }).tap();
  await expect
    .poll(() => page.evaluate(() => (window as any).keypadStudy.trialKeys()))
    .toEqual(["a"]);
  expect(errors).toEqual([]);
});
