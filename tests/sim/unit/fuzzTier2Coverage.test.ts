import {
  describe,
  expect,
  jest,
  test,
  beforeEach,
  afterEach,
} from "@jest/globals";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { dirname, join } from "path";
import type { EventEnvelope } from "../../../server/diffEvents";

/**
 * @jest-environment node
 *
 * Tier-2 driver with simulate() mocked: exercises the run-twice + arbitration
 * bookkeeping without a browser.
 */
jest.mock("../../../server/simulate.ts", () => ({ simulate: jest.fn() }));

import { simulate } from "../../../server/simulate.ts";
import {
  buildTable,
  runTable,
  withBuiltTable,
} from "../../../server/fuzz/tier2.ts";

const mocked = simulate as jest.Mock;

const fakeRun = (tag: string, coverageFile: string | null) => ({
  status: "completed",
  port: 0,
  trialsCompleted: 3,
  trialsTotal: 3,
  responseStrategy: "typed" as const,
  consoleErrors: [],
  sweetAlertPopups: [],
  eePopupTitles: [],
  compatFactTexts: [],
  swalPopupTexts: [],
  instructionTexts: [],
  instructionFonts: {},
  warnings: [],
  csvFiles: {},
  sinkCalls: [],
  mediaPlays: [],
  loopTrail: [],
  soundOutputActions: [],
  videoPath: null,
  events: [
    {
      v: 1,
      seq: 1,
      ch: "logical",
      atMs: 1,
      e: { type: "trial.response", tag },
    } as unknown as EventEnvelope,
  ],
  coverageFile,
  coverage: {},
  seed: 1,
  durationMs: 1,
});

describe("fuzz tier2 — withBuiltTable (temp table + build + guaranteed cleanup)", () => {
  const NAME = "fuzz-TMP-424242-7";
  const CSV = "_about,x\nblock,,1\ntargetKind,,letter\n";
  const okBuild = () => ({ ok: true, log: "" });
  let repo: string;
  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), "fuzz-tier2-"));
    mkdirSync(join(repo, "examples", "tables"), { recursive: true });
    mkdirSync(join(repo, "examples", "generated"), { recursive: true });
  });
  afterEach(() => {
    rmSync(repo, { recursive: true, force: true });
  });
  const tablePath = () => join(repo, "examples", "tables", `${NAME}.csv`);

  test("the sim-injected table exists during the callback; table and build are gone after", async () => {
    let during: string | null = null;
    const r = await withBuiltTable(
      repo,
      NAME,
      CSV,
      async (built) => {
        during = readFileSync(tablePath(), "utf8");
        mkdirSync(join(repo, "examples", "generated", NAME));
        return built.ok;
      },
      { build: okBuild },
    );
    expect(r).toBe(true);
    // The observer-only sim cannot drive a human participant: TRUE is forced.
    expect(during).toContain("simulateParticipantBool");
    expect(during).toMatch(/simulateParticipantBool,,TRUE/);
    expect(existsSync(tablePath())).toBe(false);
    expect(existsSync(join(repo, "examples", "generated", NAME))).toBe(false);
  });

  test("cleanup still happens when the callback throws, and the error propagates", async () => {
    await expect(
      withBuiltTable(
        repo,
        NAME,
        CSV,
        async () => {
          mkdirSync(join(repo, "examples", "generated", NAME));
          throw new Error("boom");
        },
        { build: okBuild },
      ),
    ).rejects.toThrow("boom");
    expect(existsSync(tablePath())).toBe(false);
    expect(existsSync(join(repo, "examples", "generated", NAME))).toBe(false);
  });

  test("a failed build reaches the callback as ok:false instead of throwing", async () => {
    const r = await withBuiltTable(repo, NAME, CSV, async (built) => built.ok, {
      build: () => ({ ok: false, log: "compiler said no" }),
    });
    expect(r).toBe(false);
    expect(existsSync(tablePath())).toBe(false);
  });
});

describe("fuzz tier2 — raw coverage dumps (--coverage tier)", () => {
  test("ADVERSARIAL: every raw dump from every run is reported for deletion, not just run 1's", async () => {
    // Run 2 and the arbitration run each leave a ~3.5 MB istanbul dump in
    // EE_COVERAGE_DIR; the CLI deletes only outcome.coverageFile (run 1's).
    // A real --coverage batch left 2 orphaned dumps (7 MB) per finding.
    mocked
      .mockResolvedValueOnce(fakeRun("a", "/tmp/raw-1.json"))
      .mockResolvedValueOnce(fakeRun("b", "/tmp/raw-2.json"))
      .mockResolvedValueOnce(fakeRun("a", "/tmp/raw-3.json"));
    const out = await runTable("x", { seed: 1, coverageBool: true });
    expect(out.outcome).toBe("flake");
    expect(out.rawCoverageFiles).toEqual([
      "/tmp/raw-1.json",
      "/tmp/raw-2.json",
      "/tmp/raw-3.json",
    ]);
  });

  test("ADVERSARIAL: a run that produced no dump contributes no path", async () => {
    mocked
      .mockResolvedValueOnce(fakeRun("a", null))
      .mockResolvedValueOnce(fakeRun("a", null));
    const out = await runTable("x", { seed: 1, coverageBool: true });
    expect(out.outcome).toBe("completed");
    expect(out.rawCoverageFiles).toEqual([]);
  });
});

describe("fuzz tier2 — buildTable (ok means THIS build produced an experiment)", () => {
  let repo: string;
  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), "fz-build-"));
  });
  afterEach(() => rmSync(repo, { recursive: true, force: true }));
  const index = (name: string) =>
    join(repo, "examples", "generated", name, "index.html");
  /** `npm run example` exits 0 even when the compile fails. */
  const failingSpawn = () =>
    ({ status: 0, stdout: "Parameter is unrecognized", stderr: "" }) as never;

  test("ADVERSARIAL: a rebuild that fails is not masked by the previous build's output", () => {
    // ddmin rebuilds the SAME artifact name; a failed compile used to leave
    // the old experiment in place, so every shrunken table "reproduced".
    mkdirSync(dirname(index("fuzz-TMP-1")), { recursive: true });
    writeFileSync(index("fuzz-TMP-1"), "<html>old crashing experiment</html>");
    const build = buildTable(repo, "fuzz-TMP-1.csv", failingSpawn);
    expect(build.ok).toBe(false);
    // The stale experiment is gone too, so nothing can run it by mistake.
    expect(existsSync(index("fuzz-TMP-1"))).toBe(false);
  });

  test("a build whose output exists afterwards is ok", () => {
    const build = buildTable(repo, "fuzz-TMP-2.csv", (() => {
      mkdirSync(dirname(index("fuzz-TMP-2")), { recursive: true });
      writeFileSync(index("fuzz-TMP-2"), "<html></html>");
      return { status: 0, stdout: "", stderr: "" };
    }) as never);
    expect(build.ok).toBe(true);
  });
});
