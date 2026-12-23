import { describe, expect, it } from "@jest/globals";
import {
  parseSoundBackground,
  parseSoundBackgroundDuring,
  soundBackgroundGainDb,
  soundBackgroundResourceRequest,
  matchingSoundBackgroundArchiveEntries,
  soundBackgroundMediaPath,
  UNCALIBRATED_FULL_SCALE_DBSPL,
} from "../components/soundBackgroundRef";

describe("soundBackground", () => {
  it("reads an explicitly named file inside a folders zip", () => {
    expect(parseSoundBackground("cafe/noise.wav")).toEqual({
      kind: "archive",
      folder: "cafe",
      file: "noise.wav",
    });
    expect(parseSoundBackground(" cafe.zip/noise.aac ")).toEqual({
      kind: "archive",
      folder: "cafe",
      file: "noise.aac",
    });
  });

  it("treats a bare audio filename as a loose sound", () => {
    const ref = parseSoundBackground("noise.wav");
    expect(ref).toEqual({ kind: "loose", file: "noise.wav" });
    expect(soundBackgroundMediaPath(ref!)).toBe("sounds/noise.wav");
    expect(soundBackgroundResourceRequest("cafe/noise.wav")).toEqual({
      ref: { kind: "archive", folder: "cafe", file: "noise.wav" },
      looseFile: null,
      archiveFolder: "cafe",
    });
  });

  it("rejects unsupported or unsafe references instead of ignoring them", () => {
    expect(parseSoundBackground("noise.mp3")).toBeNull();
    expect(parseSoundBackground("cafe/../noise.wav")).toBeNull();
  });

  it("requires one exact archive member, allowing one wrapping directory", () => {
    expect(
      matchingSoundBackgroundArchiveEntries(
        ["cafe/noise.wav", "cafe/other.aac"],
        "noise.wav",
      ),
    ).toEqual(["cafe/noise.wav"]);
    expect(
      matchingSoundBackgroundArchiveEntries(
        ["one/noise.wav", "two/noise.wav"],
        "noise.wav",
      ),
    ).toHaveLength(2);
    expect(
      matchingSoundBackgroundArchiveEntries(["cafe/noise.aac"], "noise.wav"),
    ).toEqual([]);
  });

  it("plays nothing when the cell is blank", () => {
    expect(parseSoundBackground("")).toBeNull();
    expect(parseSoundBackground("   ")).toBeNull();
    expect(parseSoundBackground(undefined)).toBeNull();
  });

  it("uses the calibrated full-scale level when the computer was calibrated", () => {
    expect(soundBackgroundGainDb(65, 80)).toBe(-15);
    expect(soundBackgroundGainDb("70", 80)).toBe(-10);
  });

  it("stays audible when the computer was not calibrated", () => {
    expect(soundBackgroundGainDb(65, undefined)).toBe(
      65 - UNCALIBRATED_FULL_SCALE_DBSPL,
    );
    expect(soundBackgroundGainDb("", undefined)).toBe(
      40 - UNCALIBRATED_FULL_SCALE_DBSPL,
    );
    expect(soundBackgroundGainDb(75, undefined)).toBe(
      soundBackgroundGainDb(65, undefined) + 10,
    );
  });

  it("plays during the one phase soundBackgroundDuring selects", () => {
    expect(parseSoundBackgroundDuring("preStimulus")).toEqual(
      new Set(["preStimulus"]),
    );
    expect(parseSoundBackgroundDuring(" Stimulus ")).toEqual(
      new Set(["stimulus"]),
    );
  });

  it("plays during the response when soundBackgroundDuring is blank or unknown", () => {
    expect(parseSoundBackgroundDuring("")).toEqual(new Set(["response"]));
    expect(parseSoundBackgroundDuring(undefined)).toEqual(
      new Set(["response"]),
    );
    expect(parseSoundBackgroundDuring("always")).toEqual(new Set(["response"]));
  });
});
