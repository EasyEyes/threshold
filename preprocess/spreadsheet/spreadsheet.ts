/**
 * Read a spreadsheet file into rows of strings, independent of any UI.
 *
 *   bytes → SheetJS workbook → validate one table → CSV → Papa Parse → rows
 *
 * CSV skips the workbook step, and RTF is read by ./rtf instead of SheetJS.
 * The original bytes are returned untouched so callers can preserve the file
 * exactly as the scientist made it.
 */
import { read, utils } from "xlsx";
import type { WorkBook } from "xlsx";
import Papa from "papaparse";

import { isRtf, readRtf } from "./rtf";
import {
  SpreadsheetError,
  validateDocumentTables,
  validateFormat,
  validateRows,
  validateWorkbook,
} from "./validators";
import type { SpreadsheetFormat } from "./validators";

export interface ParsedSpreadsheet {
  fileName: string;
  format: SpreadsheetFormat;
  originalBytes: Uint8Array;
  /** null for CSV and RTF, whose tables have no names. */
  sheetName: string | null;
  csv: string;
  rows: string[][];
}

const readWorkbook = (fileName: string, bytes: Uint8Array) => {
  try {
    return read(bytes, { type: "array" });
  } catch (error) {
    throw new SpreadsheetError(
      "unreadable",
      `EasyEyes cannot read ${fileName} as a spreadsheet. ${
        error instanceof Error ? error.message : String(error)
      }`.trim(),
    );
  }
};

// SheetJS guesses the format from the content, so a renamed CSV or XLSX would
// otherwise be read as if it were the format its extension claims.
const verifyContentMatches = (
  fileName: string,
  format: SpreadsheetFormat,
  workbook: WorkBook,
): void => {
  if (format === "ods" && workbook.bookType !== "ods")
    throw new SpreadsheetError(
      "unreadable",
      `${fileName} is not an OpenDocument spreadsheet. Its name ends in .ods, but its contents are in another format.`,
    );
};

const rtfTableAsCsv = (fileName: string, bytes: Uint8Array): string => {
  if (!isRtf(bytes))
    throw new SpreadsheetError(
      "unreadable",
      `${fileName} is not an RTF document. Its name ends in .rtf, but its contents are in another format.`,
    );
  const rows = validateDocumentTables(readRtf(bytes));
  const width = Math.max(...rows.map((row) => row.length));
  return Papa.unparse(
    rows.map((row) => [...row, ...Array<string>(width - row.length).fill("")]),
  );
};

export const parseSpreadsheetBytes = (
  fileName: string,
  originalBytes: Uint8Array,
): ParsedSpreadsheet => {
  const format = validateFormat(fileName);

  let csv: string;
  let sheetName: string | null = null;
  if (format === "csv") {
    csv = new TextDecoder("utf-8").decode(originalBytes);
  } else if (format === "rtf") {
    csv = rtfTableAsCsv(fileName, originalBytes);
  } else {
    const workbook = readWorkbook(fileName, originalBytes);
    verifyContentMatches(fileName, format, workbook);
    const table = validateWorkbook(workbook);
    sheetName = table.name;
    csv = utils.sheet_to_csv(table.sheet);
  }

  // Papa Parse warnings (e.g. an unbalanced quote) are tolerated, as they
  // always have been; the compiler reports what it cannot make sense of.
  const rows = Papa.parse<string[]>(csv, {
    skipEmptyLines: true,
    dynamicTyping: false,
  }).data;

  validateRows(rows);

  return { fileName, format, originalBytes, sheetName, csv, rows };
};

export const parseSpreadsheet = async (
  file: File,
): Promise<ParsedSpreadsheet> =>
  parseSpreadsheetBytes(file.name, new Uint8Array(await file.arrayBuffer()));
