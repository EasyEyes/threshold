/**
 * Read the tables in an RTF document.
 *
 * SheetJS's RTF reader joins every table into one sheet and leaves RTF escapes
 * in the cell text, so EasyEyes reads RTF itself. Only what a table needs is
 * interpreted: rows (\row), cells (\cell), paragraphs inside and outside
 * tables, and the encodings editors use for text (\'hh code-page bytes and \uN
 * Unicode characters). Formatting is ignored.
 *
 * A paragraph outside any table ends the current table, so two tables count as
 * two even when only an empty paragraph separates them. Other text outside
 * tables (a title, notes) is ignored.
 */

export interface RtfDocument {
  /** Each table's rows of cell text, in document order. */
  tables: string[][][];
  /** A table inside a table cell, which this reader does not separate. */
  hasNestedTables: boolean;
}

/** RTF content starts with "{\rtf", whatever its file name says. */
export const isRtf = (bytes: Uint8Array): boolean => {
  let start = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) start = 3;
  while (start < bytes.length && isWhitespace(bytes[start])) start++;
  return ascii(bytes, start, start + 5) === "{\\rtf";
};

// Groups whose text is not document text.
const skippedDestinations = new Set([
  "aftncn",
  "aftnsep",
  "aftnsepc",
  "annotation",
  "atnauthor",
  "atnid",
  "author",
  "bkmkend",
  "bkmkstart",
  "category",
  "colorschememapping",
  "colortbl",
  "comment",
  "company",
  "datastore",
  "defchp",
  "defpap",
  "doccomm",
  "docvar",
  "expandedcolortbl",
  "falt",
  "fldinst",
  "filetbl",
  "footer",
  "footerf",
  "footerl",
  "footerr",
  "footnote",
  "ftncn",
  "ftnsep",
  "ftnsepc",
  "generator",
  "header",
  "headerf",
  "headerl",
  "headerr",
  "info",
  "keywords",
  "latentstyles",
  "listoverridetable",
  "listtable",
  "listtext",
  "manager",
  "mmathPr",
  "nonesttables",
  "nonshppict",
  "object",
  "operator",
  "panose",
  "pgdsctbl",
  "pict",
  "pnseclvl",
  "pntext",
  "pntxta",
  "pntxtb",
  "revtbl",
  "rsidtbl",
  "rxe",
  "shp",
  "shpinst",
  "shppict",
  "stylesheet",
  "subject",
  "tc",
  "template",
  "themedata",
  "title",
  "txe",
  "userprops",
  "xe",
  "xmlnstbl",
]);

const controlWordText: Record<string, string> = {
  bullet: "\u2022",
  emdash: "\u2014",
  emspace: "\u2003",
  endash: "\u2013",
  enspace: "\u2002",
  ldblquote: "\u201c",
  line: "\n",
  lquote: "\u2018",
  ltrmark: "\u200e",
  qmspace: "\u2005",
  rdblquote: "\u201d",
  rquote: "\u2019",
  rtlmark: "\u200f",
  tab: "\t",
  zwj: "\u200d",
  zwnj: "\u200c",
};

// \fcharset values that name a code page other than the document's.
const charsetCodePages: Record<number, number> = {
  77: 10000,
  128: 932,
  129: 949,
  134: 936,
  136: 950,
  161: 1253,
  162: 1254,
  163: 1258,
  177: 1255,
  178: 1256,
  186: 1257,
  204: 1251,
  222: 874,
  238: 1250,
};

const codePageEncodings: Record<number, string> = {
  932: "shift_jis",
  936: "gbk",
  949: "euc-kr",
  950: "big5",
  10000: "macintosh",
  65001: "utf-8",
};

const encodingOf = (codePage: number): string => {
  if (codePage === 874 || (codePage >= 1250 && codePage <= 1258))
    return `windows-${codePage}`;
  return codePageEncodings[codePage] ?? "windows-1252";
};

const decoders = new Map<number, TextDecoder>();
const decode = (bytes: number[], codePage: number): string => {
  let decoder = decoders.get(codePage);
  if (!decoder) {
    try {
      decoder = new TextDecoder(encodingOf(codePage));
    } catch {
      decoder = new TextDecoder("windows-1252");
    }
    decoders.set(codePage, decoder);
  }
  return decoder.decode(new Uint8Array(bytes));
};

const isLetter = (byte: number) =>
  (byte >= 0x41 && byte <= 0x5a) || (byte >= 0x61 && byte <= 0x7a);
const isDigit = (byte: number) => byte >= 0x30 && byte <= 0x39;
const isWhitespace = (byte: number) =>
  byte === 0x20 || byte === 0x09 || byte === 0x0a || byte === 0x0d;
const ascii = (bytes: Uint8Array, start: number, end: number) =>
  Array.from(bytes.subarray(start, end), (byte) =>
    String.fromCharCode(byte),
  ).join("");

interface GroupState {
  /** Inside a destination whose text is not document text. */
  skip: boolean;
  fontTable: boolean;
  /** \ucN: how many fallback characters follow each \uN. */
  unicodeFallbackLength: number;
  font: number | undefined;
  /** The current paragraph is in a table (\intbl, \itapN). */
  inTable: boolean;
}

export const readRtf = (bytes: Uint8Array): RtfDocument => {
  const tables: string[][][] = [];
  let hasNestedTables = false;
  let table: string[][] | null = null;
  let row: string[] | null = null;
  let cellText = "";

  let defaultCodePage = 1252;
  let defaultFont: number | undefined;
  let fontBeingDefined: number | undefined;
  const fontCodePages = new Map<number, number>();

  let state: GroupState = {
    skip: false,
    fontTable: false,
    unicodeFallbackLength: 1,
    font: undefined,
    inTable: false,
  };
  const stack: GroupState[] = [];
  let atGroupStart = false;
  let fallbackToSkip = 0;
  let pendingBytes: number[] = [];

  const endTable = () => {
    if (row) (table ??= []).push(row);
    row = null;
    if (table) tables.push(table);
    table = null;
  };

  const emit = (text: string) => {
    if (state.skip) return;
    if (state.inTable) cellText += text;
    else if (text.trim() !== "") endTable();
  };

  const flushBytes = () => {
    if (pendingBytes.length === 0) return;
    const font = state.font ?? defaultFont;
    const codePage =
      (font !== undefined ? fontCodePages.get(font) : undefined) ??
      defaultCodePage;
    const text = decode(pendingBytes, codePage);
    pendingBytes = [];
    emit(text);
  };

  const paragraph = () => {
    if (state.skip) return;
    if (state.inTable) cellText += "\n";
    else endTable();
  };

  const controlWord = (word: string, param: number | undefined) => {
    const startsGroup = atGroupStart;
    atGroupStart = false;
    if (word !== "u") fallbackToSkip = 0;
    flushBytes();

    if (startsGroup && word === "fonttbl") {
      state.fontTable = true;
      state.skip = true;
    } else if (startsGroup && skippedDestinations.has(word)) {
      state.skip = true;
    }

    if (state.fontTable) {
      if (word === "f") fontBeingDefined = param;
      if (word === "fcharset" && fontBeingDefined !== undefined) {
        const codePage = charsetCodePages[param ?? 0];
        if (codePage !== undefined)
          fontCodePages.set(fontBeingDefined, codePage);
      }
      return;
    }

    switch (word) {
      case "u":
        if (param === undefined) return;
        emit(String.fromCharCode(param < 0 ? param + 0x10000 : param));
        fallbackToSkip = state.unicodeFallbackLength;
        return;
      case "uc":
        state.unicodeFallbackLength = param ?? 1;
        return;
      case "ansicpg":
        if (param) defaultCodePage = param;
        return;
      case "mac":
        defaultCodePage = 10000;
        return;
      case "deff":
        defaultFont = param;
        return;
      case "f":
        state.font = param;
        return;
      case "plain":
        state.font = undefined;
        return;
    }

    if (state.skip) return;
    switch (word) {
      case "pard":
        state.inTable = false;
        return;
      case "intbl":
        state.inTable = true;
        return;
      case "itap":
        state.inTable = param !== 0;
        if ((param ?? 1) > 1) hasNestedTables = true;
        return;
      case "par":
      case "sect":
      case "page":
        paragraph();
        return;
      case "cell":
        (row ??= []).push(cellText);
        cellText = "";
        return;
      case "row":
        (table ??= []).push(row ?? []);
        row = null;
        cellText = "";
        return;
      case "nestcell":
      case "nestrow":
        hasNestedTables = true;
        return;
    }
    if (word in controlWordText) emit(controlWordText[word]);
  };

  const controlSymbol = (symbol: number) => {
    const startsGroup = atGroupStart;
    atGroupStart = false;
    if (symbol === 0x2a /* * */) {
      if (startsGroup) state.skip = true;
      return;
    }
    if (fallbackToSkip > 0) {
      fallbackToSkip--;
      return;
    }
    flushBytes();
    if (symbol === 0x0a || symbol === 0x0d) paragraph();
    else if (symbol === 0x7e /* ~ */) emit("\u00a0");
    else if (symbol === 0x5f /* _ */) emit("\u2011");
    else if (symbol === 0x5c || symbol === 0x7b || symbol === 0x7d)
      emit(String.fromCharCode(symbol));
  };

  let i = 0;
  while (i < bytes.length) {
    const byte = bytes[i];
    if (byte === 0x7b /* { */) {
      flushBytes();
      stack.push(state);
      state = { ...state };
      atGroupStart = true;
      fallbackToSkip = 0;
      i++;
    } else if (byte === 0x7d /* } */) {
      flushBytes();
      state = stack.pop() ?? state;
      atGroupStart = false;
      fallbackToSkip = 0;
      i++;
    } else if (byte === 0x5c /* \ */) {
      const next = bytes[i + 1];
      if (next !== undefined && isLetter(next)) {
        let end = i + 1;
        while (end < bytes.length && isLetter(bytes[end])) end++;
        const word = ascii(bytes, i + 1, end);
        let paramEnd = end;
        if (bytes[paramEnd] === 0x2d && isDigit(bytes[paramEnd + 1]))
          paramEnd++;
        while (paramEnd < bytes.length && isDigit(bytes[paramEnd])) paramEnd++;
        const param =
          paramEnd > end
            ? parseInt(ascii(bytes, end, paramEnd), 10)
            : undefined;
        i = bytes[paramEnd] === 0x20 ? paramEnd + 1 : paramEnd;
        if (word === "bin") {
          i += Math.max(param ?? 0, 0);
          continue;
        }
        controlWord(word, param);
      } else if (next === 0x27 /* ' */) {
        const value = parseInt(ascii(bytes, i + 2, i + 4), 16);
        i += 4;
        atGroupStart = false;
        if (fallbackToSkip > 0) fallbackToSkip--;
        else if (!Number.isNaN(value) && !state.skip) pendingBytes.push(value);
      } else {
        i += 2;
        if (next !== undefined) controlSymbol(next);
      }
    } else if (byte === 0x0a || byte === 0x0d) {
      i++;
    } else {
      atGroupStart = false;
      i++;
      if (fallbackToSkip > 0) {
        fallbackToSkip--;
      } else if (byte >= 0x80) {
        if (!state.skip) pendingBytes.push(byte);
      } else {
        flushBytes();
        emit(String.fromCharCode(byte));
      }
    }
  }
  flushBytes();
  endTable();

  return { tables, hasNestedTables };
};
