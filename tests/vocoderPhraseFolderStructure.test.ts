/**
 * Compile-time validation of vocoderPhrase sound folders.
 *
 * Glossary targetKind=vocoderPhrase: targetSoundFolder and maskerSoundFolder
 * each contain a hierarchy of talker folders; each talker holds the phrase
 * word files and word-category subfolders, every word with .hi and .lo WAV or
 * AAC audio files. Without this validation a zip with no talkers or a talker
 * missing a phrase word or category compiles and then crashes/plays a partial
 * stimulus at runtime.
 *
 * @jest-environment node
 */
import JSZip from "jszip";
import * as fs from "fs";
import * as path from "path";
import { describe, it, expect, beforeAll } from "@jest/globals";
import { loadGlossaryForTests } from "./helpers/glossary";
import {
  folderStructureCheck,
  folderStructureCheckVocoderPhrase,
} from "../preprocess/folderStructureCheck";
import { getFolderNames } from "../preprocess/utils";

beforeAll(async () => {
  await loadGlossaryForTests();
});

const TARGET_WORDS = ["Ready", "Baron", "GoTo", "Now"];
const TARGET_CATEGORIES = {
  Color: ["Blue", "Green"],
  Number: ["One", "Two"],
};
const MASKER_WORDS = ["Ready", "GoTo", "Now"];
const MASKER_CATEGORIES = {
  CallSign: ["Alpha", "Bravo"],
  Color: ["Blue", "Green"],
  Number: ["One", "Two"],
};

interface ZipSpec {
  talkers?: string[];
  words?: string[];
  categories?: Record<string, string[]>;
  omit?: string[];
  root?: string;
}

const makeVocoderZip = async ({
  talkers = ["Talker11", "Talker14"],
  words = TARGET_WORDS,
  categories = TARGET_CATEGORIES,
  omit = [],
  root = "VocodedWord",
}: ZipSpec = {}): Promise<string> => {
  const zip = new JSZip();
  const base = `${root}/`;
  for (const talker of talkers) {
    for (const w of words) {
      if (omit.includes(w)) continue;
      for (const f of ["hi", "lo"]) {
        if (omit.includes(`${w}.${f}`)) continue;
        zip.file(`${base}${talker}/${w}.${f}.wav`, "audio");
      }
    }
    for (const [cat, catWords] of Object.entries(categories)) {
      if (omit.includes(cat)) continue;
      for (const cw of catWords) {
        for (const f of ["hi", "lo"]) {
          if (omit.includes(`${cat}/${cw}.${f}`)) continue;
          zip.file(`${base}${talker}/${cat}/${cw}.${f}.wav`, "audio");
        }
      }
    }
  }
  return zip.generateAsync({ type: "base64" });
};

const folderFor = (
  file: string,
  parameter: "targetSoundFolder" | "maskerSoundFolder" = "targetSoundFolder",
) => ({
  folderName: "VocodedWord",
  name: { name: "VocodedWord", targetKind: "vocoderPhrase" },
  file,
  targetKind: "vocoderPhrase",
  parameter,
  phrase: "",
});

describe("folderStructureCheckVocoderPhrase — phrase content", () => {
  it("accepts a complete target folder", async () => {
    const file = await makeVocoderZip();
    const errors = await folderStructureCheckVocoderPhrase(
      folderFor(file, "targetSoundFolder"),
    );
    expect(errors).toEqual([]);
  });

  it("accepts the shipped VocodedWord.zip as both target and masker", async () => {
    const file = fs
      .readFileSync(
        path.resolve(__dirname, "../examples/folders/VocodedWord.zip"),
      )
      .toString("base64");
    expect(
      await folderStructureCheckVocoderPhrase(
        folderFor(file, "targetSoundFolder"),
      ),
    ).toEqual([]);
    expect(
      await folderStructureCheckVocoderPhrase(
        folderFor(file, "maskerSoundFolder"),
      ),
    ).toEqual([]);
  });

  it("accepts a complete masker folder", async () => {
    const file = await makeVocoderZip({
      words: MASKER_WORDS,
      categories: MASKER_CATEGORIES,
    });
    const errors = await folderStructureCheckVocoderPhrase(
      folderFor(file, "maskerSoundFolder"),
    );
    expect(errors).toEqual([]);
  });

  it("ignores macOS __MACOSX metadata entries", async () => {
    const base = await makeVocoderZip();
    const zip = new JSZip();
    const loaded = await zip.loadAsync(base, { base64: true });
    loaded.file("__MACOSX/VocodedWord/Talker11/._Ready.hi.wav", "meta");
    loaded.file("VocodedWord/Talker11/Color/._Blue.hi.wav", "meta");
    const withMeta = await loaded.generateAsync({ type: "base64" });
    const errors = await folderStructureCheckVocoderPhrase(
      folderFor(withMeta, "targetSoundFolder"),
    );
    expect(errors).toEqual([]);
  });

  it("rejects a zip with no usable talkers", async () => {
    // Only depth-3 and depth-4 entries (top folder / talker / ...) are usable;
    // the runtime ignores a zip whose audio files sit at the root or one level
    // deep, so the compiler must reject those shapes too.
    const flat = new JSZip();
    flat.file("Ready.hi.wav", "audio");
    flat.file("Talker11/Ready.hi.wav", "audio");
    const badZips = [
      await new JSZip().generateAsync({ type: "base64" }),
      await flat.generateAsync({ type: "base64" }),
    ];
    for (const bad of badZips) {
      const errors = await folderStructureCheckVocoderPhrase(
        folderFor(bad, "targetSoundFolder"),
      );
      expect(errors).toHaveLength(1);
      expect(errors[0].parameters).toContain("targetSoundFolder");
      expect(errors[0].name).toMatch(/Invalid vocoder sound folder structure/i);
    }
  });

  it("rejects a target talker missing a required word", async () => {
    const file = await makeVocoderZip({ omit: ["Ready"] });
    const errors = await folderStructureCheckVocoderPhrase(
      folderFor(file, "targetSoundFolder"),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0].parameters).toContain("targetSoundFolder");
    expect(errors[0].hint).toContain("Ready");
    expect(errors[0].hint).toContain("Talker11");
  });

  it("rejects a target talker missing a required word category", async () => {
    const file = await makeVocoderZip({ omit: ["Color"] });
    const errors = await folderStructureCheckVocoderPhrase(
      folderFor(file, "targetSoundFolder"),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0].hint).toContain("Color");
  });

  it("rejects a category word missing its .lo audio file", async () => {
    const file = await makeVocoderZip({ omit: ["Color/Blue.lo"] });
    const errors = await folderStructureCheckVocoderPhrase(
      folderFor(file, "targetSoundFolder"),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0].hint).toContain("Color/Blue");
    expect(errors[0].hint).toContain(".lo");
  });

  it("validates the masker phrase (CallSign) for maskerSoundFolder", async () => {
    const file = await makeVocoderZip({
      words: MASKER_WORDS,
      categories: MASKER_CATEGORIES,
      omit: ["CallSign"],
    });
    const errors = await folderStructureCheckVocoderPhrase(
      folderFor(file, "maskerSoundFolder"),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0].parameters).toContain("maskerSoundFolder");
    expect(errors[0].hint).toContain("CallSign");
  });

  it("escapes untrusted category word names in alert hints", async () => {
    const file = await makeVocoderZip({
      categories: {
        Color: ["Blue", "<b>Bad"],
        Number: TARGET_CATEGORIES.Number,
      },
      omit: ["Color/<b>Bad.lo"],
    });
    const errors = await folderStructureCheckVocoderPhrase(
      folderFor(file, "targetSoundFolder"),
    );
    expect(errors).toHaveLength(1);
    expect(errors[0].hint).not.toContain("<b>Bad");
    expect(errors[0].hint).toContain("&lt;b&gt;Bad");
  });

  it("is reached through folderStructureCheck for targetKind=vocoderPhrase", async () => {
    const file = await makeVocoderZip({ omit: ["Baron"] });
    const errors = await folderStructureCheck([
      folderFor(file, "targetSoundFolder"),
    ]);
    expect(errors).toHaveLength(1);
    expect(errors[0].name).toMatch(/vocoder/i);
  });
});

describe("getFolderNames — vocoderPhrase folders", () => {
  it("includes vocoderPhrase when both target and masker folder rows exist", () => {
    const parsed = {
      data: [
        ["block", "", "1", "1"],
        ["targetKind", "", "vocoderPhrase", "sound"],
        ["targetTask", "", "identify", "identify"],
        ["targetSoundFolder", "", "targetZip", "soundTarget"],
        ["maskerSoundFolder", "", "maskerZip", "soundMasker"],
      ],
    };
    const result = getFolderNames(parsed);
    expect(result.folderAndTargetKindObjectList).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          targetKind: "vocoderPhrase",
          targetSoundFolder: "targetZip",
          maskerSoundFolder: "maskerZip",
        }),
        expect.objectContaining({
          targetKind: "sound",
          targetSoundFolder: "soundTarget",
          maskerSoundFolder: "soundMasker",
        }),
      ]),
    );
  });
});
