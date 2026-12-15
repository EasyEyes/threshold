/**
 * @jest-environment node
 */
import * as fs from "fs";
import * as path from "path";

import { preprocessExperimentFile } from "../preprocess/main";
import type { Alert } from "../preprocess/alerts";

const fixture = (name: string) =>
  new File(
    [fs.readFileSync(path.join(__dirname, "fixtures/spreadsheets", name))],
    name,
  );

describe("preprocessExperimentFile spreadsheet formats", () => {
  it.each(["numbers", "xlsx", "ods"])(
    "stops a .%s with two tables at a fatal alert",
    async (format) => {
      const errors: Alert[] = [];
      const callback = jest.fn();

      await preprocessExperimentFile(
        fixture(`minimal-two-tables.${format}`),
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
    },
  );

  it("reports an unsupported extension", async () => {
    const errors: Alert[] = [];
    const callback = jest.fn();

    await preprocessExperimentFile(
      new File(["block,,1"], "experiment.rtf"),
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

  it("stops a CSV renamed to .ods at a fatal alert", async () => {
    const errors: Alert[] = [];
    const callback = jest.fn();

    await preprocessExperimentFile(
      new File(["block,,1\nconditionName,,A\n"], "experiment.ods"),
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
  });
});
