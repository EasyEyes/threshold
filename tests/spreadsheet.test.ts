/**
 * @jest-environment node
 */
import * as fs from "fs";
import * as path from "path";

import {
  parseSpreadsheet,
  parseSpreadsheetBytes,
} from "../preprocess/spreadsheet/spreadsheet";
import {
  MULTIPLE_TABLES_MESSAGE,
  SpreadsheetError,
  isPhraseSpreadsheetFileName,
  isSoundResourceSpreadsheet,
  isSpreadsheetFileName,
  validateFormat,
} from "../preprocess/spreadsheet/validators";
import { SPREADSHEET_REJECTED } from "../preprocess/alerts";
import { isExpTableFile } from "../preprocess/utils";
import { acceptableExtensions } from "../preprocess/constants";
import { isAcceptableExtension } from "../preprocess/fileUtils";

const fixtures = path.join(__dirname, "fixtures/spreadsheets");
const bytesOf = (name: string) =>
  new Uint8Array(fs.readFileSync(path.join(fixtures, name)));
const parse = (name: string) => parseSpreadsheetBytes(name, bytesOf(name));

const rejection = (run: () => unknown): SpreadsheetError => {
  try {
    run();
  } catch (error) {
    if (error instanceof SpreadsheetError) return error;
    throw error;
  }
  throw new Error("Expected a SpreadsheetError");
};

describe("experiment-file recognition", () => {
  it.each([
    "a.csv",
    "a.xlsx",
    "a.numbers",
    "A.NUMBERS",
    "a.ods",
    "A.ODS",
    "a.rtf",
    "A.RTF",
  ])("recognizes %s", (name) => {
    expect(isSpreadsheetFileName(name)).toBe(true);
    expect(isExpTableFile(new File([], name))).toBe(true);
  });

  it.each([
    "a.xls",
    "a.fods",
    "a.txt",
    "a.ods.zip",
    "ods",
    "a.rtfd",
    "a.rtf.zip",
    "a.docx",
  ])("rejects %s", (name) => {
    expect(isExpTableFile(new File([], name))).toBe(false);
    const error = rejection(() => validateFormat(name));
    expect(error.code).toBe("unsupportedFormat");
    expect(error.message).toBe(
      "Choose a .csv, .xlsx, .numbers, .ods, or .rtf spreadsheet.",
    );
  });

  it("lets Select file accept .numbers, .ods, and .rtf studies", () => {
    expect(acceptableExtensions.experiments).toEqual([
      "csv",
      "xlsx",
      "numbers",
      "ods",
      "rtf",
    ]);
    expect(isAcceptableExtension("ods")).toBe(true);
    expect(isAcceptableExtension("rtf")).toBe(true);
  });

  it("keeps phrase and sound resource spreadsheets to their own formats", () => {
    expect(acceptableExtensions.phrases).toEqual(["xlsx", "numbers"]);
    for (const kind of [
      "impulseResponses",
      "frequencyResponses",
      "targetSoundLists",
    ] as const)
      expect(acceptableExtensions[kind]).toEqual(["csv", "xlsx", "numbers"]);
    expect(isPhraseSpreadsheetFileName("study.phrases.ods")).toBe(false);
    expect(isSoundResourceSpreadsheet("mic.gainVTime.ods")).toBe(false);
    expect(isPhraseSpreadsheetFileName("study.phrases.rtf")).toBe(false);
    expect(isSoundResourceSpreadsheet("mic.gainVTime.rtf")).toBe(false);
    expect(isSoundResourceSpreadsheet("mic.gainVTime.numbers")).toBe(true);
  });
});

describe("parseSpreadsheetBytes", () => {
  const csvRows = parse("minimal.csv").rows;

  it("reads the CSV fixture into string rows", () => {
    expect(csvRows[0]).toEqual(["_about", "fidelity test", ""]);
    expect(csvRows).toContainEqual(["calibrateDistanceBool", "", "FALSE"]);
    expect(csvRows).toContainEqual(["targetDurationSec", "", "0.3"]);
    expect(csvRows).toContainEqual(["targetEccentricityXDeg", "", "-10"]);
  });

  it.each(["numbers", "xlsx", "ods"])(
    "reads a single-table .%s into the same rows as the CSV",
    (format) => {
      const result = parse(`minimal.${format}`);
      expect(result.format).toBe(format);
      expect(result.sheetName).toBe("Experiment");
      expect(result.rows).toEqual(csvRows);
    },
  );

  it.each(["numbers", "ods"])(
    "keeps the original .%s bytes untouched",
    (format) => {
      const bytes = bytesOf(`minimal.${format}`);
      const result = parseSpreadsheetBytes(`minimal.${format}`, bytes);
      expect(Buffer.from(result.originalBytes)).toEqual(Buffer.from(bytes));
    },
  );

  it.each(["numbers", "xlsx", "ods"])(
    "rejects a .%s with two tables, naming them",
    (format) => {
      const error = rejection(() => parse(`minimal-two-tables.${format}`));
      expect(error.code).toBe("multipleTables");
      expect(error.message).toBe(MULTIPLE_TABLES_MESSAGE);
      expect(error.tableNames).toEqual(["Experiment", "Notes"]);
    },
  );

  it("rejects an empty spreadsheet", () => {
    const error = rejection(() =>
      parseSpreadsheetBytes("empty.csv", new TextEncoder().encode(" , \n")),
    );
    expect(error.code).toBe("empty");
  });

  it("rejects a corrupt Numbers file as unreadable", () => {
    const error = rejection(() =>
      parseSpreadsheetBytes(
        "broken.numbers",
        new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]),
      ),
    );
    expect(error.code).toBe("unreadable");
  });

  it.each(["minimal.csv", "minimal.xlsx", "minimal-two-tables.xlsx"])(
    "rejects %s renamed to .ods instead of guessing its format",
    (source) => {
      const error = rejection(() =>
        parseSpreadsheetBytes("renamed.ods", bytesOf(source)),
      );
      expect(error.code).toBe("unreadable");
      expect(error.message).toBe(
        "renamed.ods is not an OpenDocument spreadsheet. Its name ends in .ods, but its contents are in another format.",
      );
    },
  );

  describe.each(["textedit", "libreoffice"])("RTF exported by %s", (editor) => {
    const rtf = (name: string) => `rtf/${editor}/${name}.rtf`;

    it("reads a one-table document into the same rows as the CSV", () => {
      const result = parse(rtf("one-table"));
      expect(result.format).toBe("rtf");
      expect(result.sheetName).toBeNull();
      expect(result.rows).toEqual(csvRows);
    });

    it("keeps the original bytes untouched", () => {
      const bytes = bytesOf(rtf("one-table"));
      const result = parseSpreadsheetBytes("one-table.rtf", bytes);
      expect(Buffer.from(result.originalBytes)).toEqual(Buffer.from(bytes));
    });

    it("rejects a document with two tables, numbering them", () => {
      const error = rejection(() => parse(rtf("two-tables")));
      expect(error.code).toBe("multipleTables");
      expect(error.message).toBe(MULTIPLE_TABLES_MESSAGE);
      expect(error.tableNames).toEqual(["Table 1", "Table 2"]);
    });

    it("rejects a document with prose but no table", () => {
      const error = rejection(() => parse(rtf("prose-only")));
      expect(error.code).toBe("noTables");
      expect(error.message).toBe(
        "The document contains no table. EasyEyes reads the study from a table in the RTF document.",
      );
    });

    it("keeps blank cells, and a blank row, in place", () => {
      expect(parse(rtf("blank-cells")).rows).toEqual([
        ["_about", "", "x"],
        ["", "", ""],
        ["", "middle", ""],
        ["last", "", ""],
      ]);
    });

    it("decodes accented and non-Latin text", () => {
      expect(parse(rtf("accented")).rows).toEqual([
        ["Café", "naïve", "Zürich"],
        ["Ñandú", "Ελληνικά", "日本語"],
        ["“quoted” — dash", "Ünïcödé", "ﬁ ligature"],
      ]);
    });
  });

  it.each(["minimal.csv", "minimal.xlsx", "minimal.ods"])(
    "rejects %s renamed to .rtf instead of guessing its format",
    (source) => {
      const error = rejection(() =>
        parseSpreadsheetBytes("renamed.rtf", bytesOf(source)),
      );
      expect(error.code).toBe("unreadable");
      expect(error.message).toBe(
        "renamed.rtf is not an RTF document. Its name ends in .rtf, but its contents are in another format.",
      );
    },
  );

  it("rejects a corrupt ODS file as unreadable", () => {
    const error = rejection(() =>
      parseSpreadsheetBytes(
        "broken.ods",
        new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]),
      ),
    );
    expect(error.code).toBe("unreadable");
  });

  it("strips a UTF-8 byte-order mark from CSV", () => {
    const bytes = new TextEncoder().encode("\uFEFFblock,,1\n");
    expect(parseSpreadsheetBytes("bom.csv", bytes).rows).toEqual([
      ["block", "", "1"],
    ]);
  });
});

describe("parseSpreadsheet", () => {
  it("reads a browser File", async () => {
    const file = new File([bytesOf("minimal.numbers")], "minimal.numbers");
    const result = await parseSpreadsheet(file);
    expect(result.fileName).toBe("minimal.numbers");
    expect(result.rows).toEqual(parse("minimal.csv").rows);
  });
});

describe("SPREADSHEET_REJECTED", () => {
  it("reports multiple tables with the required message and the table names", () => {
    const error = rejection(() => parse("minimal-two-tables.numbers"));
    const alert = SPREADSHEET_REJECTED("minimal-two-tables.numbers", error);
    expect(alert.kind).toBe("error");
    expect(alert.name).toBe("Spreadsheet has multiple tables");
    expect(alert.message).toBe(
      "EasyEyes does not support spreadsheets with multiple tables (or “sheets”). It only accepts spreadsheets with one table (or “sheet”).",
    );
    expect(alert.hint).toContain("Experiment");
    expect(alert.hint).toContain("Notes");
  });

  it("numbers the tables of an RTF document", () => {
    const error = rejection(() => parse("rtf/textedit/two-tables.rtf"));
    const alert = SPREADSHEET_REJECTED("two-tables.rtf", error);
    expect(alert.name).toBe("Spreadsheet has multiple tables");
    expect(alert.hint).toContain("has 2 tables");
    expect(alert.hint).toContain("Table 1");
    expect(alert.hint).toContain("Table 2");
  });
});
