/**
 * @jest-environment jsdom
 */

import { jest, expect, describe, test, beforeEach } from "@jest/globals";

// jsdom lacks structuredClone (Node ≥17 global). Polyfill for the rc
// debugger-default branch which uses it.
if (typeof (globalThis as any).structuredClone !== "function") {
  (globalThis as any).structuredClone = <T>(v: T): T =>
    JSON.parse(JSON.stringify(v));
}

// Mock the psychojs + paramReader imports so the module loads cleanly.
jest.mock("../../../psychojs/src/core/MinimalStim.js", () => ({
  MinimalStim: class FakeMinimalStim {},
}));
jest.mock("../../../parameters/paramReader", () => ({
  ParamReader: class FakeParamReader {},
}));

import { act, buildKey } from "../../../components/simulatedParticipant";
import type { BrowserEEState } from "../../../components/simulatedParticipant";

const rng = Math.random;

describe("buildKey — polling loop dedup key", () => {
  test("always includes dialogOpen segment (null → empty)", () => {
    expect(buildKey("compatibility", null, null)).toBe("compatibility:null:::");
  });

  test("dialogOpen non-null: appends to key", () => {
    expect(buildKey("fixation", "1", "Swal: question")).toBe(
      "fixation:1:Swal: question::",
    );
  });

  test("BUG REGRESSION: old-style currentKey (no dialogOpen) would mismatch dedup key", () => {
    // Before the fix, currentKey (line 376) was `${phase}:${trial}`
    // but the dedup key (line 366) was `${phase}:${trial}:${dialogOpen ?? ""}`.
    // When dialogOpen=null, these never matched → act() never ran.
    const oldStyleCurrentKey = "compatibility:null"; // pre-fix line 376
    const dedupKey = buildKey("compatibility", null, null);
    expect(dedupKey).not.toBe(oldStyleCurrentKey);
  });

  test("buildKey is deterministic: same args → same key", () => {
    const k1 = buildKey("reading", "5", "Swal: text");
    const k2 = buildKey("reading", "5", "Swal: text");
    expect(k1).toBe(k2);
  });

  test("BUG REGRESSION: dialog DOM readiness re-arms the dedupe (beauty Likert, C3L block 30)", () => {
    // dialog.opened publishes at Swal.fire() — BEFORE the radios render. The
    // first act() tick sees dialogOpen set but no .swal2-radio input, falls
    // through to a no-op, and (key unchanged) never runs again — the run
    // wedges on the open modal for the full stuck window. The dialog's
    // interactive-DOM signature must participate in the key.
    const opening = buildKey("reading", "2", "Swal: q", "7", "0:false:false");
    const radiosReady = buildKey(
      "reading",
      "2",
      "Swal: q",
      "7",
      "7:false:false",
    );
    expect(radiosReady).not.toBe(opening);
  });

  test("consecutive dialogs with IDENTICAL titles produce different keys (dialogs counter)", () => {
    // REGRESSION: two freeform Q&A questions back-to-back (both modal titles
    // empty) used to produce the same dedupe key, so the participant answered
    // the first and dedupe-skipped the second forever.
    const k1 = buildKey("instructions", null, "Swal: ", "1");
    const k2 = buildKey("instructions", null, "Swal: ", "2");
    expect(k1).not.toBe(k2);
  });

  test("dialogs counter equal → same key (still dedupes one open dialog)", () => {
    expect(buildKey("instructions", null, "Swal: q", "3")).toBe(
      buildKey("instructions", null, "Swal: q", "3"),
    );
  });
});

function state(over: Partial<BrowserEEState>): BrowserEEState {
  return {
    phase: null,
    trial: null,
    trialTotal: null,
    block: null,
    responseTyped: false,
    validCharsTyped: "",
    responseClicked: false,
    validCharsClicked: "",
    keypadUrl: null,
    dialogOpen: null,
    dialogs: null,
    correctResponse: null,
    simulationModel: null,
    trialLevel: null,
    simulationThreshold: null,
    simulationBeta: null,
    simulationDelta: null,
    thresholdProportionCorrect: null,
    error: null,
    ...over,
  };
}

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("act — phase: compatibility", () => {
  test("clicks RC's camera-permission confirm (.swal2-confirm.rc-go-button)", () => {
    // RC ≥0.9.162 pre-prompts for camera permission with a Swal whose
    // confirm carries rc-go-button. Without a rule the run wedges on the
    // popup (sim never clicks it) — the recalibration/showimage hangs.
    const popup = document.createElement("div");
    popup.className = "swal2-popup";
    const btn = document.createElement("button");
    btn.className = "swal2-confirm rc-button rc-go-button swal2-styled";
    btn.getClientRects = () => [{}] as any;
    popup.appendChild(btn);
    document.body.appendChild(popup);
    const spy = jest.spyOn(btn, "click");
    act(state({ phase: "compatibility" }), rng, () => {});
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test("clicks #procced-btn when present", () => {
    const btn = document.createElement("button");
    btn.id = "procced-btn";
    document.body.appendChild(btn);
    const spy = jest.spyOn(btn, "click");
    act(state({ phase: "compatibility" }), rng, () => {});
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test("no-op when #procced-btn absent (no throw)", () => {
    expect(() =>
      act(state({ phase: "compatibility" }), rng, () => {}),
    ).not.toThrow();
  });
});

describe("act — phase: consent", () => {
  test("clicks #form-yes when present", () => {
    const btn = document.createElement("input");
    btn.id = "form-yes";
    btn.type = "radio";
    document.body.appendChild(btn);
    const spy = jest.spyOn(btn, "click");
    act(state({ phase: "consent" }), rng, () => {});
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe("act — phase: calibration", () => {
  test("clicks .rc-panel-debug-control-next when present (preferred path)", () => {
    const simBtn = document.createElement("button");
    simBtn.className = "rc-panel-debug-control-next";
    document.body.appendChild(simBtn);
    const spy = jest.spyOn(simBtn, "click");
    act(state({ phase: "calibration" }), rng, () => {});
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test("falls back to continue/proceed/done button when no sim button", () => {
    delete (window as any).RemoteCalibrator;
    const btn = document.createElement("button");
    btn.id = "continue-btn";
    document.body.appendChild(btn);
    const spy = jest.spyOn(btn, "click");
    act(state({ phase: "calibration" }), rng, () => {});
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test("falls back to Enter key when no button exists", () => {
    delete (window as any).RemoteCalibrator;
    const events: KeyboardEvent[] = [];
    window.addEventListener("keydown", (e) => events.push(e));
    act(state({ phase: "calibration" }), rng, () => {});
    expect(events).toHaveLength(1);
    expect(events[0].code).toBe("Enter");
  });
});

describe("act — phase: instructions", () => {
  test("clicks #threshold-proceed-button when present, does NOT dispatch Space (prevents key-bleed into trial)", () => {
    const btn = document.createElement("button");
    btn.id = "threshold-proceed-button";
    document.body.appendChild(btn);
    const clickSpy = jest.spyOn(btn, "click");
    const instrSpy = jest.fn();
    const keyEvents: KeyboardEvent[] = [];
    window.addEventListener("keydown", (e) => keyEvents.push(e));
    act(state({ phase: "instructions" }), rng, instrSpy);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(instrSpy).toHaveBeenCalledTimes(1);
    // Space must NOT be dispatched when a proceed button is found — the
    // extra space would bleed into the trial instruction routine
    // (threshold.js:6530 getKeys keyList:["space"]) and skip fixation.
    expect(keyEvents).toHaveLength(0);
  });

  test("dispatches Space when no proceed button exists (reading blocks)", () => {
    const events: KeyboardEvent[] = [];
    window.addEventListener("keydown", (e) => events.push(e));
    act(state({ phase: "instructions", targetKind: "reading" }), rng, () => {});
    expect(events).toHaveLength(1);
    expect(events[0].code).toBe("Space");
  });

  test("IGNORE DISALLOWED CLICKS: keyboard-only blocks advance on RETURN, not Space", () => {
    // responseClickedBool FALSE removes the Proceed button; block
    // instructions of every non-reading kind advance on "return"
    // (threshold.js _instructionRoutineEachFrame keyList:["return"]).
    // Space would be ignored → run wedged at block instructions.
    const events: KeyboardEvent[] = [];
    window.addEventListener("keydown", (e) => events.push(e));
    act(state({ phase: "instructions", targetKind: "letter" }), rng, () => {});
    expect(events).toHaveLength(1);
    expect(events[0].code).toBe("Enter");
    expect(events[0].key).toBe("Enter");
  });

  test("clicks the title-page Proceed button when the title page is up", () => {
    // The title page (per _showTitlePage, default \"title\") publishes the
    // INSTRUCTIONS phase so the sim advances it, but its Proceed button is
    // DOM-only — a synthetic Space keydown on window never activates it.
    // The sim must click it directly or the experiment stalls at boot.
    const container = document.createElement("div");
    container.id = "easyeyes-title-page";
    const btn = document.createElement("button");
    btn.id = "easyeyes-title-page-proceed-button";
    container.appendChild(btn);
    document.body.appendChild(container);
    const clickSpy = jest.spyOn(btn, "click");
    const keyEvents: KeyboardEvent[] = [];
    window.addEventListener("keydown", (e) => keyEvents.push(e));
    act(state({ phase: "instructions" }), rng, () => {});
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(keyEvents).toHaveLength(0);
  });

  test("does NOT click an orphaned title-page button (container already removed)", () => {
    // Anti-hijack guard: a stray title-page button WITHOUT its container
    // (e.g. left over after the title page was dismissed) must not steal
    // the dispatch from the real block-instructions flow.
    const stray = document.createElement("button");
    stray.id = "easyeyes-title-page-proceed-button";
    document.body.appendChild(stray);
    const straySpy = jest.spyOn(stray, "click");
    // No #easyeyes-title-page container and no #threshold-proceed-button
    // in DOM → sim falls through to the keyboard fallback (Return — every
    // non-reading block's instructions advance on "return").
    const keyEvents: KeyboardEvent[] = [];
    window.addEventListener("keydown", (e) => keyEvents.push(e));
    act(state({ phase: "instructions" }), rng, () => {});
    expect(straySpy).not.toHaveBeenCalled();
    expect(keyEvents).toHaveLength(1);
    expect(keyEvents[0].code).toBe("Enter");
  });
});

describe("act — phase: fixation / reading", () => {
  test("fixation: dispatches Space", () => {
    const events: KeyboardEvent[] = [];
    window.addEventListener("keydown", (e) => events.push(e));
    act(state({ phase: "fixation" }), rng, () => {});
    expect(events).toHaveLength(1);
    expect(events[0].code).toBe("Space");
  });

  test("reading: dispatches Space when no answer options", () => {
    const events: KeyboardEvent[] = [];
    window.addEventListener("keydown", (e) => events.push(e));
    act(state({ phase: "reading" }), rng, () => {});
    expect(events).toHaveLength(1);
    expect(events[0].code).toBe("Space");
  });
});

describe("act — phase: response", () => {
  test("responseClicked=true: clicks the selected .characterSet element", () => {
    const holder = document.createElement("div");
    holder.id = "characterSet-holder";
    const c0 = document.createElement("div");
    c0.className = "characterSet";
    c0.textContent = "A";
    const c1 = document.createElement("div");
    c1.className = "characterSet";
    c1.textContent = "B";
    holder.append(c0, c1);
    document.body.appendChild(holder);
    const spy = jest.spyOn(c0, "click");
    // Seed rng=0 should land on index 0 deterministically; either index is
    // acceptable, but we assert a click on a characterSet element occurred.
    act(
      state({
        phase: "response",
        responseClicked: true,
        validCharsClicked: "AB",
        correctResponse: "A",
      }),
      rng,
      () => {},
    );
    // At least one of the two elements was clicked.
    expect(
      spy.mock.calls.length + jest.spyOn(c1, "click").mock.calls.length,
    ).toBeGreaterThan(0);
  });

  test("responseTyped=true with validCharsTyped: dispatches a key", () => {
    const events: KeyboardEvent[] = [];
    window.addEventListener("keydown", (e) => events.push(e));
    act(
      state({
        phase: "response",
        responseTyped: true,
        validCharsTyped: "XYZ",
      }),
      rng,
      () => {},
    );
    expect(events).toHaveLength(1);
    expect(events[0].key.length).toBe(1);
  });

  test("neither responseTyped nor responseClicked: no-op (no throw)", () => {
    const events: KeyboardEvent[] = [];
    window.addEventListener("keydown", (e) => events.push(e));
    expect(() =>
      act(
        state({
          phase: "response",
          responseTyped: false,
          responseClicked: false,
        }),
        rng,
        () => {},
      ),
    ).not.toThrow();
    expect(events).toHaveLength(0);
  });
});

describe("act — phase: debrief", () => {
  test("clicks .swal2-confirm when present", () => {
    const btn = document.createElement("button");
    btn.className = "swal2-confirm";
    document.body.appendChild(btn);
    const spy = jest.spyOn(btn, "click");
    act(state({ phase: "debrief" }), rng, () => {});
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test("no-op when no confirm button present (no throw)", () => {
    expect(() => act(state({ phase: "debrief" }), rng, () => {})).not.toThrow();
  });
});

describe("act — phase: complete", () => {
  test("no-op (no throw, no DOM mutation)", () => {
    document.body.innerHTML = "<div id='sentinel'>x</div>";
    act(state({ phase: "complete" }), rng, () => {});
    expect(document.getElementById("sentinel")).not.toBeNull();
  });
});

describe("act — managed interaction pause (#ee-interaction-pause)", () => {
  test("clicks the managed pause's Quit button (audited quit)", () => {
    // Managed coordination (on by default) presents its own pause dialog —
    // not the legacy Swal. Escape during a trial now lands here; without a
    // rule the run wedges (or auto-resumes) instead of the audited quit.
    const dialog = document.createElement("div");
    dialog.id = "ee-interaction-pause";
    const quit = document.createElement("button");
    quit.dataset.action = "quit";
    quit.className = "btn btn-danger";
    const resume = document.createElement("button");
    resume.dataset.action = "resume";
    dialog.append(resume, quit);
    document.body.appendChild(dialog);
    const spy = jest.spyOn(quit, "click");
    act(state({ phase: "fixation", trial: "1" }), rng, () => {});
    expect(spy).toHaveBeenCalledTimes(1);
    // One-shot: a second act() tick must not click Quit again.
    act(state({ phase: "fixation", trial: "1" }), rng, () => {});
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe("act — Q&A dialog (SweetAlert2)", () => {
  test("radio dialog: checks a random option", () => {
    // SweetAlert2 radio structure
    const container = document.createElement("div");
    container.className = "swal2-radio";
    for (let i = 0; i < 3; i++) {
      const input = document.createElement("input");
      input.type = "radio";
      input.value = `opt${i}`;
      container.appendChild(input);
    }
    document.body.appendChild(container);

    act(
      state({ phase: "fixation", dialogOpen: "Swal: pick one" }),
      rng,
      () => {},
    );

    const checked = Array.from(
      container.querySelectorAll<HTMLInputElement>("input"),
    ).filter((el) => el.checked);
    expect(checked).toHaveLength(1);
  });

  test("textarea dialog: types text and clicks confirm", () => {
    const textarea = document.createElement("textarea");
    textarea.className = "swal2-textarea";
    document.body.appendChild(textarea);

    const confirm = document.createElement("button");
    confirm.className = "swal2-confirm";
    document.body.appendChild(confirm);
    const clickSpy = jest.spyOn(confirm, "click");

    act(
      state({ phase: "fixation", dialogOpen: "Swal: free-form" }),
      rng,
      () => {},
    );

    expect(textarea.value.length).toBeGreaterThan(0);
    expect(clickSpy).toHaveBeenCalled();
  });

  test("dialog open but no Q&A elements: falls through to phase handler", () => {
    // Only a confirm button (no radio, no textarea) — e.g. a non-Q&A Swal
    const confirm = document.createElement("button");
    confirm.className = "swal2-confirm";
    document.body.appendChild(confirm);
    const clickSpy = jest.spyOn(confirm, "click");

    // Phase debrief should handle this, not the dialog handler
    act(
      state({ phase: "debrief", dialogOpen: "Swal: debrief" }),
      rng,
      () => {},
    );

    expect(clickSpy).toHaveBeenCalled();
  });

  test("no dialog: phase handler runs normally", () => {
    const events: KeyboardEvent[] = [];
    window.addEventListener("keydown", (e) => events.push(e));
    act(state({ phase: "fixation", dialogOpen: null }), rng, () => {});
    expect(events).toHaveLength(1);
    expect(events[0].code).toBe("Space");
  });
});

describe("act — error gate", () => {
  test("returns early without dispatching when state.error is set", () => {
    const events: KeyboardEvent[] = [];
    window.addEventListener("keydown", (e) => events.push(e));
    const instrSpy = jest.fn();
    act(state({ phase: "fixation", error: "Something broke" }), rng, instrSpy);
    // No events should be dispatched
    expect(events).toHaveLength(0);
    expect(instrSpy).not.toHaveBeenCalled();
  });

  test("does not interact with DOM when error is set", () => {
    const btn = document.createElement("button");
    btn.id = "procced-btn";
    document.body.appendChild(btn);
    const spy = jest.spyOn(btn, "click");
    act(state({ phase: "compatibility", error: "crash" }), rng, () => {});
    expect(spy).not.toHaveBeenCalled();
  });

  test("does not crash or dispatch when error during response phase", () => {
    const instrSpy = jest.fn();
    expect(() =>
      act(state({ phase: "response", error: "render failure" }), rng, instrSpy),
    ).not.toThrow();
    expect(instrSpy).not.toHaveBeenCalled();
  });
});

describe("midrunDialogKey — consecutive identical popups re-arm", () => {
  // Field shape: C3L beauty Likerts share a >60-char scale preamble, so
  // title-slice keys collide across consecutive questions; trial 2's modal
  // wedged the whole run. The monotonic dialogs counter must participate.
  test("identical titles, different fire counts → different keys", () => {
    const {
      midrunDialogKey,
    } = require("../../../components/simulatedParticipant");
    const t =
      "على مقياس يتراوح بين 1 (أختلف تمامًا) و7 (تتفق تمامًا)، إلى أي مدى تتفق".slice(
        0,
        60,
      );
    expect(midrunDialogKey("5", t)).not.toBe(midrunDialogKey("6", t));
  });

  test("same dialog across ticks → same key (still dedupes)", () => {
    const {
      midrunDialogKey,
    } = require("../../../components/simulatedParticipant");
    expect(midrunDialogKey("5", "Q? 7 6 5")).toBe(
      midrunDialogKey("5", "Q? 7 6 5"),
    );
  });
});

describe("act — phase: debrief", () => {
  test("answers the debrief form's Yes button (#form-yes)", () => {
    const btn = document.createElement("button");
    btn.id = "form-yes";
    document.body.appendChild(btn);
    const spy = jest.spyOn(btn, "click");
    act(state({ phase: "debrief" }), rng, () => {});
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test("no-op when the form isn't shown (no throw)", () => {
    expect(() => act(state({ phase: "debrief" }), rng, () => {})).not.toThrow();
  });
});

describe("loadingDialogKey — re-fired identical loading dialogs re-arm", () => {
  // Loading-phase dialogs dedupe on the title; the success path never
  // cleared the key, so a second byte-identical loading dialog (two
  // generic "Error" Swals, a re-shown permission prompt) was skipped
  // forever. The dialogs counter must participate, as with midrun.
  test("identical titles, different fire counts → different keys", () => {
    const {
      loadingDialogKey,
    } = require("../../../components/simulatedParticipant");
    expect(loadingDialogKey("3", "Error")).not.toBe(
      loadingDialogKey("4", "Error"),
    );
  });

  test("same dialog across ticks → same key (still dedupes)", () => {
    const {
      loadingDialogKey,
    } = require("../../../components/simulatedParticipant");
    expect(loadingDialogKey("3", "Pick a camera")).toBe(
      loadingDialogKey("3", "Pick a camera"),
    );
  });
});

describe("act — EasyEyes take-a-break popup", () => {
  // popup.js keys its container by the EXPERIMENT name, not "threshold":
  // preparePopup(L, thisExperimentInfo.name) → e.g. "myStudy-container" with
  // "myStudy-continue-button". A hardcoded #threshold-container check missed
  // every break popup, so a fuzzed reading run sat at phase=reading forever
  // (20/35 trials) with a Proceed button on screen.
  const buildPopup = (name: string) => {
    const wrapper = document.createElement("div");
    wrapper.id = `${name}-container`;
    wrapper.className = "popup-container";
    const title = document.createElement("h1");
    title.id = `${name}-title`;
    title.textContent = "Good work! Please take a moment to relax and blink.";
    const btn = document.createElement("button");
    btn.id = `${name}-continue-button`;
    btn.className = "popup-continue-button";
    btn.onclick = () => {};
    const subText = document.createElement("p");
    subText.id = `${name}-sub-text`;
    wrapper.appendChild(title);
    wrapper.appendChild(subText);
    wrapper.appendChild(btn);
    document.body.appendChild(wrapper);
    // popup.js shows the container and the Proceed button by inline display.
    wrapper.style.display = "block";
    btn.style.display = "block";
    return btn;
  };

  test("clicks the Proceed button of a popup named after the experiment", () => {
    const btn = buildPopup("myStudy");
    const spy = jest.spyOn(btn, "click");
    act(state({ phase: "reading" }), rng, () => {});
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test("uses the ready React button inside the active visit without relying on onclick or a legacy ID", () => {
    const button = buildPopup("study");
    const container = button.parentElement!;
    container.removeAttribute("id");
    container.dataset.renderer = "react";
    container.dataset.visitId = "12";
    container.dataset.ready = "false";
    button.removeAttribute("id");
    button.onclick = null;
    const clicks = jest.fn();
    const keydown = jest.fn();
    button.addEventListener("click", clicks);
    document.addEventListener("keydown", keydown);
    try {
      act(state({ phase: "reading" }), rng, () => {});
      expect(clicks).not.toHaveBeenCalled();
      container.dataset.ready = "true";
      act(state({ phase: "reading" }), rng, () => {});
      expect(clicks).toHaveBeenCalledTimes(1);
      expect(keydown).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", keydown);
    }
  });

  test("still clicks the legacily-named threshold popup", () => {
    const btn = buildPopup("threshold");
    const spy = jest.spyOn(btn, "click");
    act(state({ phase: "reading" }), rng, () => {});
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test("records the popup title even when the button has no handler yet", () => {
    // showPopup runs takeABreakMinimumDurationSec before the Proceed button
    // gets its onclick; the sim must not treat that as "nothing to do".
    const btn = buildPopup("myStudy");
    btn.onclick = null;
    act(state({ phase: "reading" }), rng, () => {});
    expect((window as any).__simEePopupTitles ?? []).toContain(
      "Good work! Please take a moment to relax and blink.",
    );
  });

  test("typing-only popup: document Enter proceeds once the break hint is shown", () => {
    const btn = buildPopup("typingStudy");
    // addPopupLogic(responseType=0) installs this listener on document and no
    // button onclick. showPopupProceed(canClick=false) shows only the hint.
    btn.style.display = "none";
    btn.onclick = null;
    document.getElementById("typingStudy-sub-text")!.style.display = "block";
    let proceeded = false;
    const handleEnter = (event: KeyboardEvent) => {
      if (event.key !== "Enter") return;
      proceeded = true;
      document.getElementById("typingStudy-container")!.style.display = "none";
      document.removeEventListener("keydown", handleEnter);
    };
    document.addEventListener("keydown", handleEnter);
    try {
      act(state({ phase: "reading" }), rng, () => {});
      expect(proceeded).toBe(true);
      expect(
        document.getElementById("typingStudy-container")!.style.display,
      ).toBe("none");
    } finally {
      document.removeEventListener("keydown", handleEnter);
    }
  });

  test("does not send Enter while the minimum break still hides Proceed and its hint", () => {
    const btn = buildPopup("waitingStudy");
    btn.style.display = "none";
    btn.onclick = null;
    document.getElementById("waitingStudy-sub-text")!.style.display = "none";
    const keydown = jest.fn();
    window.addEventListener("keydown", keydown);
    document.addEventListener("keydown", keydown);
    try {
      act(state({ phase: "reading" }), rng, () => {});
      expect(keydown).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("keydown", keydown);
      document.removeEventListener("keydown", keydown);
    }
  });
});

describe("dialogDomSignature — EasyEyes popup re-arms the polling key", () => {
  // The sim re-acts only when buildKey() changes. A break popup opens with
  // its Proceed button hidden (takeABreakMinimumDurationSec) and reveals it
  // later — neither is a phase/trial/dialog change, so without a signature
  // for it the run sits at phase=reading forever.
  const {
    dialogDomSignature,
  } = require("../../../components/simulatedParticipant");

  const buildPopup = (name: string) => {
    const wrapper = document.createElement("div");
    wrapper.id = `${name}-container`;
    wrapper.className = "popup-container";
    const btn = document.createElement("button");
    btn.id = `${name}-continue-button`;
    const subText = document.createElement("p");
    subText.id = `${name}-sub-text`;
    wrapper.appendChild(subText);
    wrapper.appendChild(btn);
    document.body.appendChild(wrapper);
    // showPopup() displays the container but leaves Proceed hidden until
    // takeABreakMinimumDurationSec has elapsed.
    wrapper.style.display = "block";
    return { wrapper, btn, subText };
  };

  test("no popup → empty", () => {
    expect(dialogDomSignature(null)).toBe("");
  });

  test("visible popup with hidden Proceed → ee:<id>:0", () => {
    buildPopup("studyA");
    expect(dialogDomSignature(null)).toBe("ee:studyA-container:0");
  });

  test("a new visit and its readiness re-arm the same popup host", () => {
    const { wrapper, btn } = buildPopup("studyA");
    btn.style.display = "block";
    wrapper.dataset.visitId = "1";
    wrapper.dataset.ready = "false";
    const waiting = dialogDomSignature(null);
    wrapper.dataset.ready = "true";
    const ready = dialogDomSignature(null);
    expect(ready).not.toEqual(waiting);
    wrapper.dataset.visitId = "2";
    expect(dialogDomSignature(null)).not.toEqual(ready);
  });

  test("Proceed revealed → ee:<id>:1 (key changes, sim re-arms)", () => {
    const { btn } = buildPopup("studyA");
    btn.style.display = "block";
    expect(dialogDomSignature(null)).toBe("ee:studyA-container:1");
  });

  test("Proceed hint revealed for a typing-only popup → ee:<id>:1", () => {
    const { btn, subText } = buildPopup("studyTyping");
    btn.style.display = "none";
    subText.style.display = "block";
    expect(dialogDomSignature(null)).toBe("ee:studyTyping-container:1");
  });

  test("hidden popup → empty", () => {
    const { wrapper, btn } = buildPopup("studyA");
    wrapper.style.display = "none";
    btn.style.display = "block";
    expect(dialogDomSignature(null)).toBe("");
  });
});
