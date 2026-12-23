/**
 * Adversarial raw-source resource references.
 * @jest-environment node
 */
import {
  collectResourceTokens,
  isResourceReferenced,
} from "../preprocess/exportBeforeCompile";

describe("raw source soundBackground archive references", () => {
  it("includes the ZIP when a valid archive member filename contains a comma", () => {
    const tokens = collectResourceTokens([
      ["soundBackground", "", "cafe/alarm,ring.wav"],
    ]);

    expect(isResourceReferenced(tokens, "cafe.zip")).toBe(true);
  });
});
