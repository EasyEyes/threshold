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

describe("vocoder response grid lifetime", () => {
  it("removes only its own grid and ignores stale input after a repeated cleanup", async () => {
    const {
      vocoderPhraseSetupClickableCategory: open,
      vocoderPhraseRemoveClickableCategory: close,
    } = await import("../components/vocoderPhrase");
    const register = { current: [], onsetTime: 1, clickTime: [] };
    const categories = { chosen: {}, all: { Color: ["Blue"] } };
    open(categories, register);
    const oldItem = document.querySelector<HTMLElement>(
      ".vocoder-phrase-category-item",
    )!;
    const host = document.createElement("div");
    document.body.append(host);
    const { createElement } = await import("react");
    const { flushSync } = await import("react-dom");
    const { mountParticipantApp } = await import("../src/app/bootstrap");
    const app = mountParticipantApp(host)!;
    const clicked = jest.fn();
    flushSync(() =>
      app.render(
        createElement(
          "button",
          { className: "responseScreen", onClick: clicked },
          "Next response",
        ),
      ),
    );
    const next = host.querySelector("button")!;
    oldItem.click();
    expect(register.current).toEqual(["Color_Blue"]);
    close(register);
    expect(register).toEqual({ current: [], onsetTime: 0, clickTime: [] });
    expect(oldItem.isConnected).toBe(false);
    register.onsetTime = 2;
    close(register);
    expect(register.onsetTime).toBe(2);
    expect(next.isConnected).toBe(true);
    next.click();
    expect(clicked).toHaveBeenCalledTimes(1);
    app.unmount();
    open(categories, register);
    oldItem.click();
    expect(register.clickTime).toHaveLength(0);
    document
      .querySelector<HTMLElement>(".vocoder-phrase-category-item")!
      .click();
    expect(register.clickTime).toHaveLength(1);
  });

  it("disposes the current grid on termination and leaves other responses intact", async () => {
    const { vocoderPhraseSetupClickableCategory: open } = await import(
      "../components/vocoderPhrase"
    );
    const { disposeStudyInteractions } = await import(
      "../components/interaction/termination"
    );
    const register = { current: [], onsetTime: 0, clickTime: [] };
    open({ chosen: {}, all: { Color: ["Blue"] } }, register);
    const stale = document.querySelector<HTMLElement>(
      ".vocoder-phrase-category-item",
    )!;
    open({ chosen: {}, all: { Color: ["Green"] } }, register);
    expect(stale.isConnected).toBe(false);
    stale.click();
    expect(register.clickTime).toHaveLength(0);
    disposeStudyInteractions();
    expect(document.querySelector("#responseScreen")).toBeNull();
  });
});
