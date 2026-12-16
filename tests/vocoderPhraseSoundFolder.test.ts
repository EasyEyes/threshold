/**
 * Compile-time check: targetKind=vocoderPhrase requires a non-empty
 * targetSoundFolder. Without it the run crashes at the first vocoder trial
 * ("Cannot read properties of undefined (reading 'Ready')").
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

const parse = (csv: string): ExperimentTable => {
  const p = Papa.parse(csv, { skipEmptyLines: true });
  return new ExperimentTable(p.data as readonly (readonly string[])[]);
};

const BASE = `_about,vocoder test,
block,,1
conditionName,,A
targetKind,,vocoderPhrase
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`;

describe("vocoderPhrase requires targetSoundFolder and maskerSoundFolder", () => {
  it("errors for both missing folders", () => {
    const alerts = validateExperimentTable(parse(BASE));
    const targetAlert = alerts.find((a) => /targetSoundFolder/i.test(a.name));
    const maskerAlert = alerts.find((a) => /maskerSoundFolder/i.test(a.name));
    expect(targetAlert).toBeDefined();
    expect(targetAlert!.parameters).toEqual(
      expect.arrayContaining(["targetKind", "targetSoundFolder"]),
    );
    expect(targetAlert!.message).toMatch(/vocoderPhrase/i);
    expect(maskerAlert).toBeDefined();
    expect(maskerAlert!.parameters).toEqual(
      expect.arrayContaining(["targetKind", "maskerSoundFolder"]),
    );
  });

  it("errors when only maskerSoundFolder is missing", () => {
    const alerts = validateExperimentTable(
      parse(`${BASE}\ntargetSoundFolder,,vocoder-target`),
    );
    expect(alerts.some((a) => /maskerSoundFolder/i.test(a.name))).toBe(true);
    expect(alerts.some((a) => /targetSoundFolder/i.test(a.name))).toBe(false);
  });

  it("flags a missing folder in a duplicated row", () => {
    const alerts = validateExperimentTable(
      parse(
        `${BASE}\nmaskerSoundFolder,,\nmaskerSoundFolder,,vocoder-masker\ntargetSoundFolder,,vocoder-target`,
      ),
    );
    const alert = alerts.find((a) => /maskerSoundFolder/i.test(a.name));
    expect(alert).toBeDefined();
    // The hint must identify which duplicate copy is empty; otherwise the
    // scientist may delete the valid copy and hit the same error again.
    expect(alert!.hint).toMatch(/instance\s*1/i);
  });

  it("passes when both folders are set", () => {
    const alerts = validateExperimentTable(
      parse(
        `${BASE}\ntargetSoundFolder,,vocoder-target\nmaskerSoundFolder,,vocoder-masker`,
      ),
    );
    expect(alerts.filter((a) => /SoundFolder/i.test(a.name))).toEqual([]);
  });

  it("still flags targetKind=sound with an empty folder", () => {
    const csv = `_about,sound test,
block,,1
conditionName,,A
targetKind,,sound
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`;
    const alerts = validateExperimentTable(parse(csv));
    expect(alerts.some((a) => /requires targetSoundFolder/i.test(a.name))).toBe(
      true,
    );
  });
});
