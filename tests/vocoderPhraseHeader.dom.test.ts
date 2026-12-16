/**
 * @jest-environment jsdom
 */
import { describe, it, expect, beforeEach, jest } from "@jest/globals";
import { marked } from "marked";

beforeEach(() => {
  (globalThis as any).marked = marked;
  jest.resetModules();
  document.body.innerHTML = "";
  jest.doMock("../components/rng", () => ({
    __esModule: true,
    random: jest.fn(() => 0.5),
  }));
  jest.doMock("merge-audio-buffers", () => ({
    __esModule: true,
    default: jest.fn(),
  }));
  jest.doMock("../components/global", () => ({
    __esModule: true,
    soundCalibrationResults: { current: {} },
  }));
  jest.doMock("../components/soundTest", () => ({
    __esModule: true,
    calculateDBFromRMS: jest.fn(),
    getGainValue: jest.fn(),
    getMaxValueOfAbsoluteValueOfBuffer: jest.fn(),
  }));
  jest.doMock("../components/soundUtils", () => ({
    __esModule: true,
    adjustSoundDbSPL: jest.fn(),
    audioCtx: {},
    loadVocoderPhraseSoundFiles: jest.fn(),
    setWaveFormToZeroDbSPL: jest.fn(),
  }));
});

describe("vocoderPhraseSetupClickableCategory response header", () => {
  it("keeps earlier category selections visible when another is clicked", async () => {
    const { vocoderPhraseSetupClickableCategory }: any = await import(
      "../components/vocoderPhrase"
    );
    const responseRegister = {
      current: null,
      onsetTime: 0,
      clickTime: [],
    };
    vocoderPhraseSetupClickableCategory(
      {
        chosen: {},
        all: {
          Color: ["Blue", "Green"],
          Number: ["One", "Two"],
        },
      },
      responseRegister,
    );
    const items = Array.from(
      document.querySelectorAll(".vocoder-phrase-category-item"),
    ) as HTMLElement[];
    items[0].click(); // Color -> Blue
    items[2].click(); // Number -> One
    const header = document.getElementById("vocoder-phrase-header")!;
    expect(header.textContent).toContain("Blue");
    expect(header.textContent).toContain("One");
    expect(header.textContent).not.toContain("{Color}");
    expect(header.textContent).not.toContain("{Number}");
  });

  it("keeps literal underscore names visible in labels and header substitution", async () => {
    const { vocoderPhraseSetupClickableCategory }: any = await import(
      "../components/vocoderPhrase"
    );
    const { resolveVocoderPhraseSpec, VOCODER_TARGET_PHRASE }: any =
      await import("../components/vocoderPhraseScript");
    const phrase = resolveVocoderPhraseSpec(
      "__proto__ #__proto__",
      VOCODER_TARGET_PHRASE,
    );
    const responseRegister = { current: null, onsetTime: 0, clickTime: [] };
    vocoderPhraseSetupClickableCategory(
      {
        chosen: {},
        all: { ["__proto__"]: ["__proto__", "Arrow"] },
      },
      responseRegister,
      phrase.display,
    );
    const header = document.getElementById("vocoder-phrase-header")!;
    expect(header.textContent).toContain("__proto__");
    expect(
      document.querySelector(".vocoder-phrase-category-title")!.textContent,
    ).toBe("__proto__");
    const first = document.querySelector(
      ".vocoder-phrase-category-item",
    ) as HTMLElement;
    first.click();
    expect(header.textContent).not.toContain("{__proto__}");
    expect(header.textContent).toContain("__proto__");
  });

  it("renders markdown in the custom target phrase header", async () => {
    const { vocoderPhraseSetupClickableCategory }: any = await import(
      "../components/vocoderPhrase"
    );
    const responseRegister = { current: null, onsetTime: 0, clickTime: [] };
    vocoderPhraseSetupClickableCategory(
      {
        chosen: {},
        all: { Color: ["Blue", "Green"] },
      },
      responseRegister,
      "**Ready** {Color}",
    );
    const header = document.getElementById("vocoder-phrase-header")!;
    expect(header.innerHTML).toContain("<strong>Ready</strong>");
  });
});
