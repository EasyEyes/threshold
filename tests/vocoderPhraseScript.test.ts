/**
 * Shared vocoderPhrase zip-layout parser used by both compiler validation and
 * runtime loading.
 */
import { describe, it, expect } from "@jest/globals";
import {
  hasVocoderAudioExtension,
  parseVocoderZipEntry,
  resolveVocoderPhrase,
  resolveVocoderPhraseSpec,
  validateVocoderPhrase,
  vocoderPhraseCategories,
  VOCODER_TARGET_PHRASE,
} from "../components/vocoderPhraseScript";

describe("hasVocoderAudioExtension", () => {
  it("accepts wav and aac case-insensitively", () => {
    expect(hasVocoderAudioExtension("Ready.hi.wav")).toBe(true);
    expect(hasVocoderAudioExtension("Ready.lo.aac")).toBe(true);
    expect(hasVocoderAudioExtension("Ready.hi.WAV")).toBe(true);
    expect(hasVocoderAudioExtension("Ready.hi.mp3")).toBe(false);
    expect(hasVocoderAudioExtension("Ready")).toBe(false);
  });
});

describe("resolveVocoderPhrase", () => {
  it("falls back to the default phrase when empty or blank", () => {
    expect(resolveVocoderPhrase("", VOCODER_TARGET_PHRASE)).toEqual(
      VOCODER_TARGET_PHRASE,
    );
    expect(resolveVocoderPhrase("   ", VOCODER_TARGET_PHRASE)).toEqual(
      VOCODER_TARGET_PHRASE,
    );
  });

  it("keeps formatted display text separate from normalized audio words", () => {
    const phrase = resolveVocoderPhraseSpec(
      "**Ready Now** <span>GoTo</span> **#Color**",
      VOCODER_TARGET_PHRASE,
    );
    expect(phrase.words).toEqual(["Ready", "Now", "GoTo", "#Color"]);
    expect(phrase.display).toBe("**Ready Now** <span>GoTo</span> **{Color}**");
  });

  it("preserves literal underscore words and decodes entities for audio lookup", () => {
    const phrase = resolveVocoderPhraseSpec(
      "__proto__ Ready &amp; #__proto__",
      VOCODER_TARGET_PHRASE,
    );
    expect(phrase.words).toEqual(["__proto__", "Ready", "&", "#__proto__"]);
    expect(phrase.display).toBe(
      "\\_\\_proto\\_\\_ Ready &amp; {\\_\\_proto\\_\\_}",
    );
  });

  it("treats leading-underscore tokens as filenames, not emphasis", () => {
    const phrase = resolveVocoderPhraseSpec(
      "__Ready__ #Color",
      VOCODER_TARGET_PHRASE,
    );
    expect(phrase.words).toEqual(["__Ready__", "#Color"]);
    expect(phrase.display).toBe("\\_\\_Ready\\_\\_ {Color}");
  });
});

describe("validateVocoderPhrase", () => {
  it("reports no response category only when required", () => {
    expect(validateVocoderPhrase(["Ready", "GoTo"])).toEqual([
      { kind: "no-category" },
    ]);
    expect(
      validateVocoderPhrase(["Ready", "GoTo"], { requireCategory: false }),
    ).toEqual([]);
  });

  it("allows word/category name reuse and prototype keys in separate namespaces", () => {
    expect(validateVocoderPhrase(["Color", "#Color", "#__proto__"])).toEqual(
      [],
    );
  });

  it("reports duplicate categories", () => {
    expect(validateVocoderPhrase(["#Color", "#Color"])).toEqual([
      { kind: "duplicate-category", name: "Color" },
    ]);
  });

  it("reports a phrase with no audio words", () => {
    expect(validateVocoderPhrase([])).toEqual(
      expect.arrayContaining([{ kind: "empty-phrase" }]),
    );
  });
});

describe("parseVocoderZipEntry", () => {
  it("parses depth-3 words and depth-4 category words", () => {
    expect(
      parseVocoderZipEntry("VocodedWord/Talker11/Ready.hi.wav", false),
    ).toEqual({
      kind: "audio",
      talker: "Talker11",
      word: "Ready",
      frequency: "hi",
    });
    expect(
      parseVocoderZipEntry("VocodedWord/Talker11/Color/Blue.lo.aac", false),
    ).toEqual({
      kind: "audio",
      talker: "Talker11",
      category: "Color",
      word: "Blue",
      frequency: "lo",
    });
  });

  it("parses talker and category directories", () => {
    expect(parseVocoderZipEntry("VocodedWord/Talker11/", true)).toEqual({
      kind: "directory",
      talker: "Talker11",
    });
    expect(
      parseVocoderZipEntry("VocodedWord/Talker11/CallSign/", true),
    ).toEqual({
      kind: "directory",
      talker: "Talker11",
      category: "CallSign",
    });
  });

  it("ignores macOS metadata, non-audio files, and wrong depths", () => {
    for (const name of [
      "__MACOSX/VocodedWord/Talker11/._Ready.hi.wav",
      "VocodedWord/Talker11/Color/._Blue.hi.wav",
      "VocodedWord/Talker11/.DS_Store",
      "VocodedWord/Talker11/Ready.hi.mp3",
      "VocodedWord/Talker11/Color/Sub/Blue.hi.wav",
      "Ready.hi.wav",
      "VocodedWord/Talker11/Ready.hi.wav/",
    ]) {
      expect(parseVocoderZipEntry(name, false)).toBeNull();
    }
    expect(parseVocoderZipEntry("__MACOSX/", true)).toBeNull();
    expect(parseVocoderZipEntry("__MACOSX/VocodedWord/", true)).toBeNull();
    expect(parseVocoderZipEntry("VocodedWord/__MACOSX/", true)).toBeNull();
  });
});
