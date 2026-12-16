import type { WorkBook, WorkSheet } from "xlsx";
import type { RtfDocument } from "./rtf";

/** Workbook formats accepted for phrase and sound resource spreadsheets. */
export const workbookSpreadsheetFormats = ["xlsx", "numbers"] as const;

/** Sound resource spreadsheet formats (gainVTime, gainVFreq, targetSoundList). */
export const resourceSpreadsheetFormats = [
  "csv",
  ...workbookSpreadsheetFormats,
] as const;

/** Experiment spreadsheet formats EasyEyes reads, by file extension. */
export const spreadsheetFormats = [
  ...resourceSpreadsheetFormats,
  "ods",
  "rtf",
] as const;

export type SpreadsheetFormat = (typeof spreadsheetFormats)[number];

const soundSpreadsheetKinds = [
  "gainVTime",
  "gainVFreq",
  "targetSoundList",
] as const;
type SoundSpreadsheetKind = (typeof soundSpreadsheetKinds)[number];

export type SpreadsheetErrorCode =
  | "unsupportedFormat"
  | "unreadable"
  | "multipleTables"
  | "noTables"
  | "empty";

export class SpreadsheetError extends Error {
  code: SpreadsheetErrorCode;
  /** Names of the tables found, for multipleTables. */
  tableNames: string[];

  constructor(
    code: SpreadsheetErrorCode,
    message: string,
    tableNames: string[] = [],
  ) {
    super(message);
    this.name = "SpreadsheetError";
    this.code = code;
    this.tableNames = tableNames;
  }
}

export const MULTIPLE_TABLES_MESSAGE =
  "EasyEyes does not support spreadsheets with multiple tables (or “sheets”). It only accepts spreadsheets with one table (or “sheet”).";

/** The format named by the file's extension, or undefined if unsupported. */
export const spreadsheetFormatOf = (
  fileName: string,
): SpreadsheetFormat | undefined => {
  const lowerCaseName = fileName.toLowerCase();
  return spreadsheetFormats.find((extension) =>
    lowerCaseName.endsWith(`.${extension}`),
  );
};

export const isSpreadsheetFileName = (fileName: string): boolean =>
  spreadsheetFormatOf(fileName) !== undefined;

export const isWorkbookSpreadsheetFileName = (fileName: string): boolean => {
  const lowerCaseName = fileName.toLowerCase();
  return workbookSpreadsheetFormats.some((format) =>
    lowerCaseName.endsWith(`.${format}`),
  );
};

export const isSoundResourceSpreadsheet = (
  fileName: string,
  kind?: SoundSpreadsheetKind,
): boolean => {
  const lowerName = fileName.toLowerCase();
  const format = resourceSpreadsheetFormats.find((extension) =>
    lowerName.endsWith(`.${extension}`),
  );
  if (!format) return false;
  return (kind ? [kind] : soundSpreadsheetKinds).some((suffix) =>
    lowerName.endsWith(`.${suffix.toLowerCase()}.${format}`),
  );
};

export const isPhraseSpreadsheetFileName = (fileName: string): boolean => {
  const lowerCaseName = fileName.toLowerCase();
  return workbookSpreadsheetFormats.some((format) =>
    lowerCaseName.endsWith(`.phrases.${format}`),
  );
};

/** ".csv, .xlsx, .numbers, .ods, or .rtf" */
export const listSpreadsheetFormats = (): string => {
  const names = spreadsheetFormats.map((extension) => `.${extension}`);
  return `${names.slice(0, -1).join(", ")}, or ${names[names.length - 1]}`;
};

/**
 * The extension only chooses the processing path; it does not prove that the
 * file holds a valid workbook.
 */
export const validateFormat = (fileName: string): SpreadsheetFormat => {
  const format = spreadsheetFormatOf(fileName);
  if (!format)
    throw new SpreadsheetError(
      "unsupportedFormat",
      `Choose a ${listSpreadsheetFormats()} spreadsheet.`,
    );
  return format;
};

/**
 * Reject extra tables before any are discarded. SheetJS turns each table of a
 * Numbers sheet into its own worksheet, so this also catches several tables
 * on one Numbers sheet.
 */
export const validateWorkbook = (
  workbook: WorkBook,
): { name: string; sheet: WorkSheet } => {
  if (workbook.SheetNames.length > 1)
    throw new SpreadsheetError(
      "multipleTables",
      MULTIPLE_TABLES_MESSAGE,
      workbook.SheetNames,
    );

  const name = workbook.SheetNames[0];
  const sheet = name ? workbook.Sheets[name] : undefined;
  if (!name || !sheet)
    throw new SpreadsheetError(
      "noTables",
      "The spreadsheet contains no tables.",
    );

  return { name, sheet };
};

/**
 * The RTF counterpart of validateWorkbook. A document's tables are unnamed, so
 * they are reported by position; a table nested in a cell is another table.
 */
export const validateDocumentTables = ({
  tables,
  hasNestedTables,
}: RtfDocument): string[][] => {
  if (tables.length > 1 || hasNestedTables)
    throw new SpreadsheetError(
      "multipleTables",
      MULTIPLE_TABLES_MESSAGE,
      tables.map((_, index) => `Table ${index + 1}`),
    );
  if (tables.length === 0)
    throw new SpreadsheetError(
      "noTables",
      "The document contains no table. EasyEyes reads the study from a table in the RTF document.",
    );
  return tables[0];
};

export const validateRows = (rows: string[][]): void => {
  const hasContent = rows.some((row) =>
    row.some((cell) => String(cell ?? "").trim() !== ""),
  );
  if (!hasContent)
    throw new SpreadsheetError("empty", "The spreadsheet is empty.");
};
