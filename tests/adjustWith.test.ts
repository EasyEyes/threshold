/**
 * adjustWith (components/adjustWith.ts).
 *
 * A condition's adjustWith lists the controls that the participant adjusts
 * with: a slider, the arrow keys ◀ ▶, or both, which is the default.
 * Without a slider, a message says which arrow keys still move the setting.
 * At an end of the range that is only one of them, which is how the
 * participant knows that the setting is at that end.
 *
 * The controls themselves (components/adjustmentStimulus.js) need a
 * browser, so they are not tested here.
 */
import { initGlossary } from "../parameters/glossaryRegistry";
import type { GlossaryData } from "../../source/components/types";
import {
  arrowKeysThatMove,
  parseAdjustWith,
  readAdjustWith,
} from "../components/adjustWith";

const BC = "1_1";

const SLIDER = { slider: true, arrowKeys: false };
const ARROW_KEYS = { slider: false, arrowKeys: true };
const BOTH = { slider: true, arrowKeys: true };

/** A glossary of these parameters, each with this default. */
const useGlossary = (defaults: Record<string, string>) =>
  initGlossary({
    version: "test",
    superMatchingParams: [],
    glossaryFull: [],
    glossary: Object.fromEntries(
      Object.entries(defaults).map(([name, d]) => [name, { name, default: d }]),
    ),
  } as unknown as GlossaryData);

/** A reader over one condition's cells; reading an absent cell throws. */
const readerOf = (cells: Record<string, unknown>) => ({
  read: (name: string, _blockOrCondition: string | number) => {
    if (!(name in cells)) throw new Error(`unexpected read of ${name}`);
    return cells[name];
  },
});

describe("parseAdjustWith", () => {
  test("slider is the slider alone", () => {
    expect(parseAdjustWith("slider")).toEqual(SLIDER);
  });

  test("arrowKeys is the arrow keys alone", () => {
    expect(parseAdjustWith("arrowKeys")).toEqual(ARROW_KEYS);
  });

  test("the two together are both, in either order, however spaced", () => {
    for (const cell of [
      "slider, arrowKeys",
      "arrowKeys, slider",
      "slider,arrowKeys",
      " slider ,  arrowKeys ",
    ])
      expect(parseAdjustWith(cell)).toEqual(BOTH);
  });

  test("a control counts once, however often it is listed", () => {
    expect(parseAdjustWith("slider, slider")).toEqual(SLIDER);
    expect(parseAdjustWith("arrowKeys, , arrowKeys")).toEqual(ARROW_KEYS);
  });

  test("a cell that lists neither gets both, so there is always a control", () => {
    // The compiler accepts an empty cell, and one of nothing but commas.
    for (const cell of ["", " ", ",", undefined, null])
      expect(parseAdjustWith(cell)).toEqual(BOTH);
    // It rejects any other name, and a control misspelled.
    for (const cell of ["mouse", "Slider", "arrowkeys", "sliderarrowKeys", 1])
      expect(parseAdjustWith(cell)).toEqual(BOTH);
  });

  test("an unknown name beside a control does not add or remove one", () => {
    expect(parseAdjustWith("slider, mouse")).toEqual(SLIDER);
    expect(parseAdjustWith("mouse, arrowKeys")).toEqual(ARROW_KEYS);
  });
});

describe("readAdjustWith", () => {
  beforeEach(() => useGlossary({ adjustWith: "slider, arrowKeys" }));

  test("is the controls that the condition's adjustWith lists", () => {
    expect(readAdjustWith(readerOf({ adjustWith: "slider" }), BC)).toEqual(
      SLIDER,
    );
    expect(readAdjustWith(readerOf({ adjustWith: "arrowKeys" }), BC)).toEqual(
      ARROW_KEYS,
    );
    expect(
      readAdjustWith(readerOf({ adjustWith: "slider, arrowKeys" }), BC),
    ).toEqual(BOTH);
  });

  test("is both if the glossary lacks the parameter, which is then not read", () => {
    useGlossary({ targetTask: "" });
    expect(readAdjustWith(readerOf({}), BC)).toEqual(BOTH);
  });
});

describe("arrowKeysThatMove", () => {
  test("within the range, both keys move the setting", () => {
    for (const position of [0.001, 0.25, 0.5, 0.999])
      expect(arrowKeysThatMove(position)).toEqual({ left: true, right: true });
  });

  test("at the low end only ▶ moves it, and at the high end only ◀", () => {
    expect(arrowKeysThatMove(0)).toEqual({ left: false, right: true });
    expect(arrowKeysThatMove(1)).toEqual({ left: true, right: false });
  });

  test("the low end is the lowest position that the keys reach", () => {
    const lowest = 0.001;
    expect(arrowKeysThatMove(lowest, lowest)).toEqual({
      left: false,
      right: true,
    });
    // A slider can go lower. ◀ does not move the setting from there either.
    expect(arrowKeysThatMove(0, lowest).left).toBe(false);
    expect(arrowKeysThatMove(lowest / 2, lowest).left).toBe(false);
    expect(arrowKeysThatMove(1.01 * lowest, lowest)).toEqual({
      left: true,
      right: true,
    });
    expect(arrowKeysThatMove(1, lowest)).toEqual({ left: true, right: false });
  });
});
