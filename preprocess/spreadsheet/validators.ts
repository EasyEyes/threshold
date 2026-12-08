import type { WorkBook, WorkSheet } from "xlsx";

/** Experiment spreadsheet formats EasyEyes reads, by file extension. */
export const spreadsheetFormats = ["csv", "xlsx", "numbers"] as const;

export type SpreadsheetFormat = (typeof spreadsheetFormats)[number];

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

/** ".csv, .xlsx, or .numbers" */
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

export const validateRows = (rows: string[][]): void => {
  const hasContent = rows.some((row) =>
    row.some((cell) => String(cell ?? "").trim() !== ""),
  );
  if (!hasContent)
    throw new SpreadsheetError("empty", "The spreadsheet is empty.");
};
