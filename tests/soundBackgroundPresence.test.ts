/**
 * soundBackground resource-selection contracts. Bare filenames consult only
 * the loose-sounds pool; archive folders are never inferred from their stem.
 */
import { checkSoundBackgroundPresence } from "../preprocess/experimentFileChecks";

const listing = (type: string, names: string[], localNames: string[] = []) =>
  ({
    type,
    remote: { kind: "ready", names },
    localNames,
  }) as any;

const unavailable = (type: string, localNames: string[] = []) =>
  ({
    type,
    remote: { kind: "failed", error: new Error("offline") },
    localNames,
  }) as any;

const check = (value: string, sounds = listing("sounds", [])) =>
  checkSoundBackgroundPresence([value], sounds);

describe("checkSoundBackgroundPresence", () => {
  it("reports a missing loose sound with an explicit-archive migration hint", () => {
    const errors = check("siren.wav");
    expect(errors).toHaveLength(1);
    expect(errors[0].name).toBe("Sound file not found");
    expect(errors[0].hint).toContain("siren.zip/siren.wav");
  });

  it("uses an available loose sound without inspecting same-stem archives", () => {
    expect(check("siren.wav", listing("sounds", ["siren.wav"]))).toEqual([]);
  });

  it("never treats an unavailable sounds list as an empty list", () => {
    const errors = check("siren.wav", unavailable("sounds"));
    expect(errors).toHaveLength(1);
    expect(errors[0].code).toBe("RESOURCE_LISTING_UNAVAILABLE");
  });

  it("accepts an explicitly named archive folder through the folder checks, not as a loose file", () => {
    const refErrors = check("cafe/noise.wav");
    expect(refErrors).toEqual([]);
  });
});
