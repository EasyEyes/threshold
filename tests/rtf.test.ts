/**
 * @jest-environment node
 */
import * as fs from "fs";
import * as path from "path";
import { read, utils } from "xlsx";

import { isRtf, readRtf } from "../preprocess/spreadsheet/rtf";

const editorExports = path.join(__dirname, "fixtures/spreadsheets/rtf");
const exported = (editor: string, name: string) =>
  new Uint8Array(
    fs.readFileSync(path.join(editorExports, editor, `${name}.rtf`)),
  );
const tablesOf = (rtf: string) =>
  readRtf(new Uint8Array(Buffer.from(rtf, "latin1"))).tables;

describe("why EasyEyes reads RTF itself", () => {
  it.each(["textedit", "libreoffice"])(
    "SheetJS merges the two tables of a %s export into one sheet",
    (editor) => {
      const workbook = read(exported(editor, "two-tables"), { type: "array" });
      expect(workbook.SheetNames).toHaveLength(1);
      const rows = utils.sheet_to_json<string[]>(
        workbook.Sheets[workbook.SheetNames[0]],
        { header: 1 },
      );
      expect(rows).toHaveLength(13);
      expect(readRtf(exported(editor, "two-tables")).tables).toHaveLength(2);
    },
  );
});

describe("isRtf", () => {
  it.each([
    ["{\\rtf1\\ansi}", true],
    ["\uFEFF{\\rtf1}", true],
    ["\r\n {\\rtf1}", true],
    ["block,,1", false],
    ["{\\rt", false],
    ["", false],
  ])("%j → %s", (text, expected) => {
    expect(isRtf(new TextEncoder().encode(text))).toBe(expected);
  });
});

describe("readRtf", () => {
  it("ends a table at an empty paragraph outside it", () => {
    const tables = tablesOf(
      "{\\rtf1\\trowd\\cellx1000\\pard\\intbl a\\cell\\row" +
        "\\pard\\par" +
        "\\trowd\\cellx1000\\pard\\intbl b\\cell\\row}",
    );
    expect(tables).toEqual([[["a"]], [["b"]]]);
  });

  it("keeps rows joined only by \\pard in one table", () => {
    const tables = tablesOf(
      "{\\rtf1\\trowd\\cellx1000\\pard\\intbl a\\cell\\row" +
        "\\pard\\trowd\\cellx1000\\pard\\intbl b\\cell\\row}",
    );
    expect(tables).toEqual([[["a"], ["b"]]]);
  });

  it("reads Word's row layout, with the row properties repeated in a group before \\row", () => {
    const tables = tablesOf(
      "{\\rtf1\\ansi\\ansicpg1252" +
        "\\trowd\\irow0\\cellx1000\\cellx2000" +
        "\\pard\\plain\\ltrpar\\ql\\intbl {\\rtlch\\f0 block}\\cell " +
        "\\pard\\plain\\ltrpar\\ql\\intbl {\\rtlch\\f0 1}\\cell " +
        "\\pard\\plain\\ltrpar\\ql\\intbl {\\trowd\\irow0\\cellx1000\\cellx2000\\row }" +
        "\\pard\\plain\\ltrpar\\ql {\\rtlch\\f0 \\par }}",
    );
    expect(tables).toEqual([[["block", "1"]]]);
  });

  it("joins the paragraphs of one cell with a newline", () => {
    expect(
      tablesOf("{\\rtf1\\trowd\\pard\\intbl one\\par two\\cell\\row}"),
    ).toEqual([[["one\ntwo"]]]);
  });

  it("ignores text outside the table", () => {
    expect(
      tablesOf(
        "{\\rtf1\\pard My study\\par" +
          "\\trowd\\pard\\intbl block\\cell 1\\cell\\row" +
          "\\pard Notes after the table\\par}",
      ),
    ).toEqual([[["block", "1"]]]);
  });

  it("skips the fallback after \\uN, by \\ucN", () => {
    expect(
      tablesOf(
        "{\\rtf1\\trowd\\pard\\intbl \\u233\\'e9t\\u-3999?\\cell" +
          "{\\uc2 \\u26085\\'93\\'fa}\\cell\\row}",
      ),
    ).toEqual([[["ét\uf061", "日"]]]);
  });

  it("decodes \\'hh by the code page of the current font", () => {
    expect(
      tablesOf(
        "{\\rtf1\\ansi\\ansicpg1252\\deff0" +
          "{\\fonttbl{\\f0\\fcharset0 Times;}{\\f1\\fcharset204 Times Cyr;}}" +
          "\\trowd\\pard\\intbl \\'e9\\cell {\\f1 \\'cf\\'f0\\'e8\\'e2\\'e5\\'f2}\\cell\\row}",
      ),
    ).toEqual([[["é", "Привет"]]]);
  });

  it("keeps a field's visible result and drops its instruction", () => {
    expect(
      tablesOf(
        '{\\rtf1\\trowd\\pard\\intbl {\\field{\\*\\fldinst HYPERLINK "https://x.org"}{\\fldrslt x.org}}\\cell\\row}',
      ),
    ).toEqual([[["x.org"]]]);
  });

  it("drops footnotes, pictures, and other non-text destinations", () => {
    expect(
      tablesOf(
        "{\\rtf1{\\info{\\title T}}{\\colortbl;\\red0\\green0\\blue0;}" +
          "\\trowd\\pard\\intbl a{\\footnote note\\par}{\\pict\\pngblip 89504e47}{\\*\\bkmkstart b}\\cell\\row}",
      ),
    ).toEqual([[["a"]]]);
  });

  it("skips \\bin data byte-for-byte", () => {
    expect(
      tablesOf("{\\rtf1\\trowd\\pard\\intbl a{\\pict\\bin3 x}\\}b\\cell\\row}"),
    ).toEqual([[["ab"]]]);
  });

  it("reads escaped braces, backslashes, and special characters", () => {
    expect(
      tablesOf(
        "{\\rtf1\\trowd\\pard\\intbl \\{x\\}\\\\\\~y\\-z\\tab w\\emdash\\cell\\row}",
      ),
    ).toEqual([[["{x}\\\u00a0yz\tw\u2014"]]]);
  });

  it("flags a table nested in a cell", () => {
    const document = readRtf(
      new TextEncoder().encode(
        "{\\rtf1\\trowd\\pard\\intbl\\itap1 a\\cell" +
          "\\pard\\intbl\\itap2 inner\\nestcell{\\*\\nesttableprops\\trowd\\nestrow}" +
          "\\pard\\intbl\\itap1 \\cell\\row}",
      ),
    );
    expect(document.hasNestedTables).toBe(true);
  });
});
