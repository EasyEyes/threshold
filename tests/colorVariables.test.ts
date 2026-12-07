/**
 * Color variables (components/colorVariables.ts).
 *
 * fontColorName gives a name to the color in fontColorRGBA. fontColorRGBA
 * can then be that name in place of four numbers. When the participant
 * adjusts a named color, the result is saved under the name plus a suffix:
 * Red adjusted to equiluminance is saved as RedEq, when the block ends.
 *
 * The compiler (checkFontColorNames) checks that every name has a color by
 * the time it is used.
 */
import { initGlossary } from "../parameters/glossaryRegistry";
import type { GlossaryData } from "../../source/components/types";
import {
  fontColorOf,
  isColorName,
  resetColorVariablesForTests,
  saveColor,
} from "../components/colorVariables";
import { ExperimentTable } from "../preprocess/experimentTable";
import { TABLE_CHECKS } from "../preprocess/validateExperimentTable";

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

const GLOSSARY = {
  block: "",
  blockShuffleGroups1: "",
  blockShuffleGroups2: "",
  fontColorName: "",
  fontColorRGBA: "0, 0, 0, 1",
  targetTask: "",
};

/** The targetTask of a condition that adjusts its color to equiluminance. */
const ADJUST = "adjustToEquiluminance";

/**
 * A reader over the experiment's conditions, "1_1", "2_1", … in this order.
 * Reading a cell that a condition lacks throws.
 */
const readerOf = (conditions: Record<string, Record<string, unknown>>) => ({
  block_conditions: Object.keys(conditions),
  read: (name: string, blockCondition: string) => {
    const condition = conditions[blockCondition];
    if (!(name in condition)) throw new Error(`unexpected read of ${name}`);
    return condition[name];
  },
});

beforeEach(() => {
  useGlossary(GLOSSARY);
  resetColorVariablesForTests();
});

describe("isColorName", () => {
  test("a name begins with a letter and has only letters, digits and underscores", () => {
    for (const name of ["Red", "RedUni", "RedUniEq", "red2", "dark_red", "R"])
      expect(isColorName(name)).toBe(true);
  });

  test("the numbers of a color are not a name", () => {
    for (const numbers of [
      "0.33, 0.6, 0.2, 1",
      "1,0,0,1",
      "0, 0, 0",
      "0.5",
      "1",
    ])
      expect(isColorName(numbers)).toBe(false);
  });

  test("nor is anything else", () => {
    for (const other of [
      "",
      " Red",
      "Red Eq",
      "2Red",
      "_Red",
      "Red-Eq",
      "“Red”",
      '"Red"',
      "#ff0000",
      "Red,Green",
      undefined,
      null,
      5,
    ])
      expect(isColorName(other)).toBe(false);
  });
});

describe("fontColorOf", () => {
  test("numbers are the color, as they are written", () => {
    const reader = readerOf({
      "1_1": { fontColorRGBA: "0.33, 0.6, 0.2, 1", fontColorName: "" },
    });
    expect(fontColorOf(reader, "1_1")).toEqual({
      name: "",
      colorRGBA: "0.33, 0.6, 0.2, 1",
      byName: false,
    });
  });

  test("fontColorName gives the numbers a name", () => {
    const reader = readerOf({
      "1_1": { fontColorRGBA: "0.33, 0.6, 0.2, 1", fontColorName: "Red" },
    });
    expect(fontColorOf(reader, "1_1")).toEqual({
      name: "Red",
      colorRGBA: "0.33, 0.6, 0.2, 1",
      byName: false,
    });
  });

  test("a name in fontColorRGBA stands for the color that was given that name", () => {
    const reader = readerOf({
      "1_1": { fontColorRGBA: "0.33, 0.6, 0.2, 1", fontColorName: "Red" },
      "2_1": { fontColorRGBA: "Red", fontColorName: "" },
    });
    expect(fontColorOf(reader, "2_1")).toEqual({
      name: "Red",
      colorRGBA: "0.33, 0.6, 0.2, 1",
      byName: true,
    });
  });

  test("whatever the order of the blocks", () => {
    const reader = readerOf({
      "1_1": { fontColorRGBA: "Blue", fontColorName: "" },
      "2_1": { fontColorRGBA: "1, 0, 0, 1", fontColorName: "Red" },
      "3_1": { fontColorRGBA: "0, 0, 1, 1", fontColorName: "Blue" },
    });
    expect(fontColorOf(reader, "1_1").colorRGBA).toBe("0, 0, 1, 1");
  });

  test("a name stands for the color that an adjustment saved under it", () => {
    const reader = readerOf({
      "1_1": { fontColorRGBA: "RedEq", fontColorName: "" },
    });
    saveColor("RedEq", "0.2, 0.4, 0.1, 1");
    expect(fontColorOf(reader, "1_1")).toEqual({
      name: "RedEq",
      colorRGBA: "0.2, 0.4, 0.1, 1",
      byName: true,
    });
  });

  test("saved again, a name stands for the later color", () => {
    const reader = readerOf({
      "1_1": { fontColorRGBA: "RedEq", fontColorName: "" },
    });
    saveColor("RedEq", "0.2, 0.4, 0.1, 1");
    saveColor("RedEq", "0.25, 0.45, 0.15, 1");
    expect(fontColorOf(reader, "1_1").colorRGBA).toBe("0.25, 0.45, 0.15, 1");
  });

  test("a name that has no color yet gives none", () => {
    const reader = readerOf({
      "1_1": { fontColorRGBA: "1, 0, 0, 1", fontColorName: "Red" },
      "2_1": { fontColorRGBA: "RedEq", fontColorName: "" },
    });
    expect(fontColorOf(reader, "2_1")).toEqual({
      name: "RedEq",
      colorRGBA: undefined,
      byName: true,
    });
  });

  test("names are case-sensitive", () => {
    const reader = readerOf({
      "1_1": { fontColorRGBA: "1, 0, 0, 1", fontColorName: "Red" },
      "2_1": { fontColorRGBA: "red", fontColorName: "" },
    });
    expect(fontColorOf(reader, "2_1").colorRGBA).toBeUndefined();
  });

  test("the sequence of the specification: Red, RedUni, RedUniEq", () => {
    const reader = readerOf({
      "1_1": { fontColorRGBA: "0.33, 0.6, 0.2, 1", fontColorName: "Red" },
      "2_1": { fontColorRGBA: "Red", fontColorName: "" },
      "3_1": { fontColorRGBA: "RedUni", fontColorName: "" },
      "4_1": { fontColorRGBA: "RedUniEq", fontColorName: "" },
    });
    // Block 2 adjusts Red, and saves the result as RedUni.
    const red = fontColorOf(reader, "2_1");
    expect(red.colorRGBA).toBe("0.33, 0.6, 0.2, 1");
    saveColor(red.name + "Uni", "0.4, 0.55, 0.2, 1");
    // Block 3 adjusts RedUni, and saves the result as RedUniEq.
    const redUni = fontColorOf(reader, "3_1");
    expect(redUni.colorRGBA).toBe("0.4, 0.55, 0.2, 1");
    saveColor(redUni.name + "Eq", "0.3, 0.41, 0.15, 1");
    // Block 4 uses RedUniEq.
    expect(fontColorOf(reader, "4_1").colorRGBA).toBe("0.3, 0.41, 0.15, 1");
  });

  describe("an experiment compiled before fontColorName existed", () => {
    beforeEach(() => useGlossary({ fontColorRGBA: "0, 0, 0, 1" }));

    test("has its numbers as before, and reads no fontColorName", () => {
      // readerOf throws on a read of fontColorName.
      const reader = readerOf({ "1_1": { fontColorRGBA: "1, 0, 0, 1" } });
      expect(fontColorOf(reader, "1_1")).toEqual({
        name: "",
        colorRGBA: "1, 0, 0, 1",
        byName: false,
      });
    });
  });
});

describe("the compiler (checkFontColorNames)", () => {
  const check = TABLE_CHECKS.find((c) => c.name === "checkFontColorNames")!;
  const alertsFor = (rows: string[][]) => check(new ExperimentTable(rows));
  const names = (rows: string[][]) => alertsFor(rows).map((a) => a.name);
  /** An alert's message or hint as the scientist reads it, without markup. */
  const plain = (html: string) => html.replace(/<[^>]+>/g, "");

  test("the check is registered", () => {
    expect(check).toBeDefined();
  });

  test("a table without color names has nothing to check", () => {
    expect(
      names([
        ["block", "", "1", "2"],
        ["fontColorRGBA", "", "1, 0, 0, 1", ""],
      ]),
    ).toEqual([]);
    // Whether numbers are a color is for another check to say.
    expect(
      names([
        ["block", "", "1"],
        ["fontColorRGBA", "", "0,2,banana,1"],
      ]),
    ).toEqual([]);
  });

  test("a color is named, adjusted, adjusted again, and used", () => {
    expect(
      names([
        ["block", "", "1", "2", "3", "4", "5"],
        ["fontColorName", "", "Red", "", "", "", ""],
        [
          "fontColorRGBA",
          "",
          "0.33, 0.6, 0.2, 1",
          "Red",
          "RedEq",
          "RedEqEq",
          "RedEq",
        ],
        ["targetTask", "", "identify", ADJUST, ADJUST, "identify", "identify"],
      ]),
    ).toEqual([]);
  });

  test("the condition that names a color can also adjust it", () => {
    expect(
      names([
        ["block", "", "1", "2"],
        ["fontColorName", "", "Red", ""],
        ["fontColorRGBA", "", "1, 0, 0, 1", "RedEq"],
        ["targetTask", "", ADJUST, "identify"],
      ]),
    ).toEqual([]);
  });

  test("a name can be given in a later block than it is used in", () => {
    expect(
      names([
        ["block", "", "1", "2"],
        ["fontColorName", "", "", "Red"],
        ["fontColorRGBA", "", "Red", "1, 0, 0, 1"],
      ]),
    ).toEqual([]);
  });

  test("a name that no color has is an error, with the likely name", () => {
    const [alert, ...rest] = alertsFor([
      ["block", "", "1", "2"],
      ["fontColorName", "", "Red", ""],
      ["fontColorRGBA", "", "1, 0, 0, 1", "Rde"],
    ]);
    expect(rest).toEqual([]);
    expect(alert.name).toBe("Color name has no color");
    expect(alert.parameters).toEqual(["fontColorRGBA"]);
    expect(alert.message).toContain(">Rde<");
    expect(alert.hint).toContain("column D");
    expect(alert.hint).toContain("Did you mean");
    expect(alert.hint).toContain(">Red<");
  });

  test("the name of an adjusted color is the name it was adjusted from plus Eq", () => {
    // RedEq is saved, so RedEquiluminant is not.
    expect(
      names([
        ["block", "", "1", "2"],
        ["fontColorName", "", "Red", ""],
        ["fontColorRGBA", "", "1, 0, 0, 1", "RedEquiluminant"],
        ["targetTask", "", ADJUST, "identify"],
      ]),
    ).toEqual(["Color name has no color"]);
  });

  test("an adjusted color can be used only after the block that saves it", () => {
    const rows = (useBlock: string, adjustBlock: string) => [
      ["block", "", useBlock, adjustBlock],
      ["fontColorName", "", "", "Red"],
      ["fontColorRGBA", "", "RedEq", "1, 0, 0, 1"],
      ["targetTask", "", "identify", ADJUST],
    ];
    // Used in an earlier block.
    const [early] = alertsFor(rows("1", "2"));
    expect(early.name).toBe("Color name has no color");
    expect(plain(early.message)).toContain("saved when block 2 ends");
    expect(early.hint).not.toContain("Did you mean");
    // Used in the same block.
    expect(names(rows("1", "1"))).toEqual(["Color name has no color"]);
  });

  test("an adjustment cannot use, in its own block, the color it saves", () => {
    const [alert] = alertsFor([
      ["block", "", "1", "1"],
      ["fontColorName", "", "Red", ""],
      ["fontColorRGBA", "", "1, 0, 0, 1", "RedEq"],
      ["targetTask", "", ADJUST, ADJUST],
    ]);
    expect(alert.name).toBe("Color name has no color");
    expect(plain(alert.message)).toContain("saved when block 1 ends");
  });

  test("the color of an adjustment without a name is not saved", () => {
    expect(
      names([
        ["block", "", "1", "2"],
        ["fontColorRGBA", "", "1, 0, 0, 1", "Eq"],
        ["targetTask", "", ADJUST, "identify"],
      ]),
    ).toEqual(["Color name has no color"]);
  });

  test("no other task saves a color, not even targetTask=adjust", () => {
    for (const task of ["adjust", "identify", ""])
      expect(
        names([
          ["block", "", "1", "2"],
          ["fontColorName", "", "Red", ""],
          ["fontColorRGBA", "", "1, 0, 0, 1", "RedEq"],
          ["targetTask", "", task, "identify"],
        ]),
      ).toEqual(["Color name has no color"]);
  });

  test("the error says which task saves an adjusted color", () => {
    const [alert] = alertsFor([
      ["block", "", "1"],
      ["fontColorRGBA", "", "RedEq"],
    ]);
    expect(plain(alert.message)).toContain(
      "targetTask=adjustToEquiluminance saves its result under the name of the color it adjusts, followed by Eq.",
    );
    // The task is a value of the parameter targetTask, and marked as one.
    expect(alert.message).toContain(
      '<span class="alert-parameter">targetTask</span>=<code class="alert-value">adjustToEquiluminance</code>',
    );
  });

  test("one name cannot be given to different colors", () => {
    const rows = (second: string) => [
      ["block", "", "1", "2"],
      ["fontColorName", "", "Red", "Red"],
      ["fontColorRGBA", "", "1, 0, 0, 1", second],
    ];
    const [alert] = alertsFor(rows("0.9, 0, 0, 1"));
    expect(alert.name).toBe("Color name is given to different colors");
    expect(alert.parameters).toEqual(["fontColorName"]);
    expect(alert.hint).toContain("column C");
    expect(alert.hint).toContain("column D");
    // The same color, written differently, is the same color.
    expect(names(rows("1,0,0,1.0"))).toEqual([]);
    expect(names(rows("1, 0, 0"))).toEqual([]);
  });

  test("fontColorName must be a name", () => {
    const [alert, ...rest] = alertsFor([
      ["block", "", "1", "2"],
      ["fontColorName", "", "Dark Red", "“Red”"],
      ["fontColorRGBA", "", "1, 0, 0, 1", "1, 0, 0, 1"],
    ]);
    expect(rest).toEqual([]);
    expect(alert.name).toBe("fontColorName is not a color name");
    expect(alert.hint).toContain("Dark Red");
    expect(alert.hint).toContain("column D");
  });

  test("fontColorName names numbers, not a color used by name", () => {
    expect(
      names([
        ["block", "", "1", "2"],
        ["fontColorName", "", "Red", "Crimson"],
        ["fontColorRGBA", "", "1, 0, 0, 1", "Red"],
      ]),
    ).toEqual(["fontColorName needs four numbers in fontColorRGBA"]);
  });

  test("fontColorRGBA must be numbers or a name", () => {
    const [alert, ...rest] = alertsFor([
      ["block", "", "1", "2", "3"],
      ["fontColorRGBA", "", "#ff0000", "Dark Red", "“Red”"],
    ]);
    expect(rest).toEqual([]);
    expect(alert.name).toBe(
      "fontColorRGBA is neither four numbers nor a color name",
    );
    expect(alert.hint).toContain("#ff0000");
    expect(alert.hint).toContain("column E");
  });

  test("a name in quotation marks is told to drop them", () => {
    const hintFor = (parameter: string, cell: string) =>
      alertsFor([
        ["block", "", "1"],
        ["fontColorName", "", parameter === "fontColorName" ? cell : ""],
        [
          "fontColorRGBA",
          "",
          parameter === "fontColorRGBA" ? cell : "1, 0, 0, 1",
        ],
      ]).map((alert) => alert.hint);
    const dropThem = "Write the name without quotation marks.";
    for (const quoted of ["“Red”", '"Red"', "'Red'", "‘Red’"]) {
      expect(hintFor("fontColorRGBA", quoted)).toEqual([
        expect.stringContaining(dropThem),
      ]);
      expect(hintFor("fontColorName", quoted)).toEqual([
        expect.stringContaining(dropThem),
      ]);
    }
    // Other slips are not about quotation marks.
    expect(hintFor("fontColorRGBA", "Dark Red")).toEqual([
      expect.not.stringContaining(dropThem),
    ]);
    expect(hintFor("fontColorName", "Dark Red")).toEqual([
      expect.not.stringContaining(dropThem),
    ]);
  });

  describe("two conditions of a block that save under one name", () => {
    // Columns C and D both adjust Red, so both save RedEq.
    const rows = (blocks: string[], use: string) => [
      ["block", "", ...blocks],
      ["fontColorName", "", "Red", "Red", ""],
      ["fontColorRGBA", "", "1, 0, 0, 1", "1, 0, 0, 1", use],
      ["targetTask", "", ADJUST, ADJUST, "identify"],
    ];

    test("leave the name in doubt, if it is used", () => {
      const [alert, ...rest] = alertsFor(rows(["1", "1", "2"], "RedEq"));
      expect(rest).toEqual([]);
      expect(alert.name).toBe(
        "Color name is saved by more than one condition of a block",
      );
      expect(plain(alert.message)).toContain(
        "more than one condition of block 1 saves",
      );
      expect(plain(alert.hint)).toContain("columns C and D");
    });

    test("do no harm if the name is not used", () => {
      expect(names(rows(["1", "1", "2"], "Red"))).toEqual([]);
    });

    test("are fine in different blocks: the later one is kept", () => {
      expect(names(rows(["1", "2", "3"], "RedEq"))).toEqual([]);
    });
  });

  // colorVariablesShuffle.test.ts compares the check with the real shuffle,
  // for every grouping. These are the cases a scientist is likely to write.
  describe("when blocks are shuffled", () => {
    const SHUFFLING = "Shuffling can leave a color name without a color";
    // Block 1 adjusts Red, so it saves RedEq. Blocks 2 and 3 use RedEq.
    const rows = (groups1: string[], groups2 = ["", "", ""]) => [
      ["block", "", "1", "2", "3"],
      ["blockShuffleGroups1", "", ...groups1],
      ["blockShuffleGroups2", "", ...groups2],
      ["fontColorName", "", "Red", "", ""],
      ["fontColorRGBA", "", "1, 0, 0, 1", "RedEq", "RedEq"],
      ["targetTask", "", ADJUST, "identify", "identify"],
    ];

    test("the blocks that use a color can be shuffled among themselves", () => {
      expect(names(rows(["", "A", "B"]))).toEqual([]);
    });

    test("the adjustment cannot be shuffled with the blocks that use its color", () => {
      const [alert, ...rest] = alertsFor(rows(["A", "B", "C"]));
      expect(rest).toEqual([]);
      expect(alert.name).toBe(SHUFFLING);
      expect(plain(alert.message)).toContain("saved when block 1 ends");
      expect(plain(alert.hint)).toContain("columns D and E");
      expect(plain(alert.hint)).toContain("blockShuffleGroups1");
      expect(alert.parameters).toEqual([
        "fontColorRGBA",
        "blockShuffleGroups1",
        "blockShuffleGroups2",
      ]);
    });

    test("a group keeps the order of its blocks", () => {
      // The adjustment moves together with the blocks that use its color.
      expect(names(rows(["Red", "Red", "Red"]))).toEqual([]);
    });

    test("a pinned group stays where it is", () => {
      expect(names(rows(["_first", "A", "B"]))).toEqual([]);
    });

    test("the blocks of a group are shuffled by the next level", () => {
      expect(names(rows(["G", "G", "G"], ["a", "b", "c"]))).toEqual([
        SHUFFLING,
      ]);
      expect(names(rows(["G", "G", "G"], ["_a", "b", "c"]))).toEqual([]);
    });

    test("only the blocks that can come first are reported", () => {
      // Groups A and B trade places, so block 3 can run first, before the
      // adjustment in block 2. Block 4 is in no group and stays last.
      const [alert, ...rest] = alertsFor([
        ["block", "", "1", "2", "3", "4"],
        ["blockShuffleGroups1", "", "A", "", "B", ""],
        ["fontColorName", "", "", "Red", "", ""],
        ["fontColorRGBA", "", "0, 0, 0, 1", "1, 0, 0, 1", "RedEq", "RedEq"],
        ["targetTask", "", "identify", ADJUST, "identify", "identify"],
      ]);
      expect(rest).toEqual([]);
      expect(alert.name).toBe(SHUFFLING);
      expect(plain(alert.hint)).toContain("Check column E.");
    });

    test("a block before the adjustment is too early, however it is shuffled", () => {
      expect(
        names([
          ["block", "", "1", "2"],
          ["blockShuffleGroups1", "", "A", "B"],
          ["fontColorName", "", "", "Red"],
          ["fontColorRGBA", "", "RedEq", "1, 0, 0, 1"],
          ["targetTask", "", "identify", ADJUST],
        ]),
      ).toEqual(["Color name has no color"]);
    });
  });

  test("a name cannot be both given and saved by an adjustment", () => {
    const [alert, ...rest] = alertsFor([
      ["block", "", "1", "2", "3"],
      ["fontColorName", "", "Red", "RedEq", ""],
      ["fontColorRGBA", "", "1, 0, 0, 1", "0.5, 0, 0, 1", "RedEq"],
      ["targetTask", "", ADJUST, "identify", "identify"],
    ]);
    expect(rest).toEqual([]);
    expect(alert.name).toBe("Color name is both given and saved");
  });

  // This table is here, checked against a glossary of its own, rather than
  // in fixtures/validation-tables: what the compiler says of it there also
  // depends on whether the Glossary that the tests have cached is recent
  // enough to know fontColorName and targetTask=adjustToEquiluminance.
  describe("a table with one condition for each mistake", () => {
    // The conditions are spreadsheet columns C to N.
    const conditions: {
      block: string;
      color: string;
      name?: string;
      group?: string;
      adjust?: boolean;
    }[] = [
      // C and D both adjust Red in block 1, so both save RedEq.
      { block: "1", color: "1, 0, 0, 1", name: "Red", adjust: true },
      { block: "1", color: "1, 0, 0, 1", name: "Red", adjust: true },
      // E uses GreenEq before block 3 saves it. F uses RedEq.
      { block: "2", color: "GreenEq" },
      { block: "2", color: "RedEq" },
      // G saves GreenEq. Its block can trade places with block 4.
      {
        block: "3",
        color: "0, 1, 0, 1",
        name: "Green",
        group: "A",
        adjust: true,
      },
      // H gives the name Green to another color.
      { block: "4", color: "0, 0.5, 0, 1", name: "Green", group: "B" },
      // I is misspelled. J is in quotation marks.
      { block: "4", color: "Gren", group: "B" },
      { block: "4", color: "“Red”", group: "B" },
      // K is not a name. L gives Red a second name.
      { block: "4", color: "0, 0, 1, 1", name: "Dark Blue", group: "B" },
      { block: "4", color: "Red", name: "Crimson", group: "B" },
      // M gives a color the name that the adjustments in block 1 save.
      { block: "4", color: "0.5, 0, 0, 1", name: "RedEq", group: "B" },
      // N uses GreenEq in a block that shuffling can run before block 3.
      { block: "4", color: "GreenEq", group: "B" },
    ];
    const row = (
      parameter: string,
      cell: (condition: (typeof conditions)[number]) => string,
    ) => [parameter, "", ...conditions.map(cell)];
    const alerts = () =>
      alertsFor([
        row("block", (c) => c.block),
        row("blockShuffleGroups1", (c) => c.group ?? ""),
        row("fontColorName", (c) => c.name ?? ""),
        row("fontColorRGBA", (c) => c.color),
        row("targetTask", (c) => (c.adjust ? ADJUST : "identify")),
      ]);

    test("reports each mistake once", () => {
      expect(
        alerts()
          .map((alert) => `${alert.name}: ${plain(alert.hint)}`)
          .sort(),
      ).toEqual([
        "Color name has no color: Check column E.",
        "Color name has no color: Check column I. Did you mean Green?",
        "Color name is both given and saved: Check columns M, C, and D. Choose another fontColorName.",
        "Color name is given to different colors: The colors are 0, 1, 0, 1 (column G) and 0, 0.5, 0, 1 (column H).",
        "Color name is saved by more than one condition of a block: Check columns C and D. Put the conditions in different blocks, or give their colors different names.",
        "Shuffling can leave a color name without a color: Check column N. Set blockShuffleGroups1 so that the blocks that use the color stay after the one that saves it.",
        "fontColorName is not a color name: The erroneous value is Dark Blue (column K).",
        "fontColorName needs four numbers in fontColorRGBA: Check column L. Remove fontColorName there, or put four numbers in fontColorRGBA.",
        "fontColorRGBA is neither four numbers nor a color name: The erroneous value is “Red” (column J). Write the name without quotation marks.",
      ]);
    });

    // What parameterMentions.test.ts asks of the alerts of the tables that
    // it reads (AUTHORING ALERTS, preprocess/alerts.ts).
    test("writes every alert as alerts are to be written", () => {
      const parameterName = new RegExp(
        `(?<![A-Za-z0-9_@])(${Object.keys(GLOSSARY).join(
          "|",
        )})(?![A-Za-z0-9_@])`,
      );
      const withoutTags = (html: string) => html.replace(/<[^>]+>/g, " ");
      for (const alert of alerts()) {
        // The name is plain text.
        expect(alert.name).not.toMatch(/<[a-zA-Z]/);
        for (const html of [alert.message, alert.hint]) {
          // It ends as a sentence does.
          expect(html.replace(/(<\/\w+>|\s)+$/, "")).toMatch(/[.?!)]$/);
          // A parameter name is always marked as one.
          const unmarked = html.replace(
            /<span class="alert-parameter"[^>]*>[^<]*<\/span>/g,
            " ",
          );
          expect(withoutTags(unmarked)).not.toMatch(parameterName);
          // A value is marked as one, not quoted or given emphasis.
          const unvalued = html.replace(
            /<code class="alert-value">[\s\S]*?<\/code>/g,
            " ",
          );
          expect(withoutTags(unvalued)).not.toMatch(/"|&quot;/);
          expect(html).not.toMatch(/<(strong|b|em)[\s>]|\bstyle=/);
        }
      }
    });
  });
});
