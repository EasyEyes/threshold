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
  isSpreadsheetFileName,
  validateFormat,
} from "../preprocess/spreadsheet/validators";
import { SPREADSHEET_REJECTED } from "../preprocess/alerts";
import { isExpTableFile } from "../preprocess/utils";
import { acceptableExtensions } from "../preprocess/constants";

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
  it.each(["a.csv", "a.xlsx", "a.numbers", "A.NUMBERS"])(
    "recognizes %s",
    (name) => {
      expect(isSpreadsheetFileName(name)).toBe(true);
      expect(isExpTableFile(new File([], name))).toBe(true);
    },
  );

  it.each(["a.ods", "a.rtf", "a.xls", "a.txt", "a.xlsx.zip", "numbers"])(
    "rejects %s",
    (name) => {
      expect(isExpTableFile(new File([], name))).toBe(false);
      const error = rejection(() => validateFormat(name));
      expect(error.code).toBe("unsupportedFormat");
      expect(error.message).toBe(
        "Choose a .csv, .xlsx, or .numbers spreadsheet.",
      );
    },
  );

  it("lets the dropzone accept .numbers files", () => {
    expect(acceptableExtensions.experiments).toEqual([
      "csv",
      "xlsx",
      "numbers",
    ]);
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

  it.each(["numbers", "xlsx"])(
    "reads a single-table .%s into the same rows as the CSV",
    (format) => {
      const result = parse(`minimal.${format}`);
      expect(result.format).toBe(format);
      expect(result.sheetName).toBe("Experiment");
      expect(result.rows).toEqual(csvRows);
    },
  );

  it("keeps the original .numbers bytes untouched", () => {
    const bytes = bytesOf("minimal.numbers");
    const result = parseSpreadsheetBytes("minimal.numbers", bytes);
    expect(Buffer.from(result.originalBytes)).toEqual(Buffer.from(bytes));
  });

  it.each(["numbers", "xlsx"])(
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
});
