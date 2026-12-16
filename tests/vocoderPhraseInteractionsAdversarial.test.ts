/**
 * Adversarial review: cross-folder requirements of vocoderPhrase that a
 * per-folder check misses.
 *
 *  1. Glossary: target and masker are "randomly assigned different talkers
 *     (never equal)". If both zips contain only the same single talker, the
 *     runtime masker-talker retry loop never terminates.
 *  2. Glossary: each word category has "several word files", and target/masker
 *     draws from a category must differ. If both zips have a category with
 *     only one word (the same word), the runtime category retry loop never
 *     terminates.
 *
 * Both tables currently compile with no error.
 *
 * @jest-environment node
 */
import JSZip from "jszip";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { describe, it, expect, beforeAll, afterAll } from "@jest/globals";
import { loadGlossaryForTests } from "./helpers/glossary";
import { loadPhrasesForTests } from "./helpers/phrases";
import { localCompileTestOptions } from "./helpers/localCompile";
import { compileExperimentTableLocally } from "../examples/localCompile";
import { buildArchiveResources } from "../preprocess/archiveResources";

const EXAMPLES = path.resolve(__dirname, "../examples");
let tmpRoot: string;
let tablePath: string;

interface ZipSpec {
  talkers: string[];
  words: string[];
  categories: Record<string, string[]>;
}

const makeZip = async ({
  talkers,
  words,
  categories,
}: ZipSpec): Promise<string> => {
  const zip = new JSZip();
  for (const talker of talkers) {
    for (const w of words)
      for (const f of ["hi", "lo"])
        zip.file(`VocodedWord/${talker}/${w}.${f}.wav`, "audio");
    for (const [cat, catWords] of Object.entries(categories))
      for (const cw of catWords)
        for (const f of ["hi", "lo"])
          zip.file(`VocodedWord/${talker}/${cat}/${cw}.${f}.wav`, "audio");
  }
  return zip.generateAsync({ type: "base64" });
};

const TARGET = {
  words: ["Ready", "Baron", "GoTo", "Now"],
  categories: { Color: ["Blue", "Green"], Number: ["One", "Two"] },
};
const MASKER = {
  words: ["Ready", "GoTo", "Now"],
  categories: {
    CallSign: ["Alpha", "Bravo"],
    Color: ["Blue", "Green"],
    Number: ["One", "Two"],
  },
};

const writeZip = (name: string, zipBase64: string) => {
  fs.writeFileSync(
    path.join(tmpRoot, "folders", `${name}.zip`),
    Buffer.from(zipBase64, "base64"),
  );
};

const compile = () =>
  compileExperimentTableLocally(
    tablePath,
    localCompileTestOptions({ resourcesRoot: tmpRoot }),
  );

beforeAll(async () => {
  await loadGlossaryForTests();
  await loadPhrasesForTests();
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "vocoder-adversarial-"));
  for (const dir of [
    "fonts",
    "forms",
    "texts",
    "images",
    "code",
    "impulseResponses",
    "frequencyResponses",
    "targetSoundLists",
    "phrases",
  ]) {
    const src = path.join(EXAMPLES, dir);
    if (fs.existsSync(src)) fs.symlinkSync(src, path.join(tmpRoot, dir), "dir");
  }
  fs.mkdirSync(path.join(tmpRoot, "folders"));
  tablePath = path.join(tmpRoot, "vocoder.csv");
  fs.writeFileSync(
    tablePath,
    `_about,vocoder interaction test,
_authors,Test
block,,1
conditionName,,vocoder
conditionTrials,,1
maskerSoundFolder,,Masker
targetKind,,vocoderPhrase
targetSoundFolder,,Target
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
  );
});

afterAll(() => {
  if (tmpRoot) fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe("vocoderPhrase cross-folder compile checks", () => {
  it("rejects target and masker folders sharing only one talker", async () => {
    writeZip("Target", await makeZip({ talkers: ["Talker11"], ...TARGET }));
    writeZip("Masker", await makeZip({ talkers: ["Talker11"], ...MASKER }));
    const result = await compile();
    const error = result.blockingErrors.find((e) =>
      /talker/i.test(e.name + e.message + e.hint),
    );
    expect(error).toBeDefined();
    expect(error!.hint).toContain("Talker11");
    expect(error!.hint).toMatch(/Add another talker to .*Masker/i);
    expect(error!.hint).not.toContain(
      '</code> or <code class="alert-value">Target</code>',
    );
  });

  it("still validates folder content when the table has a warning", async () => {
    writeZip(
      "Target",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: TARGET.words.filter((w) => w !== "Baron"),
        categories: TARGET.categories,
      }),
    );
    writeZip(
      "Masker",
      await makeZip({ talkers: ["Talker11", "Talker14"], ...MASKER }),
    );
    const warningTable = path.join(tmpRoot, "vocoder-warning.csv");
    fs.writeFileSync(
      warningTable,
      `_about,vocoder warning test,
_authors,Test
_screenFloat16Bool,TRUE,
_screenMeasurePrecision,test1Digit,
_screenMeasurePrecisionBackground,0.4,
block,,1
conditionName,,vocoder
conditionTrials,,1
maskerSoundFolder,,Masker
targetKind,,vocoderPhrase
targetSoundFolder,,Target
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
    );
    const result = await compileExperimentTableLocally(
      warningTable,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(result.warnings.length).toBeGreaterThan(0);
    const error = result.blockingErrors.find((e) => /vocoder/i.test(e.name));
    expect(error).toBeDefined();
    expect(error!.hint).toContain("Baron");
  });

  it("accepts single distinct talkers in target and masker folders", async () => {
    writeZip("Target", await makeZip({ talkers: ["Talker11"], ...TARGET }));
    writeZip("Masker", await makeZip({ talkers: ["Talker14"], ...MASKER }));
    const result = await compile();
    expect(
      result.blockingErrors.filter((e) => /vocoder/i.test(e.name)),
    ).toEqual([]);
  });

  it("validates paired talker constraints in archive compiles", async () => {
    const archiveZip = new JSZip();
    archiveZip.file(
      "Target.zip",
      Buffer.from(
        await makeZip({ talkers: ["Talker11"], ...TARGET }),
        "base64",
      ),
    );
    archiveZip.file(
      "Masker.zip",
      Buffer.from(
        await makeZip({ talkers: ["Talker11"], ...MASKER }),
        "base64",
      ),
    );
    const archiveFile = new File(
      [await archiveZip.generateAsync({ type: "arraybuffer" })],
      "study.export.zip",
    );
    const { localFetchers } = await buildArchiveResources(archiveFile);
    const condition = {
      targetKind: "vocoderPhrase",
      targetTask: "identify",
      targetSoundFolder: "Target",
      maskerSoundFolder: "Masker",
      targetSoundPhrase: "",
      maskerSoundPhrase: "",
    };
    const { errors } = await localFetchers.getFolderStructureFiles(
      [
        {
          parameter: "targetSoundFolder" as const,
          folderName: "Target",
          targetKind: "vocoderPhrase",
          phrase: "",
        },
        {
          parameter: "maskerSoundFolder" as const,
          folderName: "Masker",
          targetKind: "vocoderPhrase",
          phrase: "",
        },
      ],
      [condition],
    );
    expect(
      errors.some((e: any) => /talker/i.test(e.name + e.message + e.hint)),
    ).toBe(true);
  });

  it("accepts distinct single-word categories in target and masker", async () => {
    writeZip(
      "Target",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: TARGET.words,
        categories: {
          Color: ["Blue"],
          Number: TARGET.categories.Number,
        },
      }),
    );
    writeZip(
      "Masker",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: MASKER.words,
        categories: {
          CallSign: MASKER.categories.CallSign,
          Color: ["Green"],
          Number: MASKER.categories.Number,
        },
      }),
    );
    const result = await compile();
    expect(
      result.blockingErrors.filter((e) => /vocoder/i.test(e.name)),
    ).toEqual([]);
  });

  it("checks resources referenced by a shadowed duplicate folder row", async () => {
    writeZip(
      "Target",
      await makeZip({ talkers: ["Talker11", "Talker14"], ...TARGET }),
    );
    writeZip(
      "Masker",
      await makeZip({ talkers: ["Talker11", "Talker14"], ...MASKER }),
    );
    const dupTable = path.join(tmpRoot, "vocoder-dup-folder.csv");
    fs.writeFileSync(
      dupTable,
      `_about,vocoder duplicate folder test,
_authors,Test
block,,1
conditionName,,vocoder
conditionTrials,,1
maskerSoundFolder,,Masker
targetKind,,vocoderPhrase
targetSoundFolder,,MissingZip
targetSoundFolder,,Target
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
    );
    const result = await compileExperimentTableLocally(
      dupTable,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(
      result.blockingErrors.some((e) =>
        /MissingZip/.test(e.name + e.message + e.hint),
      ),
    ).toBe(true);
  });

  it("checks the content of a shadowed duplicate folder row", async () => {
    writeZip(
      "Target",
      await makeZip({ talkers: ["Talker11", "Talker14"], ...TARGET }),
    );
    writeZip(
      "Masker",
      await makeZip({ talkers: ["Talker11", "Talker14"], ...MASKER }),
    );
    writeZip(
      "BadZip",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: TARGET.words.filter((w) => w !== "Baron"),
        categories: TARGET.categories,
      }),
    );
    const dupTable = path.join(tmpRoot, "vocoder-dup-content.csv");
    fs.writeFileSync(
      dupTable,
      `_about,vocoder duplicate content test,
_authors,Test
block,,1
conditionName,,vocoder
conditionTrials,,1
maskerSoundFolder,,Masker
targetKind,,vocoderPhrase
targetSoundFolder,,BadZip
targetSoundFolder,,Target
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
    );
    const result = await compileExperimentTableLocally(
      dupTable,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(
      result.blockingErrors.some(
        (e) =>
          /vocoder/i.test(e.name) &&
          /BadZip/.test(e.name + e.message + e.hint) &&
          /Baron/.test(e.hint),
      ),
    ).toBe(true);
  });

  it("accepts a prototype-key word name inside a separate category namespace", async () => {
    writeZip(
      "Target",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: TARGET.words,
        categories: {
          Color: ["Blue", "Green", "__proto__"],
          Number: TARGET.categories.Number,
        },
      }),
    );
    writeZip(
      "Masker",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        ...MASKER,
      }),
    );
    const nestedReservedTable = path.join(
      tmpRoot,
      "vocoder-nested-reserved-word.csv",
    );
    fs.writeFileSync(
      nestedReservedTable,
      `_about,vocoder nested reserved word test,
_authors,Test
block,,1
conditionName,,vocoder
conditionTrials,,1
maskerSoundFolder,,Masker
targetKind,,vocoderPhrase
targetSoundFolder,,Target
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
    );
    const result = await compileExperimentTableLocally(
      nestedReservedTable,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(
      result.blockingErrors.filter((e) => /vocoder/i.test(e.name)),
    ).toEqual([]);
  });

  it("accepts a prototype-key category name", async () => {
    writeZip(
      "Target",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: ["Ready"],
        categories: { ["__proto__"]: ["Blue", "Green"] },
      }),
    );
    writeZip(
      "Masker",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: ["Ready"],
        categories: { CallSign: ["Alpha", "Bravo"] },
      }),
    );
    const protoTable = path.join(tmpRoot, "vocoder-proto-category.csv");
    fs.writeFileSync(
      protoTable,
      `_about,vocoder proto category test,
_authors,Test
block,,1
conditionName,,vocoder
conditionTrials,,1
maskerSoundFolder,,Masker
maskerSoundPhrase,,Ready #CallSign
targetKind,,vocoderPhrase
targetSoundFolder,,Target
targetSoundPhrase,,Ready #__proto__
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
    );
    const result = await compileExperimentTableLocally(
      protoTable,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(
      result.blockingErrors.filter((e) => /vocoder/i.test(e.name)),
    ).toEqual([]);
  });

  it("validates masker folder content even when targetSoundFolder is missing", async () => {
    writeZip(
      "Masker",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: MASKER.words,
        categories: {
          Color: MASKER.categories.Color,
          Number: MASKER.categories.Number,
        },
      }),
    );
    const missingTargetTable = path.join(tmpRoot, "vocoder-missing-target.csv");
    fs.writeFileSync(
      missingTargetTable,
      `_about,vocoder missing target folder test,
_authors,Test
block,,1
conditionName,,vocoder
conditionTrials,,1
maskerSoundFolder,,Masker
targetKind,,vocoderPhrase
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
    );
    const result = await compileExperimentTableLocally(
      missingTargetTable,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(
      result.blockingErrors.some((e) =>
        /CallSign/.test(e.name + e.message + e.hint),
      ),
    ).toBe(true);
  });

  it("rejects a phrase with the same #Category twice", async () => {
    writeZip(
      "Target",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: ["Ready"],
        categories: { Color: ["Blue", "Green"] },
      }),
    );
    writeZip(
      "Masker",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: ["Ready"],
        categories: { Color: ["Blue", "Green"] },
      }),
    );
    const dupCategoryTable = path.join(tmpRoot, "vocoder-dup-category.csv");
    fs.writeFileSync(
      dupCategoryTable,
      `_about,vocoder duplicate category phrase test,
_authors,Test
block,,1
conditionName,,vocoder
conditionTrials,,1
maskerSoundFolder,,Masker
maskerSoundPhrase,,Ready #Color
targetKind,,vocoderPhrase
targetSoundFolder,,Target
targetSoundPhrase,,Ready #Color #Color
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
    );
    const result = await compileExperimentTableLocally(
      dupCategoryTable,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(
      result.blockingErrors.some((e) =>
        /duplicat|repeat|twice/i.test(e.name + e.message + e.hint),
      ),
    ).toBe(true);
  });

  it("checks folders against a shadowed duplicate phrase row", async () => {
    writeZip(
      "Target",
      await makeZip({ talkers: ["Talker11", "Talker14"], ...TARGET }),
    );
    writeZip(
      "Masker",
      await makeZip({ talkers: ["Talker11", "Talker14"], ...MASKER }),
    );
    const dupPhraseTable = path.join(tmpRoot, "vocoder-dup-phrase.csv");
    fs.writeFileSync(
      dupPhraseTable,
      `_about,vocoder duplicate phrase test,
_authors,Test
block,,1
conditionName,,vocoder
conditionTrials,,1
maskerSoundFolder,,Masker
targetKind,,vocoderPhrase
targetSoundFolder,,Target
targetSoundPhrase,,Ready Baron GoTo MissingWord #Color #Number Now
targetSoundPhrase,,Ready Baron GoTo #Color #Number Now
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
    );
    const result = await compileExperimentTableLocally(
      dupPhraseTable,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(
      result.blockingErrors.some((e) =>
        /MissingWord/.test(e.name + e.message + e.hint),
      ),
    ).toBe(true);
  });

  it("accepts a loose folder word and category with the same name", async () => {
    writeZip(
      "Target",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: ["Ready", "Baron", "GoTo", "Now", "Color"],
        categories: {
          Color: ["Blue", "Green"],
          Number: ["One", "Two"],
        },
      }),
    );
    writeZip(
      "Masker",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: ["Ready", "GoTo", "Now"],
        categories: {
          CallSign: ["Alpha", "Bravo"],
          Color: ["Blue", "Green"],
          Number: ["One", "Two"],
        },
      }),
    );
    const folderCollisionTable = path.join(
      tmpRoot,
      "vocoder-folder-word-category-collision.csv",
    );
    fs.writeFileSync(
      folderCollisionTable,
      `_about,vocoder folder word category collision test,
_authors,Test
block,,1
conditionName,,vocoder
conditionTrials,,1
maskerSoundFolder,,Masker
targetKind,,vocoderPhrase
targetSoundFolder,,Target
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
    );
    const result = await compileExperimentTableLocally(
      folderCollisionTable,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(
      result.blockingErrors.filter((e) => /vocoder/i.test(e.name)),
    ).toEqual([]);
  });

  it("accepts a phrase word and category with the same name", async () => {
    writeZip(
      "Target",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: ["Ready", "Color"],
        categories: { Color: ["Blue", "Green"] },
      }),
    );
    writeZip(
      "Masker",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: ["Ready", "GoTo", "Now"],
        categories: {},
      }),
    );
    const collisionTable = path.join(
      tmpRoot,
      "vocoder-word-category-collision.csv",
    );
    fs.writeFileSync(
      collisionTable,
      `_about,vocoder word category collision test,
_authors,Test
block,,1
conditionName,,vocoder
conditionTrials,,1
maskerSoundFolder,,Masker
maskerSoundPhrase,,Ready GoTo NowtargetKind,,vocoderPhrase
targetSoundFolder,,Target
targetSoundPhrase,,Ready Color #Color
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
    );
    const result = await compileExperimentTableLocally(
      collisionTable,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(
      result.blockingErrors.filter((e) => /vocoder/i.test(e.name)),
    ).toEqual([]);
  });

  it("rejects a targetSoundPhrase with no category response column", async () => {
    writeZip(
      "Target",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: ["Ready", "GoTo", "Now"],
        categories: {},
      }),
    );
    writeZip(
      "Masker",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: ["Ready", "GoTo", "Now"],
        categories: {},
      }),
    );
    const noCategoryTable = path.join(tmpRoot, "vocoder-no-category.csv");
    fs.writeFileSync(
      noCategoryTable,
      `_about,vocoder no category phrase test,
_authors,Test
block,,1
conditionName,,vocoder
conditionTrials,,1
maskerSoundFolder,,Masker
maskerSoundPhrase,,Ready GoTo Now
targetKind,,vocoderPhrase
targetSoundFolder,,Target
targetSoundPhrase,,Ready GoTo Now
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
    );
    const result = await compileExperimentTableLocally(
      noCategoryTable,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(
      result.blockingErrors.some((e) =>
        /targetSoundPhrase|category/i.test(e.name + e.message),
      ),
    ).toBe(true);
  });

  it("validates folders against custom targetSoundPhrase and maskerSoundPhrase", async () => {
    writeZip(
      "Target",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: ["Ready", "GoTo", "Now"],
        categories: { Color: ["Blue", "Green"] },
      }),
    );
    writeZip(
      "Masker",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: ["Ready", "GoTo", "Now"],
        categories: { CallSign: ["Alpha", "Bravo"] },
      }),
    );
    const customTable = path.join(tmpRoot, "vocoder-custom-phrase.csv");
    fs.writeFileSync(
      customTable,
      `_about,vocoder custom phrase test,
_authors,Test
block,,1
conditionName,,vocoder
conditionTrials,,1
maskerSoundFolder,,Masker
maskerSoundPhrase,,Ready #CallSign GoTo Now
targetKind,,vocoderPhrase
targetSoundFolder,,Target
targetSoundPhrase,,Ready GoTo #Color Now
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
    );
    const result = await compileExperimentTableLocally(
      customTable,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(
      result.blockingErrors.filter((e) => /vocoder/i.test(e.name)),
    ).toEqual([]);
  });

  it("reports a corrupt sound zip as an invalid folder structure error", async () => {
    fs.writeFileSync(
      path.join(tmpRoot, "folders", "BadSound.zip"),
      "not a zip",
    );
    const soundTable = path.join(tmpRoot, "sound-corrupt.csv");
    fs.writeFileSync(
      soundTable,
      `_about,sound corrupt test,
_authors,Test
block,,1
conditionName,,sound
conditionTrials,,1
targetKind,,sound
targetSoundFolder,,BadSound
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
    );
    const result = await compileExperimentTableLocally(
      soundTable,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(
      result.blockingErrors.some((e) =>
        /Invalid folder structure/i.test(e.name),
      ),
    ).toBe(true);
  });

  it("rejects a category whose only available word collides", async () => {
    writeZip(
      "Target",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: TARGET.words,
        categories: {
          Color: ["Blue"],
          Number: TARGET.categories.Number,
        },
      }),
    );
    writeZip(
      "Masker",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: MASKER.words,
        categories: {
          CallSign: MASKER.categories.CallSign,
          Color: ["Blue"],
          Number: MASKER.categories.Number,
        },
      }),
    );
    const result = await compile();
    const error = result.blockingErrors.find((e) =>
      /Color|category/i.test(e.name + e.message + e.hint),
    );
    expect(error).toBeDefined();
    expect(error!.hint).toContain("Blue");
    expect(error!.hint).toMatch(/Add another word to .*Masker/i);
    expect(error!.hint).not.toContain(
      '</code> or <code class="alert-value">Target</code>',
    );
  });

  it("accepts a singleton masker category when the target has a usable alternative", async () => {
    writeZip(
      "Target",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: TARGET.words,
        categories: {
          Color: ["Blue", "Green"],
          Number: TARGET.categories.Number,
        },
      }),
    );
    writeZip(
      "Masker",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: MASKER.words,
        categories: {
          CallSign: MASKER.categories.CallSign,
          Color: ["Blue"],
          Number: MASKER.categories.Number,
        },
      }),
    );
    const result = await compile();
    expect(
      result.blockingErrors.filter((e) => /vocoder/i.test(e.name)),
    ).toEqual([]);
  });

  it("rejects a masker category whose only word is an explicit target word", async () => {
    writeZip(
      "Target",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: TARGET.words,
        categories: TARGET.categories,
      }),
    );
    writeZip(
      "Masker",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: MASKER.words,
        categories: {
          ...MASKER.categories,
          CallSign: ["Baron"],
        },
      }),
    );
    const result = await compile();
    expect(
      result.blockingErrors.some(
        (e) =>
          /vocoder/i.test(e.name + e.message) &&
          /Baron|CallSign/.test(e.message + e.hint),
      ),
    ).toBe(true);
  });

  it("accepts Markdown formatting while using unformatted audio word names", async () => {
    writeZip("Target", await makeZip({ talkers: ["Talker11"], ...TARGET }));
    writeZip("Masker", await makeZip({ talkers: ["Talker14"], ...MASKER }));
    const markdownTable = path.join(tmpRoot, "vocoder-markdown-phrase.csv");
    fs.writeFileSync(
      markdownTable,
      `_about,vocoder Markdown phrase test,
_authors,Test
block,,1
conditionName,,vocoder
conditionTrials,,1
maskerSoundFolder,,Masker
targetKind,,vocoderPhrase
targetSoundFolder,,Target
targetSoundPhrase,,**Ready Baron GoTo #Color #Number Now**
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
    );
    const result = await compileExperimentTableLocally(
      markdownTable,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(
      result.blockingErrors.filter((e) => /vocoder/i.test(e.name)),
    ).toEqual([]);
  });

  it("rejects target and masker phrases with different numbers of words", async () => {
    writeZip(
      "Target",
      await makeZip({
        talkers: ["Talker11", "Talker14"],
        words: ["Ready"],
        categories: { Color: ["Blue", "Green"] },
      }),
    );
    writeZip(
      "Masker",
      await makeZip({ talkers: ["Talker11", "Talker14"], ...MASKER }),
    );
    const mismatchTable = path.join(tmpRoot, "vocoder-length-mismatch.csv");
    fs.writeFileSync(
      mismatchTable,
      `_about,vocoder phrase length test,
_authors,Test
block,,1
conditionName,,vocoder
conditionTrials,,1
maskerSoundFolder,,Masker
targetKind,,vocoderPhrase
targetSoundFolder,,Target
targetSoundPhrase,,Ready #Color
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
    );
    const result = await compileExperimentTableLocally(
      mismatchTable,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(
      result.blockingErrors.some((e) =>
        /length|number of words|same number/i.test(e.name + e.message + e.hint),
      ),
    ).toBe(true);
  });

  it("does not invent pair collisions between shadowed and effective folders", async () => {
    writeZip("BadTarget", await makeZip({ talkers: ["Talker11"], ...TARGET }));
    writeZip("GoodTarget", await makeZip({ talkers: ["Talker14"], ...TARGET }));
    writeZip("Masker", await makeZip({ talkers: ["Talker11"], ...MASKER }));
    const duplicateTable = path.join(tmpRoot, "vocoder-phantom-pair.csv");
    fs.writeFileSync(
      duplicateTable,
      `_about,vocoder phantom pair test,
_authors,Test
block,,1
conditionName,,vocoder
conditionTrials,,1
maskerSoundFolder,,Masker
targetKind,,vocoderPhrase
targetSoundFolder,,BadTarget
targetSoundFolder,,GoodTarget
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
    );
    const result = await compileExperimentTableLocally(
      duplicateTable,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(
      result.blockingErrors.some((e) => /no different talker/i.test(e.name)),
    ).toBe(false);
  });
});
