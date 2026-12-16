/**
 * Adversarial review: targetSoundChannels has no compiler range check.
 *
 * Glossary targetKind=vocoderPhrase takes targetSoundChannels of the 16
 * channels of every word (default 9). Runtime populateTargetIndices draws that
 * many unique indices from 0..15 via a rejection loop, so >16 never
 * terminates, and a negative value crashes `[...Array(n)]`. Both currently
 * compile.
 *
 * @jest-environment node
 */
import Papa from "papaparse";
import { describe, it, expect, beforeAll } from "@jest/globals";
import { loadGlossaryForTests } from "./helpers/glossary";
import { ExperimentTable } from "../preprocess/experimentTable";
import { validateExperimentTable } from "../preprocess/validateExperimentTable";

beforeAll(async () => {
  await loadGlossaryForTests();
});

const alertsFor = (targetSoundChannels: string) => {
  const csv = `_about,vocoder channel range,
block,,1
conditionName,,A
targetKind,,vocoderPhrase
targetTask,,identify
thresholdParameter,,targetSoundDBSPL
targetSoundFolder,,Target
maskerSoundFolder,,Masker
targetSoundChannels,,${targetSoundChannels}`;
  const p = Papa.parse(csv, { skipEmptyLines: true });
  return validateExperimentTable(
    new ExperimentTable(p.data as readonly (readonly string[])[]),
  );
};

describe("targetSoundChannels range", () => {
  it("rejects values outside the 16 available channels", () => {
    for (const value of ["17", "-1"]) {
      const alerts = alertsFor(value);
      expect(
        alerts.some(
          (a) =>
            a.parameters.includes("targetSoundChannels") && a.kind === "error",
        ),
      ).toBe(true);
    }
  });

  it("rejects zero channels because the target would be silent", () => {
    const alerts = alertsFor("0");
    expect(
      alerts.some(
        (a) =>
          a.name === "Out-of-range targetSoundChannels" && a.kind === "error",
      ),
    ).toBe(true);
  });

  it("checks channels against a shadowed duplicate targetKind row", () => {
    const csv = `_about,vocoder duplicate kind,
block,,1
conditionName,,A
maskerSoundFolder,,Masker
targetKind,,vocoderPhrase
targetKind,,letter
targetSoundChannels,,17
targetSoundFolder,,Target
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`;
    const p = Papa.parse(csv, { skipEmptyLines: true });
    const alerts = validateExperimentTable(
      new ExperimentTable(p.data as readonly (readonly string[])[]),
    );
    expect(
      alerts.some(
        (a) =>
          a.name === "Out-of-range targetSoundChannels" && a.kind === "error",
      ),
    ).toBe(true);
  });

  it("rejects an out-of-range value in a duplicated targetSoundChannels row", () => {
    const csv = `_about,vocoder duplicate range,
block,,1
conditionName,,A
maskerSoundFolder,,Masker
targetKind,,vocoderPhrase
targetSoundChannels,,17
targetSoundChannels,,9
targetSoundFolder,,Target
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`;
    const p = Papa.parse(csv, { skipEmptyLines: true });
    const alerts = validateExperimentTable(
      new ExperimentTable(p.data as readonly (readonly string[])[]),
    );
    expect(
      alerts.some(
        (a) =>
          a.name === "Out-of-range targetSoundChannels" && a.kind === "error",
      ),
    ).toBe(true);
  });
});
