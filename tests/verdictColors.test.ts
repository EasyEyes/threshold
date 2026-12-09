// RSVP right/wrong feedback fills — read the runtime YES/NO tokens directly.
//
// One opaque pair on every screen (the consent form's Yes/No buttons), and
// the verdict cell's text left EXACTLY as the experimenter parameterized it.
// Replaced a 26%-alpha tint over screenColorRGBA that turned red to brown and
// green to olive on dim screens (ColorRsvp).
//
// Pinned here so the trade-off is visible rather than assumed:
//   * white AND black response text: WCAG AA — this pair sits near
//     mid-luminance, the only one found that clears 4.5:1 both ways.
//   * off-white (#f0f0f0): large-text AA only (the verdict title is bold,
//     several em, so that holds).
//   * mid-grey text: poor. The right guard is a compile-time check on the
//     experimenter's colors (notes/TODO-compiler-check-response-text-contrast).
import fs from "fs";
import path from "path";

type RGB = [number, number, number];

const component = (rel: string) =>
  fs.readFileSync(path.join(__dirname, "..", "components", rel), "utf8");
const rule = (sheet: string, sel: string) => {
  const m = new RegExp(`${sel.replace(/[.]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(
    sheet,
  );
  if (!m) throw new Error(`no rule for ${sel}`);
  return m[1];
};

// --- the fills, read from the single definition (utils.css tokens) ---
const utils = component("css/utils.css");
const token = (tok: string) => {
  const m = new RegExp(`${tok}\\s*:\\s*(#[0-9a-f]{6})`, "i").exec(utils);
  if (!m) throw new Error(`no token ${tok}`);
  return m[1];
};
const parseHex = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const GREEN = parseHex(token("--ee-yes"));
const RED = parseHex(token("--ee-no"));

// --- WCAG 2.x reference math (test-only) ---
const channel = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: RGB) =>
  0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a: RGB, b: RGB) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const saturation = ([r, g, b]: RGB) => {
  const mx = Math.max(r, g, b);
  return mx === 0 ? 0 : (mx - Math.min(r, g, b)) / mx;
};

const SCREENS: RGB[] = [
  [0, 0, 0],
  [41, 41, 41],
  [74, 74, 74], // ColorRsvp, screen 0.29
  [128, 128, 128],
  [235, 235, 235], // glossary default, 0.92
  [255, 255, 255],
  [16, 32, 64],
  [245, 239, 213],
];

describe("verdict fills — read the yes/no tokens directly, no indirection", () => {
  const sheet = component("css/phraseIdentification.css");

  test.each([
    [".phrase-identification-item-correct", "--ee-yes"],
    [".phrase-identification-item-incorrect", "--ee-no"],
    [".scientist-feedback-circle-correct", "--ee-yes"],
    [".scientist-feedback-circle-incorrect", "--ee-no"],
  ])("%s fill is var(%s)", (sel, tok) => {
    expect(rule(sheet, sel)).toMatch(
      new RegExp(`background-color\\s*:\\s*var\\(${tok}\\)`),
    );
  });

  test("the verdict cells do NOT override the text color (stays instructionFontColorRGBA)", () => {
    for (const sel of [
      ".phrase-identification-item-correct",
      ".phrase-identification-item-incorrect",
    ]) {
      expect(rule(sheet, sel)).not.toMatch(/(^|[^-])color\s*:/);
    }
  });

  test("no --verdict-* indirection remains: no module, no :root writer, no var() reader", () => {
    expect(
      fs.existsSync(
        path.join(__dirname, "..", "components", "verdictColors.ts"),
      ),
    ).toBe(false);
    expect(sheet).not.toMatch(/--verdict-/);
    expect(utils).not.toMatch(/--verdict-/);
    expect(component("response.js")).not.toMatch(/--verdict-|verdictColors/);
  });
});

describe("verdict fills — contrast with the experimenter's text", () => {
  test("WHITE response text (ColorRsvp, dark-screen designs): WCAG AA (>= 4.5:1)", () => {
    const white: RGB = [255, 255, 255];
    expect(contrast(white, GREEN)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(white, RED)).toBeGreaterThanOrEqual(4.5);
  });

  test("BLACK response text (glossary default): ALSO WCAG AA (>= 4.5:1)", () => {
    const black: RGB = [0, 0, 0];
    for (const fill of [GREEN, RED])
      expect(contrast(black, fill)).toBeGreaterThanOrEqual(4.5);
  });

  test("off-white (#f0f0f0): large-text AA (>= 3:1) but not 4.5:1 — pinned honestly", () => {
    const off: RGB = [240, 240, 240];
    for (const fill of [GREEN, RED]) {
      expect(contrast(off, fill)).toBeGreaterThanOrEqual(3);
      expect(contrast(off, fill)).toBeLessThan(4.5);
    }
  });

  test("the fill separates from every screen it sits on (>= 1.1:1)", () => {
    for (const screen of SCREENS) {
      for (const fill of [GREEN, RED])
        expect(contrast(fill, screen)).toBeGreaterThanOrEqual(1.1);
    }
  });

  test("the fills are unmistakably green and red (dominant channel, saturated)", () => {
    expect(GREEN[1]).toBeGreaterThan(GREEN[0] + 80);
    expect(GREEN[1]).toBeGreaterThan(GREEN[2] + 40);
    expect(RED[0]).toBeGreaterThan(RED[1] + 120);
    expect(RED[0]).toBeGreaterThan(RED[2] + 120);
    expect(saturation(GREEN)).toBeGreaterThanOrEqual(0.8);
    expect(saturation(RED)).toBeGreaterThanOrEqual(0.75);
  });

  test("WCAG math matches the reference (black/white = 21; pure green L = 0.7152)", () => {
    expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 1);
    expect(luminance([0, 255, 0])).toBeCloseTo(0.7152, 3);
  });
});

describe("no expect() in this file passes a second (message) argument", () => {
  test("guard", () => {
    // This jest rejects expect(value, message) on a CORRECT assertion. Match a
    // top-level comma inside expect(…) only, so nested calls are not flagged.
    const offenders = fs
      .readFileSync(__filename, "utf8")
      .split("\n")
      .map((line, i) => [i + 1, line] as const)
      .filter(([, line]) => /expect\(\s*[^(),]+\s*,\s*("|'|`)/.test(line));
    expect(offenders.map(([n]) => n)).toEqual([]);
  });
});
