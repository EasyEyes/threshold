/**
 * adjustmentKinds (components/adjustmentKinds.ts).
 *
 * Some tasks are a kind of trial of their own: adjustToEquiluminance, and
 * the four unique hue tasks, which share the kind adjustToUniqueHue. A
 * block of such a task is that kind, whatever its targetKind cells say.
 */
// blockTargetKind runs a handler through utils, which needs a browser.
jest.mock("../components/utils", () => ({
  safeExecuteFunc: (handler: unknown) => {
    if (typeof handler === "function") return handler();
    return undefined;
  },
}));

import {
  adjustmentKindOfTask,
  isAdjustmentCondition,
  targetKindOfBlock,
} from "../components/adjustmentKinds";
import { ADJUST_TO_EQUILUMINANCE } from "../components/adjustToEquiluminance";
import { ADJUST_TO_UNIQUE_HUE } from "../components/adjustToUniqueHue";
import { switchKind, switchTask } from "../components/blockTargetKind";

const UNIQUE_HUE_TASKS = [
  "adjustToUniqueRed",
  "adjustToUniqueYellow",
  "adjustToUniqueGreen",
  "adjustToUniqueBlue",
];

/** A reader over one condition's cells; reading an absent cell throws. */
const readerOf = (cells: Record<string, unknown>) => ({
  read: (name: string, _blockOrCondition: string | number) => {
    if (!(name in cells)) throw new Error(`unexpected read of ${name}`);
    return cells[name];
  },
});

/**
 * A reader over a block's conditions. Like the real one, a block number
 * reads every condition's value, and "1_2" reads the second condition's.
 */
const blockReaderOf = (conditions: Record<string, unknown>[]) => ({
  read: (name: string, key: string | number) => {
    if (typeof key === "number") return conditions.map((c) => c[name]);
    const condition = conditions[Number(key.split("_")[1]) - 1];
    if (!(name in condition)) throw new Error(`unexpected read of ${name}`);
    return condition[name];
  },
});

describe("adjustmentKindOfTask", () => {
  test("adjustToEquiluminance is a kind of its own", () => {
    expect(adjustmentKindOfTask("adjustToEquiluminance")).toBe(
      ADJUST_TO_EQUILUMINANCE,
    );
  });

  test("the four unique hue tasks are one kind", () => {
    for (const task of UNIQUE_HUE_TASKS)
      expect(adjustmentKindOfTask(task)).toBe(ADJUST_TO_UNIQUE_HUE);
    expect(ADJUST_TO_UNIQUE_HUE).not.toBe(ADJUST_TO_EQUILUMINANCE);
  });

  test("no other task is a kind of its own", () => {
    for (const other of [
      "adjust",
      "identify",
      "detect",
      "questionAndAnswer",
      "adjustToUniquePurple",
      "AdjustToUniqueRed",
      // The name of the kind is not a task.
      "adjustToUniqueHue",
      "",
      undefined,
      null,
      true,
    ])
      expect(adjustmentKindOfTask(other)).toBeUndefined();
  });

  test("nor is a cell that also names another task", () => {
    expect(
      adjustmentKindOfTask("adjustToEquiluminance,identify"),
    ).toBeUndefined();
    expect(adjustmentKindOfTask("adjustToUniqueRed,identify")).toBeUndefined();
    expect(
      adjustmentKindOfTask("adjustToUniqueRed,adjustToUniqueBlue"),
    ).toBeUndefined();
  });
});

describe("isAdjustmentCondition", () => {
  const BC = "1_1";

  test("is decided by the condition's targetTask", () => {
    for (const task of ["adjustToEquiluminance", ...UNIQUE_HUE_TASKS])
      expect(isAdjustmentCondition(readerOf({ targetTask: task }), BC)).toBe(
        true,
      );
    for (const other of ["adjust", "identify", ""])
      expect(isAdjustmentCondition(readerOf({ targetTask: other }), BC)).toBe(
        false,
      );
  });

  test("reads no other parameter, so it is safe with any glossary", () => {
    // Reading a parameter that the glossary lacks throws; readerOf throws on
    // a read of anything but targetTask, which every glossary has.
    expect(isAdjustmentCondition(readerOf({ targetTask: "adjust" }), BC)).toBe(
      false,
    );
  });
});

describe("targetKindOfBlock", () => {
  const equiluminance = { targetTask: "adjustToEquiluminance", targetKind: "" };
  const red = { targetTask: "adjustToUniqueRed", targetKind: "" };
  const blue = { targetTask: "adjustToUniqueBlue", targetKind: "" };
  const letter = { targetTask: "identify", targetKind: "letter" };

  test("an equiluminance block is its own kind", () => {
    expect(
      targetKindOfBlock(blockReaderOf([equiluminance, equiluminance]), 1),
    ).toBe(ADJUST_TO_EQUILUMINANCE);
  });

  test("a block of unique hue tasks is one kind, whichever hues it has", () => {
    expect(targetKindOfBlock(blockReaderOf([red, blue]), 1)).toBe(
      ADJUST_TO_UNIQUE_HUE,
    );
    expect(targetKindOfBlock(blockReaderOf([blue]), 2)).toBe(
      ADJUST_TO_UNIQUE_HUE,
    );
  });

  test("whatever its targetKind cells say", () => {
    expect(
      targetKindOfBlock(
        blockReaderOf([{ ...equiluminance, targetKind: "image" }]),
        3,
      ),
    ).toBe(ADJUST_TO_EQUILUMINANCE);
    expect(
      targetKindOfBlock(blockReaderOf([{ ...red, targetKind: "letter" }]), 3),
    ).toBe(ADJUST_TO_UNIQUE_HUE);
  });

  test("any other block is the targetKind of its first condition", () => {
    expect(targetKindOfBlock(blockReaderOf([letter, letter]), 1)).toBe(
      "letter",
    );
    expect(
      targetKindOfBlock(
        blockReaderOf([
          { ...letter, targetKind: "image", targetTask: "adjust" },
        ]),
        2,
      ),
    ).toBe("image");
  });

  test("like the block's task, the kind is decided by the first condition", () => {
    expect(targetKindOfBlock(blockReaderOf([letter, equiluminance]), 1)).toBe(
      "letter",
    );
    expect(targetKindOfBlock(blockReaderOf([equiluminance, letter]), 1)).toBe(
      ADJUST_TO_EQUILUMINANCE,
    );
    expect(targetKindOfBlock(blockReaderOf([red, letter]), 1)).toBe(
      ADJUST_TO_UNIQUE_HUE,
    );
  });
});

/**
 * threshold.js runs what a block needs by its task (switchTask) or by its
 * kind (switchKind). A task that is a kind of its own goes by the name of
 * its kind in both.
 */
describe("running a block by its task", () => {
  test("each unique hue task runs what is given for the kind", () => {
    for (const task of UNIQUE_HUE_TASKS) {
      const uniqueHue = jest.fn();
      const equiluminance = jest.fn();
      switchTask(task, {
        [ADJUST_TO_EQUILUMINANCE]: equiluminance,
        [ADJUST_TO_UNIQUE_HUE]: uniqueHue,
      });
      expect(uniqueHue).toHaveBeenCalledTimes(1);
      expect(equiluminance).not.toHaveBeenCalled();
    }
  });

  test("adjustToEquiluminance still runs its own", () => {
    const uniqueHue = jest.fn();
    const equiluminance = jest.fn();
    switchTask("adjustToEquiluminance", {
      [ADJUST_TO_EQUILUMINANCE]: equiluminance,
      [ADJUST_TO_UNIQUE_HUE]: uniqueHue,
    });
    expect(equiluminance).toHaveBeenCalledTimes(1);
    expect(uniqueHue).not.toHaveBeenCalled();
  });

  test("a kind can run what another kind runs, by task and by kind", () => {
    const equiluminance = jest.fn();
    const mappings = {
      [ADJUST_TO_EQUILUMINANCE]: equiluminance,
      [ADJUST_TO_UNIQUE_HUE]: ADJUST_TO_EQUILUMINANCE,
    };
    switchTask("adjustToUniqueGreen", mappings);
    expect(equiluminance).toHaveBeenCalledTimes(1);
    switchKind(ADJUST_TO_UNIQUE_HUE, mappings);
    expect(equiluminance).toHaveBeenCalledTimes(2);
  });

  test("other tasks are not affected", () => {
    const identify = jest.fn();
    const uniqueHue = jest.fn();
    switchTask("identify", { identify, [ADJUST_TO_UNIQUE_HUE]: uniqueHue });
    expect(identify).toHaveBeenCalledTimes(1);
    expect(uniqueHue).not.toHaveBeenCalled();
  });
});
