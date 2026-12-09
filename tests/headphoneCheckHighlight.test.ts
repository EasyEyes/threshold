// Adversarial regression guard for the headphone-check "this choice" flash.
//
// The flash highlight moved from inline style (#4CAF50 outline) to a class
// (.ee-is-the-choice) so the color reads the runtime yes/no token. The
// first conversion only rewrote the two lines INSIDE the forEach and MISSED
// the two cleanup sites that still reset via inline style — so the last
// flashed button stayed highlighted forever (the class was never removed).
//
// runOneTrial is audio-coupled and not unit-drivable, so pin the invariant
// as a source contract: every highlight write AND every highlight clear
// goes through the class, never a half-converted inline style.
import fs from "fs";
import path from "path";

const src = () =>
  fs.readFileSync(
    path.join(__dirname, "..", "components", "headphoneCheck.js"),
    "utf8",
  );

// Extract a `const NAME = () => { ... };` block by brace matching, so nested
// closures (setTimeout / forEach) don't truncate it.
const arrowBlock = (s: string, name: string) => {
  const sig = `const ${name} = () => {`;
  const start = s.indexOf(sig);
  if (start < 0) return null;
  let depth = 0;
  let i = s.indexOf("{", start);
  for (; i < s.length; i++) {
    if (s[i] === "{") depth++;
    else if (s[i] === "}") {
      depth--;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return null;
};

describe("headphoneCheck choice-flash highlight is fully class-based", () => {
  test("the test can locate both blocks (guard against a vacuous pass)", () => {
    expect(arrowBlock(src(), "clearFlash")).toBeTruthy();
    expect(arrowBlock(src(), "scheduleFlash")).toBeTruthy();
  });

  test("clearFlash() removes .ee-is-the-choice (not just inline style)", () => {
    const clearFlash = arrowBlock(src(), "clearFlash")!;
    expect(clearFlash).toMatch(
      /classList\.remove\(\s*["']ee-is-the-choice["']\s*\)/,
    );
  });

  test("the per-flash END timeout removes .ee-is-the-choice from the last button too", () => {
    const scheduleFlash = arrowBlock(src(), "scheduleFlash")!;
    const endTimeout =
      /setTimeout\(\(\) => \{[\s\S]*?\},\s*onAt \+ intervalDurMs\)/.exec(
        scheduleFlash,
      );
    expect(endTimeout).toBeTruthy();
    expect(endTimeout![0]).toMatch(
      /classList\.remove\(\s*["']ee-is-the-choice["']\s*\)/,
    );
    expect(endTimeout![0]).not.toMatch(/style\.outline\s*=/);
  });

  test("no inline outline/background writes remain in the flash code at all", () => {
    for (const name of ["clearFlash", "scheduleFlash"]) {
      const block = arrowBlock(src(), name)!;
      expect(block).not.toMatch(/style\.outline\s*=/);
      expect(block).not.toMatch(/style\.backgroundColor\s*=/);
    }
  });

  test("the old Material green is gone from the file", () => {
    expect(src()).not.toMatch(/#4CAF50/i);
    expect(src()).not.toMatch(/#e8f5e9/i);
  });
});
