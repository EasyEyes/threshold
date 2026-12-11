/**
 * @jest-environment jsdom
 */

import { jest, expect, describe, test, beforeEach } from "@jest/globals";

const setStateCalls: Array<Record<string, unknown>> = [];
const publishedEvents: Array<Record<string, unknown>> = [];
jest.mock("../../../components/simulatedState", () => ({
  setEEState: (u: Record<string, unknown>) => setStateCalls.push(u),
  publishErrorReported: (m: string) => publishedEvents.push(m),
}));

import {
  describeReason,
  formatError,
  installErrorReporter,
} from "../../../components/errorInstrumentation";

beforeEach(() => {
  setStateCalls.length = 0;
  publishedEvents.length = 0;
});

describe("formatError", () => {
  test("formats a simple message", () => {
    expect(formatError("Cannot read property 'x' of undefined")).toBe(
      "[sim:error] Cannot read property 'x' of undefined",
    );
  });

  test("collapses newlines to single spaces", () => {
    expect(formatError("line 1\nline 2\n  line 3")).toBe(
      "[sim:error] line 1 line 2 line 3",
    );
  });

  test("trims leading/trailing whitespace", () => {
    expect(formatError("  padded  ")).toBe("[sim:error] padded");
  });
});

describe("installErrorReporter", () => {
  test("installs without throwing", () => {
    expect(() => installErrorReporter()).not.toThrow();
  });

  test("idempotent: installing twice does not throw or double-register", () => {
    const before = window.removeEventListener;
    installErrorReporter();
    installErrorReporter();
    expect(window.removeEventListener).toBe(before);
  });

  test("captures `error` events via addEventListener", () => {
    const spy = jest.spyOn(console, "debug").mockImplementation(() => {});
    installErrorReporter();
    window.dispatchEvent(
      new ErrorEvent("error", { message: "boom from error event" }),
    );
    expect(spy).toHaveBeenCalledWith("[sim:error] boom from error event");
    expect(setStateCalls).toEqual([]); // errors publish as events, not direct attr writes
    expect(publishedEvents).toContain("boom from error event");
    spy.mockRestore();
  });

  test("captures `unhandledrejection` events", () => {
    const spy = jest.spyOn(console, "debug").mockImplementation(() => {});
    installErrorReporter();
    // jsdom lacks PromiseRejectionEvent; synthesize one.
    const ev = new Event("unhandledrejection");
    Object.defineProperty(ev, "reason", {
      value: new Error("async boom"),
      configurable: true,
    });
    window.dispatchEvent(ev);
    expect(spy).toHaveBeenCalledWith(
      "[sim:error] Unhandled rejection: async boom",
    );
    expect(setStateCalls).toEqual([]); // errors publish as events, not direct attr writes
    expect(publishedEvents).toContain("Unhandled rejection: async boom");
    spy.mockRestore();
  });

  test("handles non-Error rejection reasons (string)", () => {
    const spy = jest.spyOn(console, "debug").mockImplementation(() => {});
    installErrorReporter();
    const ev = new Event("unhandledrejection");
    Object.defineProperty(ev, "reason", {
      value: "string reason",
      configurable: true,
    });
    window.dispatchEvent(ev);
    expect(spy).toHaveBeenCalledWith(
      "[sim:error] Unhandled rejection: string reason",
    );
    spy.mockRestore();
  });

  test("ADVERSARIAL: an object rejection reason keeps its detail, never '[object Object]'", () => {
    const spy = jest.spyOn(console, "debug").mockImplementation(() => {});
    installErrorReporter();
    const ev = new Event("unhandledrejection");
    Object.defineProperty(ev, "reason", {
      value: { code: "EPERM", message: "permission denied" },
      configurable: true,
    });
    window.dispatchEvent(ev);
    const logged = spy.mock.calls.at(-1)?.[0] as string;
    expect(logged).toContain("permission denied");
    expect(logged).not.toContain("[object Object]");
    spy.mockRestore();
  });
});

describe("describeReason", () => {
  test("Error → message", () => {
    expect(describeReason(new Error("boom"))).toBe("boom");
  });

  test("string and number pass through", () => {
    expect(describeReason("plain")).toBe("plain");
    expect(describeReason(42)).toBe("42");
  });

  test("plain object → JSON (detail preserved)", () => {
    expect(describeReason({ code: "E1", detail: "x" })).toBe(
      '{"code":"E1","detail":"x"}',
    );
  });

  test("ADVERSARIAL: object with only a message field → that message", () => {
    expect(describeReason({ message: "just a message" })).toBe(
      "just a message",
    );
  });

  test("ADVERSARIAL: an Error nested inside a thrown object keeps its message", () => {
    // psychojs throws `{origin, context, error}`; when `error` is an Error
    // instance JSON.stringify drops it, leaving "error":{} — the crash cause
    // is then invisible to both triage and the fuzzer's signature.
    const thrown = {
      origin: "MultiStairHandler._prepareStaircases",
      context: "when preparing the staircases",
      error: new Error("beta must be > 0"),
    };
    expect(describeReason(thrown)).toContain("beta must be > 0");
  });

  test("ADVERSARIAL: empty object and self-referencing objects never throw", () => {
    expect(describeReason({})).toBe("[object Object]");
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(() => describeReason(cyclic)).not.toThrow();
  });
});
