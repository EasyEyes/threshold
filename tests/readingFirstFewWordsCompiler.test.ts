/**
 * Compile-time check that readingFirstFewWords occurs in readingCorpus.
 *
 * Glossary (readingFirstFewWords): "The EasyEyes compiler flags an error if a
 * nonempty string is not found in the corpus." Matching is exact, including
 * case and punctuation. Without the check the table compiles and the run
 * crashes at block start with an unhandled rejection:
 * "[READ] Cannot find readingFirstFewWords [...] in the given corpus".
 *
 * @jest-environment node
 */
import Papa from "papaparse";
import { describe, it, expect, beforeAll } from "@jest/globals";
import { loadGlossaryForTests } from "./helpers/glossary";
import { dataframeFromPapaParsed } from "../preprocess/utils";
import { checkReadingFirstFewWords } from "../preprocess/experimentFileChecks";

beforeAll(async () => {
  await loadGlossaryForTests();
});

const condition = (o: Record<string, string>) =>
  Object.entries(o)
    .map(([k, v]) => `${k},,${v}`)
    .join("\n");

const makeDf = (conditionColumns: string[]) =>
  dataframeFromPapaParsed(
    Papa.parse(`_about,test\nblock,1\n${conditionColumns.join("\n")}`, {
      skipEmptyLines: true,
    }),
  );

const STORY = "It was a dark and stormy night. The owl blinked.";

describe("checkReadingFirstFewWords — phrase must occur in corpus", () => {
  it("errors when readingFirstFewWords is not found in the corpus", () => {
    const df = makeDf([
      condition({
        targetKind: "reading",
        readingCorpus: "story.txt",
        readingFirstFewWords: "missing phrase",
      }),
    ]);
    const errors = checkReadingFirstFewWords(df, { "story.txt": STORY });
    expect(errors).toHaveLength(1);
    expect(errors[0].parameters).toEqual(
      expect.arrayContaining(["readingFirstFewWords", "readingCorpus"]),
    );
    expect(errors[0].hint).toContain("missing phrase");
    expect(errors[0].hint).toContain("story.txt");
  });

  it("passes when the exact phrase occurs in the corpus", () => {
    const df = makeDf([
      condition({
        targetKind: "reading",
        readingCorpus: "story.txt",
        readingFirstFewWords: "dark and stormy",
      }),
    ]);
    expect(checkReadingFirstFewWords(df, { "story.txt": STORY })).toEqual([]);
  });

  it("matches exactly: different case is not found", () => {
    const df = makeDf([
      condition({
        targetKind: "reading",
        readingCorpus: "story.txt",
        readingFirstFewWords: "DARK AND STORMY",
      }),
    ]);
    const errors = checkReadingFirstFewWords(df, { "story.txt": STORY });
    expect(errors).toHaveLength(1);
  });

  it("passes when readingFirstFewWords is empty (read from start)", () => {
    const df = makeDf([
      condition({
        targetKind: "reading",
        readingCorpus: "story.txt",
        readingFirstFewWords: "",
      }),
    ]);
    expect(checkReadingFirstFewWords(df, { "story.txt": STORY })).toEqual([]);
  });

  it("skips when the corpus content is unavailable", () => {
    const df = makeDf([
      condition({
        targetKind: "reading",
        readingCorpus: "story.txt",
        readingFirstFewWords: "nowhere",
      }),
    ]);
    expect(checkReadingFirstFewWords(df, {})).toEqual([]);
  });

  it("applies to rsvpReading too", () => {
    const df = makeDf([
      condition({
        targetKind: "rsvpReading",
        readingCorpus: "story.txt",
        readingFirstFewWords: "absent phrase",
      }),
    ]);
    const errors = checkReadingFirstFewWords(df, { "story.txt": STORY });
    expect(errors).toHaveLength(1);
  });

  it("ignores non-reading conditions", () => {
    const df = makeDf([
      condition({
        targetKind: "letter",
        readingCorpus: "story.txt",
        readingFirstFewWords: "absent phrase",
      }),
    ]);
    expect(checkReadingFirstFewWords(df, { "story.txt": STORY })).toEqual([]);
  });
});
