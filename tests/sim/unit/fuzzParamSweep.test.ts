import { describe, test, expect, beforeAll, afterAll } from "@jest/globals";
import { mkdirSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import {
  runtimeReadParams,
  setParam,
  stableHash,
  sweepCandidates,
} from "../../../server/fuzz/paramSweep";
import { parseCsv, toCsv } from "../../../server/fuzz/tableGen";
import type {
  GlossarySpec,
  ParamSpec,
} from "../../../server/fuzz/glossaryAdapter";
import type { CompileOutcome } from "../../../server/fuzz/tier1";

const param = (p: Partial<ParamSpec> & { name: string }): ParamSpec => ({
  scope: p.name.startsWith("_") ? "global" : "condition",
  type: "text",
  obsolete: false,
  default: "",
  categories: [],
  example: "",
  ...p,
});

const spec: GlossarySpec = {
  version: "t",
  obsolete: [],
  params: [
    param({ name: "_flag", type: "boolean", default: "TRUE" }),
    param({
      name: "mode",
      type: "categorical",
      default: "a",
      categories: ["a", "b", "c"],
    }),
    param({ name: "amount", type: "numerical", default: "10" }),
    param({ name: "unusedByText", type: "boolean", default: "FALSE" }),
  ],
};

// block,,1,1,2 — three conditions; column 1 is the label gutter.
const baseRows = () =>
  parseCsv(
    toCsv([
      ["_about", "x"],
      ["_flag", "TRUE"],
      ["block", "", "1", "1", "2"],
      ["conditionName", "", "c1", "c2", "c3"],
      ["mode", "", "a", "b", "c"],
      ["conditionTrials", "", "1", "1", "1"],
    ]),
  );
const base = { name: "base.csv", csv: toCsv(baseRows()) };
const acceptAll = async (_csv: string): Promise<CompileOutcome> => ({
  outcome: "accepted",
  errors: [],
});
const noCounts = () => new Map<string, number>();
/** Only parameters the browser code reads (unusedByText is not). */
const readByText = (p: ParamSpec) => p.name !== "unusedByText";

const tags = (cs: { param: string; value: string }[]) =>
  cs.map((c) => `${c.param}=${c.value}`);

describe("setParam", () => {
  test("existing global row: value replaced, nothing else touched", () => {
    const rows = setParam(baseRows(), "_flag", "FALSE", "global");
    expect(rows.find((r) => r[0] === "_flag")).toEqual(["_flag", "FALSE"]);
    expect(rows.length).toBe(baseRows().length);
    expect(rows.find((r) => r[0] === "_about")).toEqual(["_about", "x"]);
  });

  test("absent global row: inserted above the block row", () => {
    const rows = setParam(baseRows(), "_newGlobal", "1", "global");
    const i = rows.findIndex((r) => r[0] === "_newGlobal");
    expect(i).toBeGreaterThan(-1);
    expect(i).toBeLessThan(rows.findIndex((r) => r[0] === "block"));
    expect(rows[i]).toEqual(["_newGlobal", "1"]);
  });

  test("existing condition row: every non-empty value cell replaced", () => {
    const rows = setParam(baseRows(), "mode", "z", "condition");
    expect(rows.find((r) => r[0] === "mode")).toEqual([
      "mode",
      "",
      "z",
      "z",
      "z",
    ]);
  });

  test("absent condition row: one value per declared condition, alphabetically placed", () => {
    const rows = setParam(baseRows(), "amount", "0", "condition");
    const names = rows.map((r) => r[0]);
    expect(names.indexOf("amount")).toBe(names.indexOf("block") + 1);
    expect(names.indexOf("amount")).toBeLessThan(
      names.indexOf("conditionName"),
    );
    expect(rows.find((r) => r[0] === "amount")).toEqual([
      "amount",
      "",
      "0",
      "0",
      "0",
    ]);
  });

  test("blank block cells stay blank (undeclared columns are not conditions)", () => {
    const rows = parseCsv(
      toCsv([
        ["block", "", "1", "", "2"],
        ["conditionName", "", "c1", "", "c3"],
      ]),
    );
    const out = setParam(rows, "amount", "5", "condition");
    expect(out.find((r) => r[0] === "amount")).toEqual([
      "amount",
      "",
      "5",
      "",
      "5",
    ]);
  });
});

describe("sweepCandidates", () => {
  test("one candidate per (param, non-current value): least-fuzzed first, booleans and categorical before numbers", async () => {
    const r = await sweepCandidates({
      bases: [base],
      spec,
      counts: noCounts(),
      compile: acceptAll,
      include: readByText,
    });
    // _flag is TRUE in the base, so only FALSE is new. mode already uses every
    // category. amount: 0 first, then the biggest magnitude.
    expect(tags(r.candidates)).toEqual([
      "_flag=FALSE",
      "amount=0",
      "amount=1000",
    ]);
    expect(r.rejected).toEqual([]);
    expect(r.candidates.map((c) => c.base)).toEqual([
      "base.csv",
      "base.csv",
      "base.csv",
    ]);
  });

  test("the candidate table is the base plus exactly that change", async () => {
    const r = await sweepCandidates({
      bases: [base],
      spec,
      counts: noCounts(),
      compile: acceptAll,
      include: readByText,
    });
    const amount = r.candidates.find(
      (c) => c.param === "amount" && c.value === "1000",
    )!;
    const rows = parseCsv(amount.csv);
    expect(rows.find((row) => row[0] === "amount")).toEqual([
      "amount",
      "",
      "1000",
      "1000",
      "1000",
    ]);
    expect(rows.filter((row) => row[0] !== "amount")).toEqual(
      baseRows().filter((row) => row[0] !== "amount"),
    );
    // Coverage credit goes to every glossary param in the table.
    expect(amount.params).toEqual(["_flag", "mode", "amount"]);
  });

  test("labels and seeds are stable and filename-safe (resume depends on them)", async () => {
    const opts = {
      bases: [base],
      spec,
      counts: noCounts(),
      compile: acceptAll,
    };
    const a = await sweepCandidates(opts);
    const b = await sweepCandidates(opts);
    expect(a.candidates.map((c) => [c.label, c.genSeed])).toEqual(
      b.candidates.map((c) => [c.label, c.genSeed]),
    );
    for (const c of a.candidates)
      expect(c.label).toMatch(/^sweep-[A-Za-z0-9._=-]+$/);
    expect(a.candidates[0].label).toBe("sweep-_flag=FALSE");
    expect(a.candidates[0].genSeed).toBe(stableHash("_flag=FALSE"));
  });

  test("valuesPerParam and limit bound the sweep", async () => {
    const r = await sweepCandidates({
      bases: [base],
      spec,
      counts: noCounts(),
      compile: acceptAll,
      valuesPerParam: 1,
      limit: 2,
    });
    expect(tags(r.candidates)).toEqual(["_flag=FALSE", "unusedByText=TRUE"]);
  });

  test("already-swept (param, value) pairs are skipped; swept params sort last", async () => {
    const r = await sweepCandidates({
      bases: [base],
      spec,
      counts: new Map([["_flag", 3]]),
      compile: acceptAll,
      include: readByText,
      done: new Set(["sweep-amount=1000"]),
    });
    expect(tags(r.candidates)).toEqual(["amount=0", "_flag=FALSE"]);
  });

  test("with several bases, the first base that compiles wins", async () => {
    const letter = { name: "letter.csv", csv: toCsv(baseRows()) };
    const sound = {
      name: "sound.csv",
      csv: toCsv([
        ...baseRows(),
        ["targetKind", "", "sound", "sound", "sound"],
      ]),
    };
    const compile = async (csv: string): Promise<CompileOutcome> =>
      parseCsv(csv).some((r) => r[0] === "targetKind")
        ? { outcome: "accepted", errors: [] }
        : { outcome: "rejected", errors: ["targetKind must be sound"] };
    const r = await sweepCandidates({
      bases: [letter, sound],
      spec,
      counts: new Map([
        ["_flag", 9],
        ["amount", 9],
      ]),
      compile,
      valuesPerParam: 1,
      limit: 1,
    });
    expect(tags(r.candidates)).toEqual(["unusedByText=TRUE"]);
    expect(r.candidates[0].base).toBe("sound.csv");
  });

  test("a value every base rejects is reported with the compiler's reason", async () => {
    const compile = async (csv: string): Promise<CompileOutcome> =>
      /_flag,FALSE/.test(csv)
        ? { outcome: "rejected", errors: ["flag cannot be FALSE here"] }
        : { outcome: "accepted", errors: [] };
    const r = await sweepCandidates({
      bases: [base],
      spec,
      counts: noCounts(),
      compile,
      include: (p) => p.name === "_flag",
    });
    expect(r.candidates).toEqual([]);
    expect(r.rejected).toEqual([
      {
        label: "sweep-_flag=FALSE",
        param: "_flag",
        value: "FALSE",
        csv: expect.stringContaining("_flag,FALSE"),
        errors: ["flag cannot be FALSE here"],
        crashed: false,
      },
    ]);
    // What the compiler saw, for a repro: the base plus the one change.
    expect(r.rejected[0].csv).toBe(
      toCsv(setParam(baseRows(), "_flag", "FALSE", "global")),
    );
  });

  test("a compiler crash is reported as such, never thrown", async () => {
    const compile = async (): Promise<CompileOutcome> => ({
      outcome: "crashed",
      errors: ["TypeError: boom"],
    });
    const r = await sweepCandidates({
      bases: [base],
      spec,
      counts: noCounts(),
      compile,
      include: (p) => p.name === "_flag",
    });
    expect(r.candidates).toEqual([]);
    expect(r.rejected[0]).toMatchObject({ param: "_flag", crashed: true });
  });
});

describe("runtimeReadParams", () => {
  const root = join(tmpdir(), `fz-sweep-${process.pid}`);
  beforeAll(() => {
    mkdirSync(join(root, "components", "nested"), { recursive: true });
    writeFileSync(
      join(root, "components", "a.js"),
      `reader.read("fooParam"); read('barParam', x); \`\${baz}Param\`;`,
    );
    writeFileSync(
      join(root, "components", "nested", "b.ts"),
      `const k = "quxParam";`,
    );
    writeFileSync(
      join(root, "components", "a.test.ts"),
      `const nope = "testOnlyParam";`,
    );
    writeFileSync(join(root, "threshold.js"), `reader.read("rootParam");`);
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  test("collects string-literal parameter names from components/ and threshold.js", () => {
    const read = runtimeReadParams(root);
    expect(read.has("fooParam")).toBe(true);
    expect(read.has("barParam")).toBe(true);
    expect(read.has("quxParam")).toBe(true);
    expect(read.has("rootParam")).toBe(true);
    expect(read.has("testOnlyParam")).toBe(false);
    expect(read.has("missingParam")).toBe(false);
  });
});
