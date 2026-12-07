/**
 * checkFontColorNames against the real block shuffle.
 *
 * An adjustment saves its color when its block ends, so a block can use
 * that color only if it runs later. Blocks can be shuffled
 * (blockShuffleGroups1, 2, …: components/shuffle.ts), so the compiler has
 * to predict whether shuffling can bring a block that uses a color to
 * before the block that saves it.
 *
 * Here that prediction is compared with what the shuffle really does: for
 * every way of grouping four blocks at two levels, and every pair of
 * blocks, the real shuffle is run through every order it can produce.
 *
 * @jest-environment node
 */
import { loadGlossaryForTests } from "./helpers/glossary";

// --- mocks (hoisted), as in shuffle.test.ts ---

/** Stands in for the shuffle of utils.js. Set per run, to pick the order. */
let pickOrder: <T>(items: T[]) => T[] = (items) => [...items];
type Row = { block: number; groups: [string, string] };
const mockParamReader = {
  _experiment: [] as Row[],
  /** Like the real reader: the values of every condition of the block. */
  read: (name: string, block: number): string[] => {
    const level = ["blockShuffleGroups1", "blockShuffleGroups2"].indexOf(name);
    return mockParamReader._experiment
      .filter((row) => row.block === block)
      .map((row) => row.groups[level] ?? "");
  },
};
jest.mock("../parameters/paramReader", () => ({
  paramReader: mockParamReader,
}));
jest.mock("../components/utils", () => ({
  shuffle: <T>(items: T[]) => pickOrder(items),
  logger: () => {},
  readTargetTask: () => "",
}));

import { getBlockOrder } from "../components/shuffle";
import { ExperimentTable } from "../preprocess/experimentTable";
import { TABLE_CHECKS } from "../preprocess/validateExperimentTable";

const BLOCKS = [1, 2, 3, 4];
const SHUFFLING = "Shuffling can leave a color name without a color";

/** The group of each block, at each of the two levels. "" is no group. */
type Grouping = { level1: string[]; level2: string[] };

/** Every way to cut a list into runs of neighbors. */
const runsOf = <T>(items: T[]): T[][][] =>
  items.length === 0
    ? [[]]
    : items.flatMap((_, i) =>
        runsOf(items.slice(i + 1)).map((rest) => [
          items.slice(0, i + 1),
          ...rest,
        ]),
      );

/**
 * Every grouping of the blocks: at level 1 each run of neighbors is a group
 * that moves, a group that is pinned (its name begins with an underscore),
 * or, if it is one block, in no group. Each group is grouped again inside,
 * the same way, at level 2.
 */
const groupings = (): Grouping[] => {
  let nextName = 0;
  const name = (pinned: boolean) => `${pinned ? "_" : ""}g${nextName++}`;
  /** The ways to label these blocks at one level: block → name. */
  const labelings = (blocks: number[]): Map<number, string>[] =>
    runsOf(blocks).flatMap((runs) =>
      runs.reduce<Map<number, string>[]>(
        (soFar, run) =>
          soFar.flatMap((labels) => [
            ...(run.length === 1 ? [labels] : []),
            ...[false, true].map((pinned) => {
              const label = name(pinned);
              return new Map([
                ...labels,
                ...run.map((b) => [b, label] as const),
              ]);
            }),
          ]),
        [new Map()],
      ),
    );
  return labelings(BLOCKS).flatMap((level1) => {
    // The blocks of each level-1 group, to be grouped again inside it.
    const groups = [...new Set(level1.values())].map((label) =>
      BLOCKS.filter((b) => level1.get(b) === label),
    );
    return groups
      .reduce<Map<number, string>[]>(
        (soFar, group) =>
          soFar.flatMap((labels) =>
            labelings(group).map((inner) => new Map([...labels, ...inner])),
          ),
        [new Map()],
      )
      .map((level2) => ({
        level1: BLOCKS.map((b) => level1.get(b) ?? ""),
        level2: BLOCKS.map((b) => level2.get(b) ?? ""),
      }));
  });
};

/** Every order of the blocks that the real shuffle can produce. */
const ordersOf = (grouping: Grouping): number[][] => {
  mockParamReader._experiment = BLOCKS.map((block, i) => ({
    block,
    groups: [grouping.level1[i], grouping.level2[i]],
  }));
  const orders: number[][] = [];
  // The choices made in the current run, and how many each had.
  const made: number[] = [];
  const outOf: number[] = [];
  for (;;) {
    let next = 0;
    const choose = (n: number): number => {
      if (next === made.length) {
        made.push(0);
        outOf.push(n);
      }
      return made[next++];
    };
    // Every choice of which item comes next gives every order of the items.
    pickOrder = <T>(items: T[]): T[] => {
      const left = [...items];
      const picked: T[] = [];
      while (left.length) picked.push(...left.splice(choose(left.length), 1));
      return picked;
    };
    orders.push(getBlockOrder(mockParamReader as never));
    // On to the next combination of choices, like an odometer.
    while (
      made.length &&
      made[made.length - 1] === outOf[outOf.length - 1] - 1
    ) {
      made.pop();
      outOf.pop();
    }
    if (!made.length) return orders;
    made[made.length - 1] += 1;
  }
};

/** What the compiler says of block `saver` saving RedEq and `user` using it. */
const alertNames = (grouping: Grouping, saver: number, user: number) => {
  const check = TABLE_CHECKS.find((c) => c.name === "checkFontColorNames")!;
  const cells = (cell: (block: number) => string) => ["", ...BLOCKS.map(cell)];
  return check(
    new ExperimentTable([
      ["block", ...cells(String)],
      ["blockShuffleGroups1", "", ...grouping.level1],
      ["blockShuffleGroups2", "", ...grouping.level2],
      ["fontColorName", ...cells((b) => (b === saver ? "Red" : ""))],
      ["fontColorRGBA", ...cells((b) => (b === user ? "RedEq" : "1, 0, 0, 1"))],
      [
        "targetTask",
        ...cells((b) => (b === saver ? "adjustToEquiluminance" : "identify")),
      ],
    ]),
  ).map((alert) => alert.name);
};

beforeAll(async () => {
  await loadGlossaryForTests();
});

describe("checkFontColorNames and the block shuffle", () => {
  test("the groupings tried include the shapes that matter", () => {
    const all = groupings();
    expect(all.length).toBeGreaterThan(1000);
    const has = (level1: string[], level2: string[]) =>
      all.some(
        (g) =>
          g.level1.every((label, i) => new RegExp(level1[i]).test(label)) &&
          g.level2.every((label, i) => new RegExp(level2[i]).test(label)),
      );
    const none = "^$";
    const moving = "^g";
    const pinned = "^_";
    // No shuffling at all.
    expect(has([none, none, none, none], [none, none, none, none])).toBe(true);
    // Every block a group of its own.
    expect(
      has([moving, moving, moving, moving], [none, none, none, none]),
    ).toBe(true);
    // A pinned group, shuffled inside.
    expect(
      has([pinned, pinned, moving, none], [moving, moving, none, none]),
    ).toBe(true);
  });

  test("the shuffle is run through every order: four groups give 24", () => {
    const orders = ordersOf({
      level1: ["a", "b", "c", "d"],
      level2: ["", "", "", ""],
    });
    expect(new Set(orders.map(String)).size).toBe(24);
    expect(orders).toHaveLength(24);
    // Blocks in no group stay where they are.
    expect(
      ordersOf({ level1: ["", "", "", ""], level2: ["", "", "", ""] }),
    ).toEqual([BLOCKS]);
  });

  test("the compiler objects exactly when a shuffle can run the use before the adjustment", () => {
    const wrong: string[] = [];
    let objections = 0;
    for (const grouping of groupings()) {
      const orders = ordersOf(grouping);
      for (const saver of BLOCKS)
        for (const user of BLOCKS) {
          if (saver >= user) continue;
          const canReverse = orders.some(
            (order) => order.indexOf(user) < order.indexOf(saver),
          );
          const names = alertNames(grouping, saver, user);
          if (canReverse) objections += 1;
          if (String(names) !== String(canReverse ? [SHUFFLING] : []))
            wrong.push(
              `groups ${grouping.level1.join(",")} | ${grouping.level2.join(
                ",",
              )}: block ${saver} saves, block ${user} uses, ` +
                `the use can come first: ${canReverse}, alerts: [${names}]`,
            );
        }
    }
    expect(wrong).toEqual([]);
    // Both answers were put to the test.
    expect(objections).toBeGreaterThan(1000);
  });

  test("a block before the adjustment is too early, shuffled or not", () => {
    for (const grouping of groupings().slice(0, 200))
      expect(alertNames(grouping, 3, 2)).toEqual(["Color name has no color"]);
  });
});
