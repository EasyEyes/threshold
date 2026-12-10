/**
 * @jest-environment node
 *
 * No-undefined-identifiers guard for the browser runtime.
 *
 * A missing import is a ReferenceError that only fires on the code path that
 * uses it — invisible to TypeScript (these are .js files) and to every test
 * that does not exercise that path. Found in the field: headphoneCheck.js
 * called `publishPhaseEntered` without importing it, so the
 * Huggins headphone check threw on its first trial and the compatibility
 * flow silently continued with no headphone screening.
 *
 * The repo's .eslintrc.cjs cannot load (two @typescript-eslint installs
 * resolve to the same plugin name), so `no-undef` never ran. This test runs
 * the rule directly, with an explicit allowlist:
 *   - script-tag / library globals (readonly by nature), and
 *   - UNTRIAGED identifiers that predate this guard. They are listed so the
 *     debt is visible; each should be confirmed a global or fixed, then
 *     moved off the list. Anything NOT listed fails the test.
 */
import { ESLint } from "eslint";
import { describe, expect, test } from "@jest/globals";

const RUNTIME_FILES = ["components/**/*.js", "threshold.js", "first.js"];
// Vendored/third-party and generated code is not ours to check.
const IGNORED = ["components/addons/**", "components/**/addons/**"];

/** Globals provided by <script> tags or libraries loaded before the bundle. */
const SCRIPT_GLOBALS = [
  "$", // jQuery
  "Swal",
  "marked",
  "dymo", // DYMO Label framework
  "fod", // 51degrees
  "RemoteCalibrator",
  "EasyEyesPeer",
  "ConnectAPeer",
  "experimentLanguage", // written into the built page by the compiler
  "experimentLanguageDirection",
  "process", // vite statically replaces process.env.* at build time
];

/** Known debt: uses with no import or definition in this repo. NOT confirmed
 *  to be globals — each is a latent ReferenceError on its code path. */
const UNTRIAGED = [
  "againButton", // components/useCalibration.js (defined in another scope)
  "speakerCalibrator", // useCalibration, useSoundCalibration, connectAPeer
  "parameters", // useSoundCalibration, soundTestPlots
  "subtitle", // compatibilityCheck
  "speechRecognizer", // response.js (definition is commented out in global.js)
  "virtualKeypad", // keypad.js
];

const eslint = new ESLint({
  useEslintrc: false,
  baseConfig: {
    env: { browser: true, es2022: true },
    parserOptions: { ecmaVersion: 2022, sourceType: "module" },
    rules: { "no-undef": "error" },
    ignorePatterns: IGNORED,
    globals: Object.fromEntries(
      [...SCRIPT_GLOBALS, ...UNTRIAGED].map((name) => [name, "readonly"]),
    ),
  },
});

describe("runtime JS has no undefined identifiers", () => {
  test("every referenced identifier is imported, declared, or an allowed global", async () => {
    const results = await eslint.lintFiles(RUNTIME_FILES);
    const offenders = results.flatMap((r) =>
      r.messages
        .filter((m) => m.ruleId === "no-undef")
        .map(
          (m) =>
            `${r.filePath.split("/threshold/").pop()}:${m.line} '${m.message}'`,
        ),
    );
    expect(offenders).toEqual([]);
  }, 120_000);
});
