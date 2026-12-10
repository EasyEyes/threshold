/**
 * @jest-environment node
 *
 * A sound-identify block whose sound folder yielded no playable files used to
 * die mid-response with "Cannot read properties of undefined (reading 'file')"
 * — the participant saw a crash dialog instead of being told what is wrong.
 * The trial setup must say which condition has no sounds.
 */

import { jest, expect, describe, test, beforeEach } from "@jest/globals";

const mockSoundFilesState: { target: Record<string, unknown[]> } = {
  target: {},
};

jest.mock("../components/rng", () => ({ random: () => 0 }));
jest.mock("../components/soundTest", () => ({
  calculateDBFromRMS: () => 0,
  cloneAudioBuffer: (b: unknown) => b,
  getGainValue: () => 1,
  getMaxValueOfAbsoluteValueOfBuffer: () => 1,
}));
jest.mock("../components/global", () => ({
  targetSoundListFiles: {},
  targetSoundListMap: {},
  targetSoundListTrialData: {},
}));
jest.mock("../components/soundUtils", () => ({
  audioCtx: { createBuffer: () => ({ getChannelData: () => [] }) },
  cloneAudioBuffer: (b: unknown) => b,
  initSoundFilesWithPromiseAll: jest.fn(async () => mockSoundFilesState),
  setWaveFormToZeroDbSPL: () => {},
  adjustSoundDbSPL: () => {},
}));

import {
  getSpeechInNoiseTrialData,
  initSpeechInNoiseSoundFiles,
} from "../components/speechInNoise";

beforeEach(() => {
  mockSoundFilesState.target = {};
});

describe("speech-in-noise trial setup", () => {
  test("an empty sound list for the condition is an error, not a TypeError", async () => {
    mockSoundFilesState.target = { A: [] };
    await initSpeechInNoiseSoundFiles([{ block_condition: "A" }]);
    await expect(
      getSpeechInNoiseTrialData("A", 60, 0, 0, false),
    ).rejects.toThrow(/no target sounds/i);
  });

  test("a condition absent from the sound folder is an error too", async () => {
    mockSoundFilesState.target = { B: [{ file: {} }] };
    await initSpeechInNoiseSoundFiles([{ block_condition: "B" }]);
    await expect(
      getSpeechInNoiseTrialData("A", 60, 0, 0, false),
    ).rejects.toThrow(/no target sounds/i);
  });

  test("the message names the condition so the experimenter can fix it", async () => {
    mockSoundFilesState.target = { B: [] };
    await initSpeechInNoiseSoundFiles([{ block_condition: "B" }]);
    await expect(
      getSpeechInNoiseTrialData("Block 3", 60, 0, 0, false),
    ).rejects.toThrow(/Block 3/);
  });
});
