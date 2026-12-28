/**
 * @jest-environment jsdom
 */
import {
  jest,
  expect,
  describe,
  test,
  beforeEach,
  afterEach,
} from "@jest/globals";

const flush = () => new Promise((resolve) => setTimeout(resolve, 250));
const quiet = {
  showClass: { popup: "", backdrop: "", icon: "" },
  hideClass: { popup: "", backdrop: "", icon: "" },
};
const pointerDown = (element: HTMLElement) =>
  element.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));

beforeEach(() => {
  jest.resetModules();
  document.body.innerHTML = "";
  window.scrollTo = jest.fn();
});

afterEach(() => {
  jest.useRealTimers();
  delete (window as any).Swal;
});

describe("shared dialog instrumentation", () => {
  test("emits generic lifecycle and input events while preserving Swal hooks", async () => {
    const { installDialogTraceCore } = await import(
      "../components/dialogTraceCore"
    );
    const events: any[] = [];
    installDialogTraceCore((event) => events.push(event));
    const Swal = (await import("sweetalert2")).default;
    const didOpen = jest.fn();
    const didClose = jest.fn();
    const pending = Swal.fire({
      title: "A question",
      input: "textarea",
      didOpen,
      didClose,
      ...quiet,
    });
    pointerDown(Swal.getConfirmButton()!);
    Swal.clickConfirm();
    await pending;
    await flush();

    expect(didOpen).toHaveBeenCalledTimes(1);
    expect(didClose).toHaveBeenCalledTimes(1);
    expect(events.map((e) => e.type)).toEqual(
      expect.arrayContaining(["opened", "input", "resolved", "closed"]),
    );
    expect(events.find((e) => e.type === "resolved").outcome).toBe("confirmed");
    const input = events.find((e) => e.type === "input");
    expect(input.target.className).toContain("swal2-confirm");
    expect(input.isTrusted).toBe(false);
    expect(events.every((e) => e.dialogId === 1)).toBe(true);
  });

  test("close events stay with the instance that closed", async () => {
    const globalSwal = {
      fire: jest.fn(() => Promise.resolve({ isConfirmed: true })),
      close: jest.fn(),
      getPopup: () => null,
    };
    (window as any).Swal = globalSwal;
    const { installDialogTraceCore } = await import(
      "../components/dialogTraceCore"
    );
    const events: any[] = [];
    installDialogTraceCore((event) => events.push(event));
    const npmSwal = (await import("sweetalert2")).default;

    void globalSwal.fire({ title: "Global" });
    void npmSwal.fire({ title: "Npm", input: "textarea", ...quiet });
    globalSwal.close();

    expect(events.find((e) => e.type === "closed").dialogId).toBe(1);
  });

  test("probe failures cannot break a modal confirmation", async () => {
    const { installDialogTraceCore } = await import(
      "../components/dialogTraceCore"
    );
    installDialogTraceCore(() => {});
    const original = document.elementFromPoint;
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 100,
      bottom: 100,
      width: 100,
      height: 100,
    });
    document.elementFromPoint = () => {
      throw new Error("unsupported probe");
    };
    try {
      const Swal = (await import("sweetalert2")).default;
      const pending = Swal.fire({ title: "Safe", input: "textarea", ...quiet });
      Swal.clickConfirm();
      const result = await pending;
      expect(result.isConfirmed).toBe(true);
    } finally {
      document.elementFromPoint = original;
      HTMLElement.prototype.getBoundingClientRect = originalRect;
    }
  });

  test("watchdog snapshots once and stops after settlement", async () => {
    jest.useFakeTimers();
    const { installDialogTraceCore } = await import(
      "../components/dialogTraceCore"
    );
    const events: any[] = [];
    installDialogTraceCore((event) => events.push(event));
    const Swal = (await import("sweetalert2")).default;
    const pending = Swal.fire({ title: "Wait", input: "textarea", ...quiet });

    await jest.advanceTimersByTimeAsync(10_000);
    expect(
      events.filter((e) => e.type === "snapshot" && e.reason === "watchdog"),
    ).toHaveLength(1);
    const snapshot = events.find(
      (e) => e.type === "snapshot" && e.reason === "watchdog",
    );
    expect(snapshot.reason).toBe("watchdog");
    expect(snapshot.environment).toBeDefined();

    Swal.close();
    await pending;
    await jest.advanceTimersByTimeAsync(20_000);
    expect(
      events.filter((e) => e.type === "snapshot" && e.reason === "watchdog"),
    ).toHaveLength(1);
  });
});
