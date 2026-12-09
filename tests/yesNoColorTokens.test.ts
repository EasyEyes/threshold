// EasyEyes runtime YES/NO color tokens — single source of truth.
//
// Before this, the same Bootstrap success/danger pair (#198754 / #dc3545)
// was copy-pasted across forms.css, custom.css and phraseIdentification.css,
// while OTHER participant-facing feedback used stray greens (#28a745,
// #4CAF50, CSS `green`/`red`) — three greens for one meaning. These tests pin
// the deduplication: the tokens exist once and every yes/no consumer reads
// them, with no second copy of the values anywhere.
import fs from "fs";
import path from "path";

const root = path.join(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const css = () => read("components/css/utils.css");

const TOKENS = {
  "--ee-yes": "#198754",
  "--ee-yes-hover": "#157347",
  "--ee-yes-active": "#146c43",
  "--ee-no": "#dc3545",
  "--ee-no-hover": "#bb2d3b",
  "--ee-no-active": "#b02a37",
} as const;
const tokenValue = (tok: keyof typeof TOKENS) =>
  new RegExp(`${tok}\\s*:\\s*(#[0-9a-f]{6})`, "i")
    .exec(css())![1]
    .toLowerCase();

// Every participant-facing yes/no/enabled/correct consumer:
// [file, regex that must NOT match any more (the old literal / named color), what it is]
const CONSUMERS: Array<[string, RegExp, string]> = [
  [
    "components/css/utils.css",
    /#28a745|#4CAF50|#e8f5e9/i,
    "token home + JS-class rules",
  ],
  [
    "components/css/forms.css",
    /#198754|#157347|#146c43|#dc3545|#bb2d3b|#b02a37/,
    "consent/form Yes/No buttons",
  ],
  [
    "components/css/custom.css",
    /#198754|#157347|#146c43|#dc3545|#bb2d3b|#b02a37/,
    "fullscreen-pause Resume/Quit",
  ],
  [
    "components/css/phraseIdentification.css",
    /#198754|#157347|#146c43|#dc3545|#bb2d3b|#b02a37/,
    "RSVP verdict fills + scientist circles",
  ],
  [
    "components/useSoundCalibration.js",
    /#28a745/i,
    "sound-calibration proceed (enabled) button",
  ],
  [
    "components/compatibilityCheck.js",
    /#4CAF50/i,
    "compatibility proceed button",
  ],
  [
    "components/headphoneCheck.js",
    /#4CAF50/i,
    "headphone-check 'this choice' highlight",
  ],
  [
    "components/soundUtils.js",
    /style\.color\s*=\s*"(green|red)"/,
    "sound-test RIGHT/WRONG feedback text",
  ],
  [
    "components/soundTest.js",
    /style\.color\s*=\s*"(green|red)"/,
    "sound-test status text",
  ],
];

describe("yes/no color tokens are defined once, in utils.css", () => {
  test("all six tokens are defined on :root with the Bootstrap values the app already used", () => {
    const rootBlock = /:root\s*\{([^}]*)\}/.exec(css());
    expect(rootBlock).toBeTruthy();
    for (const [tok, value] of Object.entries(TOKENS) as Array<
      [keyof typeof TOKENS, string]
    >) {
      expect(rootBlock![1]).toMatch(
        new RegExp(`${tok}\\s*:\\s*${value}\\s*;`, "i"),
      );
    }
  });

  test("the token file is loaded before every consumer (source order)", () => {
    const imports = read("threshold.js");
    const at = (f: string) => imports.indexOf(`./components/css/${f}`);
    expect(at("utils.css")).toBeGreaterThanOrEqual(0);
    for (const f of ["custom.css", "phraseIdentification.css", "forms.css"]) {
      expect(at(f)).toBeGreaterThan(at("utils.css"));
    }
  });
});

describe("every yes/no consumer reads the tokens — no stray literals", () => {
  // CSS consumers use var(--ee-yes/--ee-no). JS consumers must NOT write an
  // inline var() (jsdom cannot resolve it, so it is untestable); they carry
  // the verdict as a CLASS whose rule reads the token (utils.css).
  test.each(CONSUMERS)(
    "%s uses the tokens, not literals (%s)",
    (file, stray, _what) => {
      const src = read(file);
      expect(src).not.toMatch(stray);
      const usesToken =
        /var\(\s*--ee-(yes|no)|ee-(correct|incorrect|is-enabled|is-disabled|is-the-choice)/.test(
          src,
        );
      expect(usesToken).toBe(true);
      if (!file.endsWith(".css")) {
        expect(src).not.toMatch(/style\.[a-zA-Z]+\s*=\s*["']var\(--ee-/);
      }
    },
  );
});

describe("cascade: the state classes beat Bootstrap .btn-success (verified in a real browser)", () => {
  // The sound-calibration proceed button carries Bootstrap `btn btn-success`,
  // whose green would otherwise survive the disabled state. The `!important`
  // on the state classes is load-bearing — pin it so a cleanup cannot drop it.
  const block = (cls: string) =>
    new RegExp(`\\.${cls}\\s*\\{([^}]*)\\}`).exec(css())![1];

  test(".ee-is-enabled / .ee-is-disabled / .ee-is-the-choice are declared !important", () => {
    expect(block("ee-is-enabled")).toMatch(
      /background-color\s*:\s*var\(--ee-yes\)\s*!important/,
    );
    expect(block("ee-is-disabled")).toMatch(
      /background-color\s*:[^;]*!important/,
    );
    expect(block("ee-is-the-choice")).toMatch(
      /outline\s*:[^;]*var\(--ee-yes\)[^;]*!important/,
    );
    expect(block("ee-is-the-choice")).toMatch(
      /background-color\s*:[^;]*var\(--ee-yes\)[^;]*!important/,
    );
  });

  test(".ee-is-disabled is a NEUTRAL gray, not a verdict color (disabled ≠ wrong)", () => {
    expect(block("ee-is-disabled")).toMatch(/#6c757d/i);
    expect(block("ee-is-disabled")).not.toMatch(/--ee-(yes|no)/);
  });

  test("no expect() in this file passes a second (message) argument", () => {
    // This jest rejects expect(value, message) on a CORRECT assertion. Match a
    // top-level comma inside expect(…) only, so nested calls like
    // expect(rule(a, b)) are not flagged.
    const offenders = fs
      .readFileSync(__filename, "utf8")
      .split("\n")
      .map((line, i) => [i + 1, line] as const)
      .filter(([, line]) => /expect\(\s*[^(),]+\s*,\s*("|'|`)/.test(line));
    expect(offenders.map(([n]) => n)).toEqual([]);
  });
});
