/**
 * End-to-end local compile test for vocoderPhrase folder-content validation:
 * a zip missing a phrase word must be a compile error, not a runtime crash.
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

const EXAMPLES = path.resolve(__dirname, "../examples");
let tmpRoot: string;
let tablePath: string;

const makeZip = async (
  omit: string[] = [],
  words = ["Ready", "Baron", "GoTo", "Now"],
  categories: Record<string, string[]> = {
    Color: ["Blue", "Green"],
    Number: ["One", "Two"],
  },
): Promise<string> => {
  const zip = new JSZip();
  for (const talker of ["Talker11", "Talker14"]) {
    for (const w of words) {
      if (omit.includes(w)) continue;
      for (const f of ["hi", "lo"])
        zip.file(`VocodedWord/${talker}/${w}.${f}.wav`, "audio");
    }
    for (const [cat, catWords] of Object.entries(categories)) {
      if (omit.includes(cat)) continue;
      for (const cw of catWords)
        for (const f of ["hi", "lo"])
          zip.file(`VocodedWord/${talker}/${cat}/${cw}.${f}.wav`, "audio");
    }
  }
  return zip.generateAsync({ type: "base64" });
};

beforeAll(async () => {
  await loadGlossaryForTests();
  await loadPhrasesForTests();
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "vocoder-compile-"));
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
  const targetZip = await makeZip();
  const maskerZip = await makeZip([], ["Ready", "GoTo", "Now"], {
    CallSign: ["Alpha", "Bravo"],
    Color: ["Blue", "Green"],
    Number: ["One", "Two"],
  });
  fs.writeFileSync(
    path.join(tmpRoot, "folders", "Target.zip"),
    Buffer.from(targetZip, "base64"),
  );
  fs.writeFileSync(
    path.join(tmpRoot, "folders", "Masker.zip"),
    Buffer.from(maskerZip, "base64"),
  );
  tablePath = path.join(tmpRoot, "vocoder.csv");
  fs.writeFileSync(
    tablePath,
    `_about,vocoder compile test,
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

const compile = () =>
  compileExperimentTableLocally(
    tablePath,
    localCompileTestOptions({ resourcesRoot: tmpRoot }),
  );

describe("local compile — vocoderPhrase folder content", () => {
  it("accepts a table with complete target and masker folders", async () => {
    const result = await compile();
    expect(
      result.blockingErrors.filter((e) => /vocoder/i.test(e.name)),
    ).toEqual([]);
  });

  it("rejects a target folder missing a phrase word", async () => {
    fs.writeFileSync(
      path.join(tmpRoot, "folders", "Target.zip"),
      Buffer.from(await makeZip(["Baron"]), "base64"),
    );
    try {
      const result = await compile();
      const error = result.blockingErrors.find((e) => /vocoder/i.test(e.name));
      expect(error).toBeDefined();
      expect(error!.hint).toContain("Baron");
    } finally {
      fs.writeFileSync(
        path.join(tmpRoot, "folders", "Target.zip"),
        Buffer.from(await makeZip(), "base64"),
      );
    }
  });
});
