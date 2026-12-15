// Regenerate the SheetJS-written fixtures from minimal.csv:
//   node tests/fixtures/spreadsheets/generateFixtures.mjs [format ...]
// With no arguments every format is written; name formats (e.g. "ods") to
// leave the other fixtures' bytes alone.
// Cells are typed (booleans, numbers) as a spreadsheet app would store them.
import * as XLSX from "xlsx";
import { readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const here = dirname(fileURLToPath(import.meta.url));
const zahl = readFileSync(
  join(here, "../../../node_modules/xlsx/dist/xlsx.zahl.mjs"),
  "utf8",
).match(/XLSX_ZAHL_PAYLOAD = "([^"]+)"/)[1];

// SheetJS 0.20.2's Numbers writer stores negative numbers as 0
// (writeDecimal128LE), so those stay text in the .numbers fixtures.
const typed = (bookType) => (cell) => {
  if (cell === "TRUE" || cell === "FALSE") return cell === "TRUE";
  if (cell === "" || Number.isNaN(Number(cell))) return cell;
  if (bookType === "numbers" && Number(cell) < 0) return cell;
  return Number(cell);
};
const csvRows = readFileSync(join(here, "minimal.csv"), "utf8")
  .trim()
  .split("\n")
  .map((line) => line.split(","));

const book = (bookType, tableCount) => {
  const rows = csvRows.map((row) => row.map(typed(bookType)));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet(rows),
    "Experiment",
  );
  if (tableCount > 1)
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([["a second table"]]),
      "Notes",
    );
  return workbook;
};

const formats = ["xlsx", "numbers", "ods"];
const requested = process.argv.slice(2);
for (const bookType of requested.length ? requested : formats)
  for (const [suffix, tableCount] of [
    ["", 1],
    ["-two-tables", 2],
  ])
    writeFileSync(
      join(here, `minimal${suffix}.${bookType}`),
      XLSX.write(book(bookType, tableCount), {
        bookType,
        type: "buffer",
        numbers: zahl,
      }),
    );
