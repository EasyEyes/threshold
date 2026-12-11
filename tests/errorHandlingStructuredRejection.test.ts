/**
 * @jest-environment jsdom
 *
 * psychojs rejects with a plain `{ origin, context, error }` envelope
 * (e.g. MultiStairHandler._prepareStaircases). The envelope itself has no
 * `message` or `stack`, so the crash handler filed it as an EMPTY rejection:
 * scheduler left running, no dialog, no saved error — the participant sat on
 * the block's instruction page forever. Found by the table fuzzer:
 * thresholdBeta=0 makes jsQUEST throw "Query value 0.7 lies outside of
 * range" while the staircases are prepared, before the first trial.
 */

import { beforeEach, describe, expect, jest, test } from "@jest/globals";

const mockStatus: { terminated: boolean; currentFunction?: string } = {
  terminated: false,
};
const addData = jest.fn();
const schedulerStop = jest.fn();
const guiDialog = jest.fn();

jest.mock("../components/globalPsychoJS", () => ({
  psychoJS: {
    _experiment: {
      addData,
      nextEntry: jest.fn(),
      save: jest.fn(),
      _thisEntry: {},
    },
    _scheduler: { stop: schedulerStop },
    _gui: { dialog: guiDialog },
    experiment: {
      addData,
      nextEntry: jest.fn(),
      save: jest.fn(),
      _thisEntry: {},
    },
  },
}));
jest.mock("../components/global", () => ({ status: mockStatus }));
jest.mock("../components/lifetime.js", () => ({
  quitPsychoJS: jest.fn(),
}));
jest.mock("../components/sentry", () => ({
  captureError: jest.fn(),
}));
jest.mock("sweetalert2", () => ({
  __esModule: true,
  default: { isVisible: () => false, close: jest.fn() },
}));
jest.mock("../components/errorContext.js", () => ({
  buildErrorContext: () => ({}),
}));
jest.mock("../components/runtimeErrorMessage.js", () => ({
  formatErrorContextAsText: () => "",
}));
jest.mock("../components/multiple-displays/utils.ts", () => ({
  setRcBoundaryWarningHandler: jest.fn(),
}));
jest.mock("../components/simulatedState", () => ({
  simulateActive: false,
  setEEState: jest.fn(),
}));
jest.mock("../components/utils.js", () => ({
  showCursor: jest.fn(),
}));

import { buildWindowErrorHandling } from "../components/errorHandling.js";

/** The event a browser fires for a psychojs envelope rejection. */
const envelope = (error: unknown) =>
  ({
    reason: {
      origin: "MultiStairHandler._prepareStaircases",
      context: "when preparing the staircases",
      error,
    },
  }) as unknown as PromiseRejectionEvent;

beforeEach(() => {
  jest.clearAllMocks();
  mockStatus.terminated = false;
  buildWindowErrorHandling({ read: () => [false] });
});

const dialogError = () =>
  (guiDialog.mock.calls[0][0] as { error: string }).error;

describe("window.onunhandledrejection — psychojs {origin, context, error} envelopes", () => {
  test("a nested Error cause crashes the study and names both cause and site", () => {
    const ret = window.onunhandledrejection!(
      envelope(
        new Error(
          "Query value 0.7 lies outside of range. Extrapolation is not supported.",
        ),
      ),
    );

    expect(ret).toBe(true);
    expect(schedulerStop).toHaveBeenCalledTimes(1);
    expect(guiDialog).toHaveBeenCalledTimes(1);
    expect(guiDialog.mock.calls[0][0]).toEqual(
      expect.objectContaining({ showOK: true }),
    );
    expect(dialogError()).toContain("Query value 0.7 lies outside of range");
    expect(dialogError()).toContain("MultiStairHandler._prepareStaircases");
    expect(dialogError()).toContain("when preparing the staircases");
    expect(addData).toHaveBeenCalledWith("error", expect.anything());
    expect(addData).not.toHaveBeenCalledWith(
      "warning",
      expect.stringContaining("Skipped empty promise rejection"),
    );
    // Saved for the scientist too: the crash row carries cause and site.
    expect(document.body.getAttribute("data-error")).toContain(
      "MultiStairHandler._prepareStaircases",
    );
  });

  test("a nested string cause (validation throws) is the crash message", () => {
    const ret = window.onunhandledrejection!(
      envelope("each condition should include a startVal field"),
    );

    expect(ret).toBe(true);
    expect(schedulerStop).toHaveBeenCalledTimes(1);
    expect(dialogError()).toContain(
      "each condition should include a startVal field",
    );
    expect(dialogError()).toContain("when preparing the staircases");
  });

  test("ADVERSARIAL: a nested cause that is error-LIKE but not an Error instance (serialized / cross-realm) still crashes the study", () => {
    // Errors that crossed JSON/postMessage/an iframe boundary arrive as plain
    // objects {name, message, stack}; `instanceof Error` is false for them.
    const ret = window.onunhandledrejection!(
      envelope({
        name: "TypeError",
        message: "Cannot read properties of undefined (reading 'x')",
        stack:
          "TypeError: ... at foo (https://run.pavlovia.org/experiment/js/threshold.min.js:1:1)",
      }),
    );

    expect(ret).toBe(true);
    expect(schedulerStop).toHaveBeenCalledTimes(1);
    expect(dialogError()).toContain("reading 'x'");
    expect(dialogError()).toContain("MultiStairHandler._prepareStaircases");
  });

  test("GREEN preservation: truly empty rejections are still only warned about", () => {
    for (const reason of [undefined, null, {}]) {
      jest.clearAllMocks();
      mockStatus.terminated = false;
      buildWindowErrorHandling({ read: () => [false] });

      const ret = window.onunhandledrejection!({
        reason,
      } as PromiseRejectionEvent);

      expect(ret).toBe(true);
      expect(schedulerStop).not.toHaveBeenCalled();
      expect(guiDialog).not.toHaveBeenCalled();
      expect(addData).toHaveBeenCalledWith(
        "warning",
        expect.stringContaining("Skipped empty promise rejection"),
      );
    }
  });
});
