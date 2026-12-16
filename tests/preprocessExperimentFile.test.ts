/**
 * @jest-environment node
 */
import * as fs from "fs";
import * as path from "path";

import { preprocessExperimentFile } from "../preprocess/main";
import type { Alert } from "../preprocess/alerts";

const fixture = (fixturePath: string) =>
  new File(
    [
      fs.readFileSync(
        path.join(__dirname, "fixtures/spreadsheets", fixturePath),
      ),
    ],
    path.basename(fixturePath),
  );

describe("preprocessExperimentFile spreadsheet formats", () => {
  it.each([
    "minimal-two-tables.numbers",
    "minimal-two-tables.xlsx",
    "minimal-two-tables.ods",
    "rtf/textedit/two-tables.rtf",
    "rtf/libreoffice/two-tables.rtf",
  ])("stops %s at a fatal alert", async (fixturePath) => {
    const errors: Alert[] = [];
    const callback = jest.fn();

    await preprocessExperimentFile(
      fixture(fixturePath),
      {},
      errors,
      {},
      false,
      callback,
    );

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback.mock.calls[0][8]).toEqual([
      expect.objectContaining({
        name: "Spreadsheet has multiple tables",
        kind: "error",
        message:
          "EasyEyes does not support spreadsheets with multiple tables (or “sheets”). It only accepts spreadsheets with one table (or “sheet”).",
      }),
    ]);
    // No blocks were generated.
    expect(callback.mock.calls[0][7]).toEqual([]);
  });

  it("reports an unsupported extension", async () => {
    const errors: Alert[] = [];
    const callback = jest.fn();

    await preprocessExperimentFile(
      new File(["block,,1"], "experiment.xls"),
      {},
      errors,
      {},
      false,
      callback,
    );

    expect(callback.mock.calls[0][8]).toEqual([
      expect.objectContaining({ name: "Unsupported spreadsheet format" }),
    ]);
  });

  it.each(["experiment.ods", "experiment.rtf"])(
    "stops a CSV renamed to %s at a fatal alert",
    async (fileName) => {
      const errors: Alert[] = [];
      const callback = jest.fn();

      await preprocessExperimentFile(
        new File(["block,,1\nconditionName,,A\n"], fileName),
        {},
        errors,
        {},
        false,
        callback,
      );

      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback.mock.calls[0][8]).toEqual([
        expect.objectContaining({
          name: "Cannot read spreadsheet",
          kind: "error",
        }),
      ]);
      expect(callback.mock.calls[0][7]).toEqual([]);
    },
  );
});
