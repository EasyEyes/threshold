/**
 * Which color parameter colors what (source contracts).
 *
 *   fontColorRGBA     every letter: the target and flankers of crowding
 *                     (targetKind=letter) and the targets and border
 *                     characters of targetKind=repeatedLetters.
 *   markingColorRGBA  the fixation crosshair, and no letter.
 *
 * repeatedLetters used to draw its letters in markingColorRGBA. These
 * tests read the source; tests/e2e/letterFontColor.e2e.test.ts checks the
 * colors actually drawn, in a browser.
 *
 * @jest-environment node
 */
import * as fs from "fs";
import * as path from "path";

const ROOT = path.join(__dirname, "..");
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");

/** Every .js and .ts source file of the app (not tests, not psychojs). */
const sourceFiles = (): string[] => {
  const out = ["threshold.js"];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), {
      withFileTypes: true,
    })) {
      const file = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(file);
      else if (/\.(js|ts)$/.test(entry.name)) out.push(file);
    }
  };
  walk("components");
  return out;
};

describe("markingColorRGBA colors only the fixation crosshair", () => {
  // Each place the parameter is read, with the source just after it.
  const uses = sourceFiles().flatMap((file) => {
    const source = read(file);
    return [...source.matchAll(/["']markingColorRGBA["']/g)].map((m) => ({
      file,
      before: source.slice(Math.max(0, m.index! - 200), m.index!),
    }));
  });

  it("is read by the crosshair (components/fixation.ts)", () => {
    expect(uses.some((u) => u.file === "components/fixation.ts")).toBe(true);
  });

  it("is read nowhere else, except to color the crosshair in threshold.js", () => {
    const elsewhere = uses.filter((u) => u.file !== "components/fixation.ts");
    for (const u of elsewhere) {
      expect(u.file).toBe("threshold.js");
      // The crosshair shown on an instruction page.
      expect(u.before).toMatch(/fixation\.setColor\(\s*[^;]*$/);
    }
  });

  it("components/color.js colors instruction text only", () => {
    const source = read("components/color.js");
    expect(source).not.toMatch(/["']markingColorRGBA["']/);
    expect(source).toMatch(/["']instructionFontColorRGBA["']/);
  });

  it("no stim is given the marking color through updateColor", () => {
    for (const file of sourceFiles())
      expect(read(file)).not.toMatch(/updateColor\([^)]*["']marking["']/);
  });
});

describe("letters are drawn in fontColorRGBA", () => {
  it("font.colorRGBA is the condition's fontColorRGBA, by name too", () => {
    expect(read("components/fonts.js")).toMatch(
      /font\.colorRGBA = fontColorOf\(paramReader, BC\)\.colorRGBA/,
    );
  });

  it("repeatedLetters: targets and border characters", () => {
    const source = read("components/repeatedLetters.js");
    expect(source).toMatch(/colorRGBASnippetToRGBA\(font\.colorRGBA\)/);
    expect(source).toMatch(/color: new Color\(colorRGBA\)/);
    // One color for every stim, whatever its type (border or target).
    expect(source.match(/\bcolor:/g)).toHaveLength(1);
  });

  it("crowding: the target and every flanker", () => {
    // Target and flankers are all made by getTargetStim.
    const source = read("components/letter.js");
    expect(source).toMatch(/color: colorRGBASnippetToRGBA\(font\.colorRGBA\)/);
  });
});
