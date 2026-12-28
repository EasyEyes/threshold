/**
 * @jest-environment jsdom
 */

jest.mock("../components/global", () => ({
  rsvpSpeechPreflight: {
    completed: false,
    required: false,
    status: "idle",
    block: undefined,
    lastFailureCode: undefined,
  },
}));

import { rsvpSpeechPreflight } from "../components/global";
import {
  isAutomaticSpeechResponseEnabledForBlock,
  mountRsvpSpeechPreflight,
  showRsvpSpeechPreparation,
} from "../components/rsvpSpeech/rsvpSpeechPreflight";
import {
  cancelActiveMicrophonePreflight,
  isMicrophonePreflightBlocking,
  mountMicrophonePreflight,
  type SpeechPreflightCopy,
} from "../components/speech/ui/microphonePreflight";
import {
  runSpeechPreflight,
  type RunSpeechPreflightOptions,
  type SpeechPreflightPhase,
  type SpeechPreflightResult,
} from "../components/speech/microphoneCheck";
import { getPhrases } from "../parameters/phrasesRegistry";
jest.mock("../parameters/phrasesRegistry", () => ({
  getPhrases: jest.fn(() => ({})),
}));
import type {
  MicrophoneHealth,
  MicrophoneSession,
} from "../components/speech/microphone";

const alternatingFrame = (amplitude: number): Float32Array =>
  Float32Array.from({ length: 64 }, (_, index) =>
    index % 2 === 0 ? amplitude : -amplitude,
  );

class FakeMicrophoneSession implements MicrophoneSession {
  readonly stream = {} as MediaStream;
  readonly track = { label: "USB headset microphone" } as MediaStreamTrack;
  readonly frameSize = 64;
  readonly sampleRate = 48000;
  readonly frameDurationMs = (this.frameSize / this.sampleRate) * 1000;
  readonly close = jest.fn(async () => undefined);

  private readCount = 0;

  constructor(
    private readonly frameForRead: (readIndex: number) => Float32Array,
    private health: MicrophoneHealth = {
      state: "ready",
      readyState: "live",
      enabled: true,
      muted: false,
    },
  ) {}

  getHealth(): MicrophoneHealth {
    return { ...this.health };
  }

  getTrackSettings(): MediaTrackSettings {
    return { sampleRate: this.sampleRate };
  }

  readFrame(target: Float32Array): void {
    target.set(this.frameForRead(this.readCount));
    this.readCount += 1;
  }

  async subscribeToAudioFrames() {
    return {
      start: () => undefined,
      stop: () => undefined,
      close: () => undefined,
    };
  }

  subscribeToHealth(): () => void {
    return () => undefined;
  }

  setHealth(health: MicrophoneHealth): void {
    this.health = health;
  }
}

const runtime = {
  ambientDurationMs: 100,
  voiceTimeoutMs: 300,
  permissionTimeoutMs: 100,
  pollIntervalMs: 50,
  minimumVoiceDurationMs: 100,
};

const copy: SpeechPreflightCopy = {
  introduction: "Check the microphone.",
  startButton: "Start check",
  requestingPermission: "Requesting permission",
  measuringAmbient: "Stay quiet",
  waitingForVoice: "Say a short sound",
  success: "Microphone ready",
  retryButton: "Try again",
  failures: {
    permissionDenied: "Permission denied",
    permissionTimeout: "Permission timed out",
    microphoneNotFound: "No microphone",
    microphoneUnavailable: "Microphone unavailable",
    ambiguousInput: "Input could not be verified",
    voiceNotDetected: "Voice not detected",
    clippedInput: "Input clipped",
    unexpected: "Unexpected error",
  },
};

describe("runSpeechPreflight", () => {
  it("can transfer the checked microphone to reading without reopening it", async () => {
    let ms = 0;
    const input = new FakeMicrophoneSession((i) =>
      alternatingFrame(i < 2 ? 0.001 : 0.05),
    );
    const takeCheckedInput = jest.fn();
    const result = await runSpeechPreflight({
      runtime,
      takeCheckedInput,
      openMicrophone: async () => input,
      now: () => ms,
      wait: async (duration) => {
        ms += duration;
      },
    });
    expect(result.ok).toBe(true);
    expect(takeCheckedInput).toHaveBeenCalledWith(input);
    expect(input.close).not.toHaveBeenCalled();
    await input.close();
  });
  it("accepts a sustained voiced-energy change and closes the session", async () => {
    let nowMs = 0;
    const session = new FakeMicrophoneSession((readIndex) =>
      readIndex < 2 ? alternatingFrame(0.001) : alternatingFrame(0.05),
    );
    const phases: SpeechPreflightPhase[] = [];
    const readings = jest.fn();

    const result = await runSpeechPreflight({
      runtime,
      openMicrophone: jest.fn(async () => session),
      now: () => nowMs,
      wait: async (durationMs) => {
        nowMs += durationMs;
      },
      onPhaseChange: (phase) => phases.push(phase),
      onInputLevel: readings,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected a successful preflight result.");
    expect(result.sampleRate).toBe(48000);
    expect(result.noiseFloorAcRms).toBeCloseTo(0.001);
    expect(result.detectedVoiceAcRms).toBeCloseTo(0.05);
    expect(phases).toEqual([
      "requestingPermission",
      "measuringAmbient",
      "waitingForVoice",
    ]);
    expect(readings).toHaveBeenNthCalledWith(
      1,
      "USB headset microphone",
      expect.closeTo(0.001, 5),
      0,
    );
    expect(readings).toHaveBeenLastCalledWith(
      "USB headset microphone",
      expect.closeTo(0.05, 5),
    );
    expect(session.close).toHaveBeenCalledTimes(1);
  });

  it("does not treat a constant DC offset as a voice", async () => {
    let nowMs = 0;
    const session = new FakeMicrophoneSession(() =>
      new Float32Array(64).fill(0.1),
    );

    const result = await runSpeechPreflight({
      runtime,
      openMicrophone: jest.fn(async () => session),
      now: () => nowMs,
      wait: async (durationMs) => {
        nowMs += durationMs;
      },
    });

    expect(result).toEqual({ ok: false, code: "voiceNotDetected" });
    expect(session.close).toHaveBeenCalledTimes(1);
  });

  it("reports an all-zero but otherwise healthy input as ambiguous", async () => {
    let nowMs = 0;
    const session = new FakeMicrophoneSession(() => new Float32Array(64));

    const result = await runSpeechPreflight({
      runtime,
      openMicrophone: jest.fn(async () => session),
      now: () => nowMs,
      wait: async (durationMs) => {
        nowMs += durationMs;
      },
    });

    expect(result).toEqual({ ok: false, code: "ambiguousInput" });
    expect(session.close).toHaveBeenCalledTimes(1);
  });

  it("rejects persistently clipped voice evidence", async () => {
    let nowMs = 0;
    const session = new FakeMicrophoneSession((readIndex) =>
      readIndex < 2 ? alternatingFrame(0.001) : alternatingFrame(1),
    );

    const result = await runSpeechPreflight({
      runtime,
      openMicrophone: jest.fn(async () => session),
      now: () => nowMs,
      wait: async (durationMs) => {
        nowMs += durationMs;
      },
    });

    expect(result).toEqual({ ok: false, code: "clippedInput" });
    expect(session.close).toHaveBeenCalledTimes(1);
  });

  it("allows a transient muted track to recover within the grace period", async () => {
    let nowMs = 0;
    const session = new FakeMicrophoneSession(
      (readIndex) =>
        readIndex < 2 ? alternatingFrame(0.001) : alternatingFrame(0.05),
      {
        state: "muted",
        readyState: "live",
        enabled: true,
        muted: true,
      },
    );

    const result = await runSpeechPreflight({
      runtime: { ...runtime, muteRecoveryGraceMs: 150 },
      openMicrophone: jest.fn(async () => session),
      now: () => nowMs,
      wait: async (durationMs) => {
        nowMs += durationMs;
        if (nowMs === 50) {
          session.setHealth({
            state: "ready",
            readyState: "live",
            enabled: true,
            muted: false,
          });
        }
      },
    });

    expect(result.ok).toBe(true);
  });

  it("rejects a track that remains muted beyond the recovery grace", async () => {
    let nowMs = 0;
    const session = new FakeMicrophoneSession(() => alternatingFrame(0.01), {
      state: "muted",
      readyState: "live",
      enabled: true,
      muted: true,
    });

    const result = await runSpeechPreflight({
      runtime: { ...runtime, muteRecoveryGraceMs: 100 },
      openMicrophone: jest.fn(async () => session),
      now: () => nowMs,
      wait: async (durationMs) => {
        nowMs += durationMs;
      },
    });

    expect(result).toEqual({ ok: false, code: "microphoneUnavailable" });
  });
});

describe("mountRsvpSpeechPreflight", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    cancelActiveMicrophonePreflight();
    document.body.innerHTML = "";
    rsvpSpeechPreflight.completed = false;
    rsvpSpeechPreflight.required = false;
    rsvpSpeechPreflight.status = "idle";
    rsvpSpeechPreflight.block = undefined;
    rsvpSpeechPreflight.lastFailureCode = undefined;
    jest.mocked(getPhrases).mockReturnValue({
      T_proceed: { en: "Proceed", "en-US": "Proceed" },
    });
  });

  afterEach(() => {
    cancelActiveMicrophonePreflight();
    jest.useRealTimers();
  });

  it("lets a failed reading check continue without satisfying RSVP", async () => {
    const onUnavailable = jest.fn(),
      onPassed = jest.fn();
    const before = { ...rsvpSpeechPreflight };
    const dialog = mountMicrophonePreflight({
      language: "en",
      copy,
      onPassed,
      fallback: {
        message: "Proceed without recording.",
        proceed: onUnavailable,
      },
      runPreflight: async () => ({ ok: false, code: "voiceNotDetected" }),
    });
    const button = dialog.querySelector("button")!;
    button.click();
    await Promise.resolve();
    expect(isMicrophonePreflightBlocking()).toBe(true);
    button.click();
    expect(onUnavailable).toHaveBeenCalledTimes(1);
    expect(onPassed).not.toHaveBeenCalled();
    expect(isMicrophonePreflightBlocking()).toBe(false);
    expect(rsvpSpeechPreflight).toEqual(before);
  });

  it("keeps a successful reading check independent of both fresh and completed RSVP checks", async () => {
    for (const completed of [false, true]) {
      rsvpSpeechPreflight.completed = completed;
      const before = { ...rsvpSpeechPreflight };
      const onPassed = jest.fn();
      const onCancel = jest.fn();
      const dialog = mountMicrophonePreflight({
        language: "en",
        copy,
        onPassed,
        onCancel,
        runPreflight: async ({ onInputLevel }) => {
          onInputLevel?.("Reading microphone", 0.05);
          return {
            ok: true,
            sampleRate: 48000,
            frameDurationMs: 20,
            noiseFloorAcRms: 0.001,
            detectedVoiceAcRms: 0.05,
          };
        },
      });
      const button = dialog.querySelector("button")!;
      button.click();
      await Promise.resolve();
      expect(isMicrophonePreflightBlocking()).toBe(true);
      expect(rsvpSpeechPreflight).toEqual(before);
      button.click();
      expect(onPassed).toHaveBeenCalledWith("Reading microphone");
      expect(onCancel).not.toHaveBeenCalled();
      expect(isMicrophonePreflightBlocking()).toBe(false);
      expect(rsvpSpeechPreflight).toEqual(before);
    }
  });

  it("shows the launch instructions before opening a microphone and waits for Proceed after success", async () => {
    const onPassed = jest.fn();
    const runPreflight = jest.fn(
      async ({ onPhaseChange }): Promise<SpeechPreflightResult> => {
        onPhaseChange?.("waitingForVoice");
        return {
          ok: true,
          sampleRate: 48000,
          frameDurationMs: 20,
          noiseFloorAcRms: 0.001,
          detectedVoiceAcRms: 0.05,
        };
      },
    );

    const dialog = mountRsvpSpeechPreflight({
      block: 2,
      language: "en-US",
      copy,
      onPassed,
      runPreflight,
      intro: {
        title: "Read the words aloud",
        count: "5 reading trials",
        text: "Words will appear quickly.",
        counter: "Block 1 of 1",
      },
    });

    const button = dialog.querySelector<HTMLButtonElement>("button")!;
    expect(dialog.dataset.phase).toBe("intro");
    expect(dialog.querySelector("h1")?.textContent).toBe(
      "Read the words aloud",
    );
    expect(dialog.querySelector(".rsvp-speech-setup__copy")?.textContent).toBe(
      "Words will appear quickly.",
    );
    expect(dialog.hasAttribute("aria-modal")).toBe(false);
    expect(runPreflight).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button);
    expect(isMicrophonePreflightBlocking()).toBe(true);
    button.click();
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(dialog);
    await Promise.resolve();
    await Promise.resolve();

    expect(onPassed).not.toHaveBeenCalled();
    expect(isMicrophonePreflightBlocking()).toBe(true);
    expect(dialog.querySelector("h1")?.textContent).toContain(copy.success);
    expect(dialog.dataset.phase).toBe("ready");
    expect(
      dialog.querySelector<HTMLElement>(".rsvp-speech-setup__check")?.hidden,
    ).toBe(false);
    expect(button.hidden).toBe(false);
    expect(button.textContent).toBe("Proceed");
    jest.advanceTimersByTime(10_000);
    expect(onPassed).not.toHaveBeenCalled();
    expect(document.querySelector(".rsvp-speech-trial-ui")).toBeNull();
    button.click();
    button.click();

    expect(onPassed).toHaveBeenCalledTimes(1);
    expect(dialog.isConnected).toBe(false);
    expect(rsvpSpeechPreflight).toMatchObject({
      completed: true,
      required: false,
      status: "passed",
      block: 2,
    });
    expect(document.getElementById("rsvp-speech-preflight")).toBeNull();
  });

  it("distinguishes the quiet and speaking phases and shows the active input during the check", async () => {
    const instructions = document.createElement("div");
    instructions.textContent = "Existing block instructions";
    document.body.append(instructions);
    const original = instructions.outerHTML;
    let update: RunSpeechPreflightOptions;
    const check = mountRsvpSpeechPreflight({
      block: 1,
      language: "en",
      copy,
      onPassed: jest.fn(),
      runPreflight: (options) => {
        update = options;
        return new Promise(() => undefined);
      },
    });
    const button = check.querySelector("button")!;
    const message = check.querySelector("h1")!;
    const progress = check.querySelector("progress")!;
    expect(check.classList.contains("rsvp-speech-setup--inline")).toBe(true);
    expect(instructions.outerHTML).toBe(original);
    button.click();
    expect(check.classList.contains("rsvp-speech-setup--inline")).toBe(false);
    expect(instructions.outerHTML).toBe(original);
    update!.onPhaseChange?.("measuringAmbient");
    update!.onInputLevel?.("USB headset microphone", 0.04, 0.5);
    expect(message.textContent).toBe(copy.measuringAmbient);
    expect(check.dataset.phase).toBe("quiet");
    expect(
      check.querySelector<HTMLElement>(".rsvp-speech-setup__copy")?.hidden,
    ).toBe(true);
    expect(progress.hidden).toBe(false);
    expect(progress.value).toBe(0.5);
    expect(check.querySelector("bdi")?.textContent).toBe(
      "USB headset microphone",
    );
    expect(
      check.querySelectorAll(".rsvp-speech-meter .lit").length,
    ).toBeGreaterThan(0);
    expect(button.hidden).toBe(true);
    update!.onPhaseChange?.("waitingForVoice");
    expect(message.textContent).toBe(copy.waitingForVoice);
    expect(check.dataset.phase).toBe("speak");
    expect(progress.hidden).toBe(true);
  });

  it("cancels the confirmation without advancing when the page is hidden", async () => {
    const onPassed = jest.fn();
    mountRsvpSpeechPreflight({
      block: 1,
      language: "en",
      copy,
      onPassed,
      runPreflight: async () => ({
        ok: true,
        sampleRate: 48000,
        frameDurationMs: 20,
        noiseFloorAcRms: 0.001,
        detectedVoiceAcRms: 0.05,
      }),
    });
    document.querySelector("button")?.click();
    await Promise.resolve();
    expect(
      document.querySelector('.rsvp-speech-setup[data-phase="ready"]'),
    ).not.toBeNull();
    window.dispatchEvent(new Event("pagehide"));
    jest.advanceTimersByTime(1200);
    expect(onPassed).not.toHaveBeenCalled();
    expect(document.getElementById("rsvp-speech-preflight")).toBeNull();
  });

  it("shows the same block intro after microphone check, without reopening the microphone", () => {
    const onPassed = jest.fn();
    const runPreflight = jest.fn();
    rsvpSpeechPreflight.completed = true;
    const intro = mountRsvpSpeechPreflight({
      block: 2,
      language: "en",
      copy,
      onPassed,
      runPreflight,
      needsCheck: false,
      intro: { title: "Read the words aloud", text: "Read each word." },
    });
    expect(intro.querySelector("button")?.textContent).toBe("Proceed");
    intro.querySelector("button")?.click();
    expect(runPreflight).not.toHaveBeenCalled();
    expect(onPassed).toHaveBeenCalledTimes(1);
    expect(intro.isConnected).toBe(false);
  });

  it("keeps the instruction blocked and offers retry after failure", async () => {
    const onPassed = jest.fn();
    const runPreflight = jest.fn(
      async (): Promise<SpeechPreflightResult> => ({
        ok: false,
        code: "voiceNotDetected",
      }),
    );

    mountRsvpSpeechPreflight({
      block: 1,
      language: "en-US",
      copy,
      onPassed,
      runPreflight,
    });
    document.querySelector<HTMLButtonElement>("button")?.click();
    await Promise.resolve();
    await Promise.resolve();

    expect(onPassed).not.toHaveBeenCalled();
    expect(isMicrophonePreflightBlocking()).toBe(true);
    expect(rsvpSpeechPreflight).toMatchObject({
      status: "failed",
      lastFailureCode: "voiceNotDetected",
    });
    expect(
      document.querySelector<HTMLButtonElement>("button")?.textContent,
    ).toBe("Try again");
  });

  it("cancels an active check without advancing the instruction", async () => {
    const onPassed = jest.fn();
    let receivedSignal: AbortSignal | undefined;
    const runPreflight = jest.fn(
      ({ signal }): Promise<SpeechPreflightResult> => {
        receivedSignal = signal;
        return new Promise(() => undefined);
      },
    );

    mountRsvpSpeechPreflight({
      block: 1,
      language: "en-US",
      copy,
      onPassed,
      runPreflight,
    });
    document.querySelector<HTMLButtonElement>("button")?.click();

    cancelActiveMicrophonePreflight();

    expect(receivedSignal?.aborted).toBe(true);
    expect(onPassed).not.toHaveBeenCalled();
    expect(isMicrophonePreflightBlocking()).toBe(false);
    expect(rsvpSpeechPreflight.status).toBe("cancelled");
    expect(document.getElementById("rsvp-speech-preflight")).toBeNull();
  });
});

describe("first speech trial preparation indicator", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("never appears when preparation finishes quickly", () => {
    jest.mocked(getPhrases).mockReturnValueOnce({
      T_rsvpSpeechPreparingTrial: { en: "Preparing the first trial…" },
    });
    const close = showRsvpSpeechPreparation("en");
    close();
    jest.advanceTimersByTime(350);
    expect(
      document.querySelector(".rsvp-speech-preflight--preparing"),
    ).toBeNull();
  });

  it("uses the published English phrase if the study language is missing", () => {
    jest.mocked(getPhrases).mockReturnValueOnce({
      T_rsvpSpeechPreparingTrial: { en: "Preparing the first trial …" },
    });
    const close = showRsvpSpeechPreparation("fr");
    jest.advanceTimersByTime(350);
    expect(
      document.querySelector(".rsvp-speech-preflight--preparing [role=status]")
        ?.textContent,
    ).toBe("Preparing the first trial …");
    close();
  });

  it("uses the localized text when available and cleans up after navigation", () => {
    jest.mocked(getPhrases).mockReturnValueOnce({
      T_rsvpSpeechPreparingTrial: { fr: "Préparation du premier essai…" },
    });
    const close = showRsvpSpeechPreparation("fr");
    jest.advanceTimersByTime(350);
    expect(
      document.querySelector(".rsvp-speech-preflight--preparing [role=status]")
        ?.textContent,
    ).toBe("Préparation du premier essai…");
    window.dispatchEvent(new Event("pagehide"));
    expect(
      document.querySelector(".rsvp-speech-preflight--preparing"),
    ).toBeNull();
    close();
  });
});

describe("isAutomaticSpeechResponseEnabledForBlock", () => {
  it("recognizes parsed and serialized TRUE values", () => {
    expect(
      isAutomaticSpeechResponseEnabledForBlock(
        { read: () => [false, true] },
        1,
      ),
    ).toBe(true);
    expect(
      isAutomaticSpeechResponseEnabledForBlock(
        { read: () => ["FALSE", "TRUE"] },
        1,
      ),
    ).toBe(true);
  });

  it("leaves feature-off blocks unchanged", () => {
    expect(
      isAutomaticSpeechResponseEnabledForBlock(
        { read: () => [false, "FALSE"] },
        1,
      ),
    ).toBe(false);
  });
});
