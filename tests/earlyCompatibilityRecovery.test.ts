/**
 * @jest-environment jsdom
 *
 * The early gate can reject before any interaction, but the report page still
 * settles it: a participant who resolves the report on the page (e.g. by
 * correcting the browser name) gets `proceedBool: true` and must continue
 * into the normal flow. That continuation previously had only a source-text
 * assertion, so a stale report page left mounted (or an early `return`) would
 * have gone unnoticed until a real participant was stranded.
 */
import { runDeviceCompatibilityFlow } from "../components/compatibilityFlow";
import { status } from "../components/global";
import * as sound from "../components/soundOutput";

const decisiveNeeds = ["_needBrowser"];
const decisiveEvaluation = {
  proceed: false,
  promptRefresh: false,
  unmetNeeds: decisiveNeeds,
};
const compatibleEvaluation = {
  proceed: true,
  promptRefresh: false,
  unmetNeeds: [],
};
const decisiveRejection = {
  notes: [],
  proceed: false,
  promptRefresh: false,
  unmetNeeds: decisiveNeeds,
  evaluation: decisiveEvaluation,
};
const compatibleVerdict = {
  notes: [],
  proceed: true,
  promptRefresh: false,
  unmetNeeds: compatibleEvaluation.unmetNeeds,
  evaluation: compatibleEvaluation,
};

jest.mock("../components/utils", () => ({
  isFullscreen: jest.fn(() => false),
  requestFullscreenSafe: jest.fn(async () => true),
}));
jest.mock("../components/useCalibration", () => ({
  formCalibrationList: () => [],
  willCalibrateDistance: () => false,
}));
jest.mock("../components/headphoneCheck", () => ({
  _needSoundOutput: { current: "" },
  headphoneCheckIsNeeded: () => false,
  renderHeadphoneCheckSummary: () => "",
  runHeadphoneCheck: async () => null,
}));

// First evaluation (the gate) is decisive; every later evaluation passes,
// modelling a participant who fixed the reported problem on the report page.
jest.mock("../components/compatibilityCheck", () => {
  const actual = jest.requireActual("../components/compatibilityCheck");
  return {
    ...actual,
    checkSystemCompatibility: jest.fn(),
    displayCompatibilityMessage: jest.fn(),
    hideCompatibilityMessage: jest.fn(),
  };
});

jest.mock("../components/titlePage.js", () => ({
  showTitlePage: jest.fn(async () => {}),
}));
jest.mock("../components/compatibilityUI", () => ({
  ...jest.requireActual("../components/compatibilityUI"),
  summarizeKnownDeviceFacts: jest.fn(() => []),
}));
jest.mock("../components/simulatedState.ts", () => ({
  simulateActive: true,
  SIM_PHASE: { COMPATIBILITY: "compatibility", INSTRUCTIONS: "instructions" },
  publishPhaseEntered: jest.fn(),
  publishResponseAffordance: jest.fn(),
  setEEState: jest.fn(),
  publishSummary: jest.fn(),
  publishBlockEnd: jest.fn(),
}));
jest.mock("../components/global", () => ({
  status: {
    currentFunction: "",
    terminated: false,
    compatibilityUnmetNeeds: [],
  },
}));
jest.mock("../components/readPhrases", () => ({
  readi18nPhrases: (key: string) => key,
}));

import {
  checkSystemCompatibility,
  displayCompatibilityMessage,
  hideCompatibilityMessage,
} from "../components/compatibilityCheck";
import { showTitlePage } from "../components/titlePage.js";
import { summarizeKnownDeviceFacts } from "../components/compatibilityUI";
import { publishPhaseEntered } from "../components/simulatedState.ts";

const flowArgs = () =>
  ({
    paramReader: { read: () => [] },
    rc: { language: { value: "en" }, keypadHandler: {} },
    psychoJS: {},
    measureMeters: undefined,
    keypad: { handler: {} },
    KeypadHandler: function () {},
    _key_resp_event_handlers: { current: [] },
    _key_resp_allKeys: { current: [] },
    ConnectionManager: { handler: null },
    ConnectionManagerDisplay: null,
    getConnectionManagerDisplay: null,
    handleLanguageChangeForConnectionManagerDisplay: null,
    keypadRequiredInExperiment: false,
    needPhoneSurveyRef: { current: false },
    needComputerSurveyBoolRef: { current: false },
    EasyEyesPeer: null,
    quitPsychoJS: jest.fn(),
  }) as any;

// Mirrors the real displayCompatibilityMessage settlement shape: every
// result carries the report page's own verdict fields.
const reportResult = (
  proceedBool: boolean,
  unmetNeeds: string[] = [],
  evaluation = compatibleEvaluation,
) => ({
  proceedButtonClicked: true,
  proceedBool,
  mic: {},
  loudspeaker: {},
  gotLoudspeakerMatchBool: false,
  terminationLabel: "",
  unmetNeeds,
  evaluation,
});

// The preview page (real DOM) waits for its "Run tests" click, exactly as it
// does for a participant; click whatever advance button is on screen until
// the flow settles.
const settleFlow = async (flow: Promise<any>) => {
  let done = false;
  const tracked = flow.then((result) => {
    done = true;
    return result;
  });
  for (let i = 0; i < 200 && !done; i++) {
    const button = document.querySelector(
      ".btn-success",
    ) as HTMLButtonElement | null;
    if (button) button.click();
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return tracked;
};

beforeEach(() => {
  (status as any).terminated = false;
  (status as any).currentFunction = "";
  jest.clearAllMocks();
  (showTitlePage as jest.Mock).mockImplementation(async () => {});
});

test("E8: cancelled block-zero setup cannot start a session watch or advance", async () => {
  (checkSystemCompatibility as jest.Mock).mockResolvedValue(compatibleVerdict);
  (displayCompatibilityMessage as jest.Mock).mockResolvedValue(
    reportResult(true),
  );
  const page = jest
    .spyOn(sound, "runSoundOutputBlock0Page")
    .mockResolvedValue(false);
  const watch = jest.spyOn(sound, "startSoundOutputReconnectWatch");
  try {
    const result = await settleFlow(runDeviceCompatibilityFlow(flowArgs()));
    expect(page).toHaveBeenCalledTimes(1);
    expect(watch).not.toHaveBeenCalled();
    expect(result.proceedBool).toBe(false);
  } finally {
    jest.restoreAllMocks();
  }
});

describe("early rejection that the report page settles", () => {
  it("continues into the flow and unmounts the report instead of stranding the participant", async () => {
    (checkSystemCompatibility as jest.Mock)
      .mockResolvedValueOnce(decisiveRejection)
      .mockResolvedValue(compatibleVerdict);
    (displayCompatibilityMessage as jest.Mock).mockResolvedValue(
      reportResult(true),
    );

    const result = await settleFlow(runDeviceCompatibilityFlow(flowArgs()));

    expect(result.proceedBool).toBe(true);
    expect(hideCompatibilityMessage).toHaveBeenCalledTimes(1);
    // The gate's report is dismissed BEFORE the title page, so the
    // participant never sees the two pages stacked.
    expect(
      (hideCompatibilityMessage as jest.Mock).mock.invocationCallOrder[0],
    ).toBeLessThan((showTitlePage as jest.Mock).mock.invocationCallOrder[0]);
    // And the flow continued: the title page ran and the study was not
    // terminated with the gate's needs as the verdict.
    expect(showTitlePage).toHaveBeenCalledTimes(1);
    expect(result.unmetNeeds).toEqual([]);
    expect(checkSystemCompatibility).toHaveBeenCalledTimes(2);
    expect(summarizeKnownDeviceFacts).toHaveBeenCalledTimes(1);
    expect(summarizeKnownDeviceFacts).toHaveBeenCalledWith(
      compatibleEvaluation,
      "en",
    );
    expect(
      (displayCompatibilityMessage as jest.Mock).mock.calls[0].at(-1),
    ).toBe(decisiveEvaluation);
  }, 20_000);

  it("returns the rejection with its needs and never starts the flow", async () => {
    (checkSystemCompatibility as jest.Mock).mockResolvedValueOnce(
      decisiveRejection,
    );
    (displayCompatibilityMessage as jest.Mock).mockResolvedValue(
      reportResult(false, ["_needBrowser"]),
    );

    const result = await settleFlow(runDeviceCompatibilityFlow(flowArgs()));

    // The report must settle the GATE's verdict, not silently re-evaluate it:
    // a second evaluation could differ and would re-run the device checks.
    expect(checkSystemCompatibility).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      proceedButtonClicked: true,
      proceedBool: false,
      terminationLabel: "",
      unmetNeeds: ["_needBrowser"],
    });
    expect(hideCompatibilityMessage).not.toHaveBeenCalled();
    expect(showTitlePage).not.toHaveBeenCalled();
    expect(summarizeKnownDeviceFacts).not.toHaveBeenCalled();
    expect(
      (displayCompatibilityMessage as jest.Mock).mock.calls[0].at(-1),
    ).toBe(decisiveEvaluation);
  }, 20_000);

  it("keeps the gate's needs when the participant is terminated during the evaluation", async () => {
    (checkSystemCompatibility as jest.Mock).mockImplementationOnce(async () => {
      (status as any).terminated = true;
      return decisiveRejection;
    });

    const result = await runDeviceCompatibilityFlow(flowArgs());

    expect(result).toMatchObject({
      proceedBool: false,
      unmetNeeds: ["_needBrowser"],
    });
    expect(displayCompatibilityMessage).not.toHaveBeenCalled();
  }, 20_000);

  it("publishes the compatibility phase again after the title page", async () => {
    (checkSystemCompatibility as jest.Mock).mockResolvedValueOnce(
      decisiveRejection,
    );
    (displayCompatibilityMessage as jest.Mock).mockResolvedValue(
      reportResult(true),
    );

    await settleFlow(runDeviceCompatibilityFlow(flowArgs()));

    const publishes = (publishPhaseEntered as jest.Mock).mock.calls.map(
      (call) => call[0],
    );
    expect(publishes).toEqual(["compatibility", "compatibility"]);
    // The gate announces compatibility, the title page intervenes, then the
    // preview page re-announces it. Dropping the second publish strands the
    // simulated participant in the instructions phase.
    expect(
      (publishPhaseEntered as jest.Mock).mock.invocationCallOrder[1],
    ).toBeGreaterThan((showTitlePage as jest.Mock).mock.invocationCallOrder[0]);
  }, 20_000);
});
