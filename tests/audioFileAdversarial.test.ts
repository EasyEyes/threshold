/**
 * Adversarial filename boundaries for the shared audio helpers.
 * @jest-environment node
 */
import {
  hasAudioExtension,
  stripAudioExtension,
} from "../components/audioFile";

describe("audio filename extension boundaries", () => {
  it.each(["wav", "aac"])(
    "rejects the extensionless filename %s without truncating it",
    (name) => {
      expect(hasAudioExtension(name)).toBe(false);
      expect(stripAudioExtension(name)).toBe(name);
    },
  );
});
