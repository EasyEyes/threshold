/**
 * @jest-environment node
 */
import { describe, expect, it } from "@jest/globals";
import { getFolderNames } from "../preprocess/utils";
import { checkFolderStructureRequests } from "../preprocess/folderStructureCheck";

const parsed = {
  data: [
    ["block", "", "1"],
    ["targetKind", "", "vocoderPhrase"],
    ["targetTask", "", "identify"],
    ["targetSoundFolder", "", "TargetA"],
    ["targetSoundFolder", "", "TargetB"],
    ["maskerSoundFolder", "", "MaskerA"],
    ["maskerSoundFolder", "", "MaskerB"],
    ["targetSoundPhrase", "", "Ready #Color"],
    ["targetSoundPhrase", "", "Ready #Number"],
    ["maskerSoundPhrase", "", "Ready #CallSign"],
  ],
};

describe("getFolderNames folder-structure requests", () => {
  it("validates folder/phrase combinations independently instead of pairing every target with every masker", () => {
    const result = getFolderNames(parsed);
    expect(result.folderStructureRequests).toHaveLength(6);
    expect(result.folderStructureRequests).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          parameter: "targetSoundFolder",
          folderName: "TargetA",
          phrase: "Ready #Color",
        }),
        expect.objectContaining({
          parameter: "targetSoundFolder",
          folderName: "TargetB",
          phrase: "Ready #Number",
        }),
        expect.objectContaining({
          parameter: "maskerSoundFolder",
          folderName: "MaskerA",
          phrase: "Ready #CallSign",
        }),
        expect.objectContaining({
          parameter: "maskerSoundFolder",
          folderName: "MaskerB",
          phrase: "Ready #CallSign",
        }),
      ]),
    );
  });

  it("keeps only the effective condition for cross-folder pair validation", () => {
    expect(getFolderNames(parsed).folderAndTargetKindObjectList).toEqual([
      {
        targetKind: "vocoderPhrase",
        targetTask: "identify",
        targetSoundFolder: "TargetB",
        maskerSoundFolder: "MaskerB",
        targetSoundPhrase: "Ready #Number",
        maskerSoundPhrase: "Ready #CallSign",
      },
    ]);
  });

  it("requests each distinct background archive member once", () => {
    const result = getFolderNames({
      data: [
        [
          "soundBackground",
          "",
          "cafe/noise.wav",
          "cafe/other.wav",
          "cafe/noise.wav",
        ],
      ],
    });

    expect(result.folderStructureRequests).toEqual([
      {
        parameter: "soundBackground",
        folderName: "cafe",
        targetKind: "sound",
        phrase: "",
        soundBackgroundFile: "noise.wav",
      },
      {
        parameter: "soundBackground",
        folderName: "cafe",
        targetKind: "sound",
        phrase: "",
        soundBackgroundFile: "other.wav",
      },
    ]);
  });

  it("propagates folder reader failures instead of silently skipping validation", async () => {
    await expect(
      checkFolderStructureRequests(
        [
          {
            parameter: "targetSoundFolder",
            folderName: "Sounds",
            targetKind: "sound",
            phrase: "",
          },
        ],
        [],
        async () => {
          throw new Error("GitLab unavailable");
        },
      ),
    ).rejects.toThrow("GitLab unavailable");
  });

  it("does not replicate sound-folder requests for irrelevant vocoder phrases", () => {
    const result = getFolderNames({
      data: [
        ["targetKind", "", "sound"],
        ["targetSoundFolder", "", "Sounds"],
        ["targetSoundPhrase", "", "Ready #Color"],
        ["maskerSoundPhrase", "", "Ready #CallSign"],
      ],
    });
    expect(result.folderStructureRequests).toEqual([
      {
        parameter: "targetSoundFolder",
        folderName: "Sounds",
        targetKind: "sound",
        phrase: "",
      },
    ]);
  });
});
