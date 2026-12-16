import { describe, expect, it } from "@jest/globals";
import { vocoderWordPairOptions } from "../components/vocoderPhraseScript";

describe("vocoderWordPairOptions", () => {
  it("excludes an explicit target word from a masker category", () => {
    expect(
      vocoderWordPairOptions(
        "Baron",
        "#CallSign",
        [],
        ["Arrow", "Baron", "Charlie"],
      ),
    ).toEqual([
      { target: "Baron", masker: "Arrow" },
      { target: "Baron", masker: "Charlie" },
    ]);
  });

  it("excludes an explicit masker word from a target category", () => {
    expect(
      vocoderWordPairOptions("#Color", "Blue", ["Blue", "Green"], []),
    ).toEqual([{ target: "Green", masker: "Blue" }]);
  });

  it("finds a valid pair when only one target word avoids a singleton masker category", () => {
    expect(
      vocoderWordPairOptions("#Color", "#Color", ["Blue", "Green"], ["Blue"]),
    ).toEqual([{ target: "Green", masker: "Blue" }]);
  });

  it("allows equal explicit words because neither is drawn from a category", () => {
    expect(vocoderWordPairOptions("Ready", "Ready", [], [])).toEqual([
      { target: "Ready", masker: "Ready" },
    ]);
  });

  it("returns no options when a category pair cannot differ", () => {
    expect(vocoderWordPairOptions("#CallSign", "Baron", ["Baron"], [])).toEqual(
      [],
    );
    expect(vocoderWordPairOptions("Baron", "#CallSign", [], ["Baron"])).toEqual(
      [],
    );
    expect(
      vocoderWordPairOptions("#Color", "#Color", ["Blue"], ["Blue"]),
    ).toEqual([]);
  });
});
