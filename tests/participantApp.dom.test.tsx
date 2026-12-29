/** @jest-environment jsdom */
import { readFileSync } from "node:fs";
import { act, useEffect } from "react";
import { disposeStudyInteractions } from "../components/interaction/termination";

beforeAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
});
afterAll(() => {
  delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
});

test.each(["index.html", "index-stepper-bool.html"])(
  "H1/H2: %s keeps one participant root through study shutdown and releases it on page exit",
  async (file) => {
    const template = new DOMParser().parseFromString(
      readFileSync(file, "utf8"),
      "text/html",
    );
    const host = template.getElementById("participant-ui-root");
    expect(
      template.querySelectorAll("body > #participant-ui-root"),
    ).toHaveLength(1);
    expect(host!.previousElementSibling?.id).toBe("root");
    document.body.replaceChildren(...template.querySelectorAll("body > div"));
    const legacy = document.getElementById("root")!;
    const calibrator = document.getElementById("rc-panel-holder")!;
    const { mountParticipantApp } = await import("../src/app/bootstrap");
    const mounted = new Set<object>();
    function Screen() {
      useEffect(() => {
        const token = {};
        mounted.add(token);
        return () => {
          mounted.delete(token);
        };
      }, []);
      return <button>Proceed</button>;
    }
    act(() => {
      const app = mountParticipantApp(host);
      expect(mountParticipantApp(host)).toBe(app);
      app!.render(<Screen />);
    });
    expect(mounted.size).toBe(1);
    legacy.replaceChildren();
    disposeStudyInteractions();
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    );
    expect(host!.querySelector("button")?.textContent).toBe("Proceed");
    act(() => {
      window.dispatchEvent(new PageTransitionEvent("pagehide"));
    });
    expect(mounted.size).toBe(0);
    expect(host!.childElementCount).toBe(0);
    expect(legacy.isConnected && calibrator.isConnected).toBe(true);
  },
);
