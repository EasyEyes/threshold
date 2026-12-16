/**
 * Every tracked sim table must compile against the glossary.
 *
 * The sim e2e suites build a table only when its build is missing or stale,
 * so a table that no longer compiles keeps passing on an old cached build —
 * until a fresh checkout, where the suite fails at build. That is how five
 * recalibration tables carried an obsolete parameter for months.
 */
import { execFileSync } from "child_process";
import { existsSync, readdirSync } from "fs";
import { join } from "path";
import { compileOne, initCompiler } from "../../../server/fuzz/tier1";
import { loadGlossaryForTests } from "../../helpers/glossary";

const REPO = join(__dirname, "..", "..", "..");
const EXAMPLES = join(REPO, "examples");

/** Tracked tables KNOWN not to compile against the live glossary. Each needs
 * a glossary change (the runtime already supports the value); remove the
 * entry once the glossary lists it. */
const KNOWN_NON_COMPILING = new Map([
  // fontPreRender=auto: implemented (components/letter.js, fontPreRenderAuto.ts),
  // not yet a glossary category.
  ["letter-tracking-thrash-auto-sim.csv", /fontPreRender/],
]);

const COMPILE_TEST_TIMEOUT_MS = 30_000;

const trackedSimTables = (): string[] => {
  try {
    return execFileSync("git", ["ls-files", "tests/sim/assets"], {
      cwd: REPO,
      encoding: "utf8",
    })
      .split("\n")
      .filter((f) => f.endsWith(".csv"))
      .map((f) => join(REPO, f));
  } catch {
    return readdirSync(join(REPO, "tests", "sim", "assets"))
      .filter((f) => f.endsWith(".csv"))
      .map((f) => join(REPO, "tests", "sim", "assets", f));
  }
};

beforeAll(async () => {
  // Prefer the build cache the fuzzer and `npm run examples` use.
  if (existsSync(join(EXAMPLES, ".cache", "glossary.json")))
    initCompiler(EXAMPLES);
  else await loadGlossaryForTests();
});

const tables = trackedSimTables();
if (tables.length === 0) throw new Error("no tracked sim tables found");

describe.each(tables.map((file) => [file.replace(REPO + "/", ""), file]))(
  "tracked sim table %s compiles",
  (_label, file) => {
    const known = KNOWN_NON_COMPILING.get(file.replace(/.*\//, ""));
    if (known) {
      test(
        "still does not compile, for the known reason only",
        async () => {
          const out = await compileOne(file, EXAMPLES);
          expect(out.outcome).not.toBe("accepted");
          expect(out.errors.join("\n")).toMatch(known);
        },
        COMPILE_TEST_TIMEOUT_MS,
      );
      return;
    }
    test(
      "is accepted by the compiler",
      async () => {
        const out = await compileOne(file, EXAMPLES);
        expect({ outcome: out.outcome, errors: out.errors }).toEqual({
          outcome: "accepted",
          errors: [],
        });
      },
      COMPILE_TEST_TIMEOUT_MS,
    );
  },
);
