import { marked } from "marked";
import { decodeHTML } from "entities";
import { AUDIO_EXTENSIONS, hasAudioExtension } from "./audioFile";

/** Shared vocoderPhrase scripts and sound-folder zip layout. */
export const VOCODER_TARGET_PHRASE =
  "Ready Baron GoTo #Color #Number Now".split(" ");
export const VOCODER_MASKER_PHRASE =
  "Ready #CallSign GoTo #Color #Number Now".split(" ");
export const VOCODER_TARGET_DISPLAY = "Ready Baron, go to {Color} {Number} now";

export interface VocoderPhraseSpec {
  /** Canonical sound-file words and #Category names. */
  words: string[];
  /** Markdown/HTML for the response screen, with {Category} placeholders. */
  display: string;
}

type InlineToken = {
  type: string;
  text?: string;
  tokens?: InlineToken[];
};

const inlineText = (tokens: InlineToken[]): string =>
  tokens
    .map((token) => {
      if (token.type === "html") return "";
      if (token.type === "br") return " ";
      if (token.tokens) return inlineText(token.tokens);
      const text = token.text ?? "";
      return token.type === "codespan" ? text : decodeHTML(text);
    })
    .join("");

const markdownPlainText = (text: string): string => {
  try {
    return inlineText(marked.Lexer.lexInline(text) as unknown as InlineToken[]);
  } catch {
    return text;
  }
};

/** Leading-underscore tokens are literal filenames, not emphasis. */
export const escapeVocoderMarkdownLiteral = (text: string): string =>
  text.replace(/_/g, "\\_");

const categoryPlaceholders = (display: string, words: string[]): string => {
  let result = display;
  for (const category of new Set(vocoderPhraseCategories(words)))
    if (category) {
      const escaped = escapeVocoderMarkdownLiteral(category);
      result = result.split(`#${escaped}`).join(`{${escaped}}`);
    }
  return result;
};

export const resolveVocoderPhraseSpec = (
  value: unknown,
  fallback: string[],
  fallbackDisplay?: string,
): VocoderPhraseSpec => {
  const text = value == null ? "" : String(value).trim();
  if (text === "")
    return {
      words: [...fallback],
      display:
        fallbackDisplay ?? categoryPlaceholders(fallback.join(" "), fallback),
    };
  const literalTokens: string[] = [];
  const protectedText = text
    .split(/(\s+)/)
    .map((part) => {
      if (!part.startsWith("#") && !part.startsWith("_")) return part;
      const marker = `EEINTERNALCATEGORYTOKEN${literalTokens.length}X`;
      literalTokens.push(part);
      return marker;
    })
    .join("");
  let plain = markdownPlainText(protectedText);
  literalTokens.forEach((raw, index) => {
    plain = plain.split(`EEINTERNALCATEGORYTOKEN${index}X`).join(raw);
  });
  plain = plain.trim();
  const words = plain === "" ? [] : plain.split(/\s+/);
  let display = text;
  for (const raw of literalTokens)
    display = display.split(raw).join(escapeVocoderMarkdownLiteral(raw));
  return { words, display: categoryPlaceholders(display, words) };
};

export const resolveVocoderPhrase = (
  value: unknown,
  fallback: string[],
): string[] => resolveVocoderPhraseSpec(value, fallback).words;

export const vocoderPhraseCategories = (phrase: string[]): string[] =>
  phrase
    .filter((entry) => entry.startsWith("#"))
    .map((entry) => entry.slice(1));

export type VocoderPhraseProblem =
  | { kind: "empty-phrase" }
  | { kind: "no-category" }
  | { kind: "empty-category" }
  | { kind: "duplicate-category"; name: string };

/** Phrase invariants independent of sound-folder contents. */
export const validateVocoderPhrase = (
  phrase: string[],
  { requireCategory = true }: { requireCategory?: boolean } = {},
): VocoderPhraseProblem[] => {
  const problems: VocoderPhraseProblem[] = [];
  const categoryList = vocoderPhraseCategories(phrase);
  if (phrase.length === 0) problems.push({ kind: "empty-phrase" });
  if (requireCategory && !categoryList.some((category) => category !== ""))
    problems.push({ kind: "no-category" });
  if (categoryList.some((category) => category === ""))
    problems.push({ kind: "empty-category" });

  const seenCategories = new Set<string>();
  const reportedDuplicates = new Set<string>();
  for (const category of categoryList) {
    if (!category) continue;
    if (seenCategories.has(category) && !reportedDuplicates.has(category)) {
      reportedDuplicates.add(category);
      problems.push({ kind: "duplicate-category", name: category });
    }
    seenCategories.add(category);
  }
  return problems;
};

export interface VocoderWordPair {
  target: string;
  masker: string;
}

/**
 * All legal spoken-word pairs at one phrase position. Explicit/explicit pairs
 * may match; whenever either side is a category they must differ.
 */
export const vocoderWordPairOptions = (
  targetToken: string,
  maskerToken: string,
  targetCategoryWords: string[],
  maskerCategoryWords: string[],
): VocoderWordPair[] => {
  const targetIsCategory = targetToken.startsWith("#");
  const maskerIsCategory = maskerToken.startsWith("#");
  const targetWords = targetIsCategory ? targetCategoryWords : [targetToken];
  const maskerWords = maskerIsCategory ? maskerCategoryWords : [maskerToken];
  const mustDiffer = targetIsCategory || maskerIsCategory;
  const pairs: VocoderWordPair[] = [];
  for (const target of targetWords)
    for (const masker of maskerWords)
      if (!mustDiffer || target !== masker) pairs.push({ target, masker });
  return pairs;
};

export const VOCODER_AUDIO_EXTENSIONS = [...AUDIO_EXTENSIONS];

export const hasVocoderAudioExtension = (name: string): boolean =>
  hasAudioExtension(name);

export type VocoderZipEntry =
  | { kind: "directory"; talker: string; category?: string }
  | {
      kind: "audio";
      talker: string;
      category?: string;
      word: string;
      frequency: string;
    };

const isMacMetadataPath = (rawName: string): boolean => {
  const segments = rawName.split("/").filter(Boolean);
  const last = segments[segments.length - 1];
  return segments.includes("__MACOSX") || !!last?.startsWith("._");
};

/** Parse one JSZip entry using the depth-3/depth-4 vocoder layout. */
export const parseVocoderZipEntry = (
  rawName: string,
  isDirectory: boolean,
): VocoderZipEntry | null => {
  if (isMacMetadataPath(rawName)) return null;
  const trimmedParts = rawName.replace(/\/+$/, "").split("/");
  if (isDirectory) {
    if (trimmedParts.length === 2)
      return { kind: "directory", talker: trimmedParts[1] };
    if (trimmedParts.length === 3)
      return {
        kind: "directory",
        talker: trimmedParts[1],
        category: trimmedParts[2],
      };
    return null;
  }
  if (trimmedParts.length !== 3 && trimmedParts.length !== 4) return null;
  if (!hasVocoderAudioExtension(rawName)) return null;
  const fileName = trimmedParts[trimmedParts.length - 1];
  const split = fileName.split(".");
  return {
    kind: "audio",
    talker: trimmedParts[1],
    ...(trimmedParts.length === 4 ? { category: trimmedParts[2] } : {}),
    word: split[0],
    frequency: split[1] ?? "",
  };
};
