/**
 * @jest-environment jsdom
 */
import { jest, expect, describe, test, beforeEach } from "@jest/globals";

const quiet = {
  showClass: { popup: "", backdrop: "", icon: "" },
  hideClass: { popup: "", backdrop: "", icon: "" },
};
const flush = () => new Promise((resolve) => setTimeout(resolve, 250));
const pointerDown = (element: HTMLElement) =>
  element.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));

beforeEach(() => {
  jest.resetModules();
  document.body.innerHTML = "";
  window.scrollTo = jest.fn();
  delete (window as any).Swal;
});

describe("production dialog trace", () => {
  test("buffers until an experiment exists, then persists a redacted trace", async () => {
    const { installPersistentDialogTrace, flushDialogTrace } = await import(
      "../components/dialogTrace"
    );
    let experiment: any;
    const addData = jest.fn();
    installPersistentDialogTrace(() => experiment);
    const Swal = (await import("sweetalert2")).default;
    const pending = Swal.fire({
      title: "Private question text",
      input: "textarea",
      ...quiet,
    });
    pointerDown(Swal.getConfirmButton()!);
    Swal.clickConfirm();
    await pending;
    await flush();
    expect(addData).not.toHaveBeenCalled();

    experiment = { addData };
    flushDialogTrace();
    expect(addData).toHaveBeenCalledWith("dialogTrace", expect.any(String));
    const json = addData.mock.calls.at(-1)![1] as string;
    const trace = JSON.parse(json);
    expect(trace.v).toBe(1);
    expect(trace.kind).toBe("swal");
    expect(trace.events.map((e: any) => e.type)).toEqual(
      expect.arrayContaining(["opened", "input", "resolved", "closed"]),
    );
    expect(json).not.toContain("Private question text");
  });

  test("an older dialog event cannot overwrite the newest trace", async () => {
    let resolveFirst!: (value: unknown) => void;
    (window as any).Swal = {
      fire: jest.fn(() => new Promise((resolve) => (resolveFirst = resolve))),
      close: jest.fn(),
      getPopup: () => null,
    };
    const { installPersistentDialogTrace, flushDialogTrace } = await import(
      "../components/dialogTrace"
    );
    const addData = jest.fn();
    installPersistentDialogTrace(() => ({ addData }));
    const globalSwal = (window as any).Swal;
    void globalSwal.fire({ title: "First" });
    void globalSwal.fire({ title: "Second" });
    resolveFirst({ isConfirmed: true });
    await flush();
    flushDialogTrace();

    const trace = JSON.parse(addData.mock.calls.at(-1)![1] as string);
    expect(trace.dialogId).toBe(2);
  });

  test("bounds per-dialog input history and installs only one sink", async () => {
    const { installPersistentDialogTrace, flushDialogTrace } = await import(
      "../components/dialogTrace"
    );
    const addData = jest.fn();
    const experiment = { addData };
    installPersistentDialogTrace(() => experiment);
    installPersistentDialogTrace(() => experiment);
    const Swal = (await import("sweetalert2")).default;
    void Swal.fire({ title: "Wait", input: "textarea", ...quiet });
    const confirm = Swal.getConfirmButton()!;
    for (let i = 0; i < 40; i++) pointerDown(confirm);
    flushDialogTrace();

    const traces = addData.mock.calls.map((call) => JSON.parse(call[1]));
    const first = traces[0];
    const latest = traces.at(-1);
    expect(first.events.filter((e: any) => e.type === "opened")).toHaveLength(
      1,
    );
    expect(latest.events.length).toBeLessThanOrEqual(24);
  });
});
