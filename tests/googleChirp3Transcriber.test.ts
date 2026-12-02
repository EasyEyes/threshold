import {
  GoogleChirp3Transcriber,
  GoogleGeminiLiveTranscriber,
} from "../components/speech/googleRelayTranscriber";
import { SpeechSession } from "../components/speech/speechSession";
import type { DeepgramWebSocketLike } from "../components/speech/deepgramRealtimeTranscriber";
import type { TranscriberEvent } from "../components/speech/transcriber";
import {
  hasAllRsvpSpeechTargets,
  stripRsvpSpeechFinishPhrase,
} from "../components/rsvpSpeech/rsvpSpeechFinish";

class FakeSocket {
  readyState = 0;
  sent: (string | ArrayBuffer)[] = [];
  listeners = new Map<string, ((event: any) => void)[]>();
  addEventListener(type: string, listener: (event: any) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  send(value: string | ArrayBuffer) {
    this.sent.push(value);
  }
  close = jest.fn((code?: number) => {
    if (code !== undefined && code !== 1000 && (code < 3000 || code > 4999))
      throw new DOMException("Invalid close code", "InvalidAccessError");
    this.readyState = 3;
  });
  open() {
    this.readyState = 1;
    this.listeners.get("open")?.forEach((listener) => listener(undefined));
  }
  message(value: unknown) {
    this.listeners
      .get("message")
      ?.forEach((listener) => listener({ data: JSON.stringify(value) }));
  }
}
const create = (
  provider: "chirp3" | "gemini-live" = "chirp3",
  supportsSettledCompletion = true,
) => {
  const socket = new FakeSocket();
  const isGemini = provider === "gemini-live";
  const Transcriber = isGemini
    ? GoogleGeminiLiveTranscriber
    : GoogleChirp3Transcriber;
  const transcriber = new Transcriber({
    utteranceId: "trial",
    languageCode: "en-US",
    keyterms: ["cat", "dog", "fish"],
    targetKeytermBiasEnabled: true,
    canFinishWithSettledText: (text) => {
      const answer = stripRsvpSpeechFinishPhrase(text, "en-US");
      return (
        answer.finished ||
        hasAllRsvpSpeechTargets(
          answer.text,
          ["cat", "dog", "fish"],
          "en-US",
          false,
        )
      );
    },
    credentialProvider: async () => ({
      token: "temporary-ticket",
      websocketUrl: isGemini
        ? "wss://relay.run.app/v1/gemini/stream"
        : "wss://relay.run.app/v1/stream",
    }),
    webSocketFactory: () => socket as unknown as DeepgramWebSocketLike,
  });
  const ready = async () => {
    const connecting = transcriber.connect();
    await Promise.resolve();
    socket.open();
    socket.message({
      type: "ready",
      utteranceId: "trial",
      provider,
      model: isGemini ? "gemini-3.5-transcribe-live" : "chirp_3",
      languageCode: "en-US",
      sampleRate: 16000,
      settledCompletion: supportsSettledCompletion,
    });
    await connecting;
  };
  return { socket, transcriber, ready };
};

const connectGeminiSession = async (
  supportsSettledCompletion = true,
  finalizationTimeoutMs = 5000,
) => {
  const h = create("gemini-live", supportsSettledCompletion);
  const session = new SpeechSession(h.transcriber, {
    externallyControlledEnd: true,
    maximumUtteranceDurationMs: 20000,
    finalizationTimeoutMs,
  });
  const connecting = session.connect();
  await h.ready();
  await connecting;
  const result = session.beginUtterance("trial");
  return {
    session,
    result,
    socket: h.socket,
    sent: () => h.socket.sent.map((message) => JSON.parse(message as string)),
    receive: (message: object) =>
      h.socket.message({ utteranceId: "trial", ...message }),
  };
};

describe("Google Gemini Live transcriber", () => {
  it.each(["cat dog fish", "cat I don't know"])(
    "requests a settled fast completion with the finish message for %s",
    async (text) => {
      const t = await connectGeminiSession();
      const final = jest.fn();
      t.session.subscribe((event) => {
        if (event.type === "final") final(event);
      });
      t.receive({ type: "segment", text });
      expect(t.sent()).toHaveLength(1);
      t.session.requestCommit();
      expect(t.sent()[1]).toEqual({
        type: "finish",
        utteranceId: "trial",
        settledRevision: 1,
      });
      expect(final).not.toHaveBeenCalled();
      t.receive({ type: "complete" });
      await expect(t.result).resolves.toMatchObject({ text });
      expect(final).toHaveBeenCalledTimes(1);
      await t.session.close();
    },
  );

  it.each(["fish", "I don't know"])(
    "requests fast completion only when %s is committed after finish",
    async (tail) => {
      const t = await connectGeminiSession();
      t.receive({ type: "segment", text: "cat dog" });
      t.session.requestCommit();
      t.receive({ type: "partial", text: tail });
      expect(t.sent()[1]).toEqual({ type: "finish", utteranceId: "trial" });
      expect(t.sent()).toHaveLength(2);
      t.receive({ type: "segment", text: tail });
      expect(t.sent()[2]).toEqual({
        type: "acceptSettled",
        utteranceId: "trial",
        settledRevision: 2,
      });
      t.receive({ type: "complete" });
      await expect(t.result).resolves.toMatchObject({
        text: `cat dog ${tail}`,
      });
      await t.session.close();
    },
  );

  it("does not fast-complete a settled answer while interim text is unresolved", async () => {
    jest.useFakeTimers();
    try {
      const t = await connectGeminiSession();
      t.receive({ type: "segment", text: "cat dog fish" });
      t.receive({ type: "partial", text: "wait" });
      t.session.requestCommit();
      expect(t.sent()[1]).toEqual({ type: "finish", utteranceId: "trial" });
      t.receive({ type: "audioFlushed" });
      jest.advanceTimersByTime(4999);
      expect(t.session.state).toBe("finalizing");
      jest.advanceTimersByTime(1);
      await expect(t.result).resolves.toMatchObject({ text: "cat dog fish" });
      await t.session.close();
    } finally {
      jest.useRealTimers();
    }
  });

  it("keeps a simultaneous next interim pending after a committed segment", async () => {
    const t = await connectGeminiSession();
    const events: { text: string; settled: boolean }[] = [];
    t.session.subscribe((event) => {
      if (event.type === "partial")
        events.push({ text: event.text, settled: event.settled });
    });
    t.session.requestCommit();
    t.receive({ type: "segment", text: "cat dog fish", interimText: "more" });
    expect(t.sent()).toHaveLength(2);
    expect(events).toEqual([
      { text: "cat dog fish", settled: true },
      { text: "cat dog fish more", settled: false },
    ]);
    t.receive({ type: "segment", text: "more" });
    expect(t.sent()[2]).toMatchObject({
      type: "acceptSettled",
      settledRevision: 2,
    });
    t.receive({ type: "complete" });
    await expect(t.result).resolves.toMatchObject({
      text: "cat dog fish more",
    });
    await t.session.close();
  });

  it("keeps valid text compatible with a relay without fast completion support", async () => {
    const t = await connectGeminiSession(false);
    t.session.requestCommit();
    t.receive({ type: "segment", text: "cat dog fish" });
    expect(t.sent()).toHaveLength(2);
    t.receive({ type: "complete" });
    await expect(t.result).resolves.toMatchObject({ text: "cat dog fish" });
    await t.session.close();
  });

  it.each([
    [3000, 14, "cat dog"],
    [5000, 4999, "cat"],
    [5000, 0, ""],
  ])(
    "uses the settled text at the %i ms deadline without provider completion (%i ms arrival, %s)",
    async (cap, arrival, text) => {
      jest.useFakeTimers();
      try {
        const t = await connectGeminiSession(true, cap);
        const final = jest.fn();
        t.session.subscribe((event) => {
          if (event.type === "final") final(event);
        });
        t.session.requestCommit();
        t.receive({ type: "audioFlushed" });
        jest.advanceTimersByTime(arrival);
        if (text) t.receive({ type: "segment", text });
        else t.receive({ type: "partial", text: "cat dog fish" });
        jest.advanceTimersByTime(cap - arrival - 1);
        expect(final).not.toHaveBeenCalled();
        jest.advanceTimersByTime(1);
        await expect(t.result).resolves.toMatchObject({ text });
        expect(final).toHaveBeenCalledTimes(1);
        t.receive({ type: "complete" });
        expect(final).toHaveBeenCalledTimes(1);
        await t.session.close();
      } finally {
        jest.useRealTimers();
      }
    },
  );

  it.each(["provider error", "disconnect", "unflushed audio"])(
    "does not score an earlier committed word if there is %s",
    async (failure) => {
      jest.useFakeTimers();
      try {
        const t = await connectGeminiSession();
        const final = jest.fn();
        t.session.subscribe((event) => {
          if (event.type === "final") final(event);
        });
        const checked = expect(t.result).rejects.toMatchObject({
          code:
            failure === "unflushed audio"
              ? "finalizationTimeout"
              : "transcriberFailure",
        });
        t.receive({ type: "segment", text: "cat" });
        t.session.requestCommit();
        if (failure !== "unflushed audio") t.receive({ type: "audioFlushed" });
        if (failure === "provider error")
          t.receive({ type: "error", code: "providerUnavailable" });
        if (failure === "disconnect") {
          t.socket.readyState = 3;
          t.socket.listeners.get("close")?.forEach((listener) => listener({}));
        }
        jest.advanceTimersByTime(5000);
        await checked;
        expect(final).not.toHaveBeenCalled();
        await t.session.close();
      } finally {
        jest.useRealTimers();
      }
    },
  );

  it("hands committed segments to the shared speech session and waits for completion", async () => {
    const h = create("gemini-live");
    const session = new SpeechSession(h.transcriber, {
      externallyControlledEnd: true,
      maximumUtteranceDurationMs: 20000,
    });
    const connecting = session.connect();
    await h.ready();
    await connecting;
    expect(h.transcriber.connectionInfo).toMatchObject({
      provider: "gemini-live",
      model: "gemini-3.5-transcribe-live",
    });
    const result = session.beginUtterance("trial");
    h.socket.message({ type: "partial", utteranceId: "trial", text: "wrong" });
    h.socket.message({
      type: "segment",
      utteranceId: "trial",
      text: "cat dog",
    });
    session.requestCommit();
    h.socket.message({ type: "segment", utteranceId: "trial", text: "fish" });
    expect(session.state).toBe("finalizing");
    h.socket.message({ type: "complete", utteranceId: "trial" });
    await expect(result).resolves.toMatchObject({ text: "cat dog fish" });
    await session.close();
  });
});

describe("Google Chirp 3 transcriber", () => {
  it("sends its ticket in the initial message rather than the WebSocket URL", async () => {
    const h = create();
    await h.ready();
    expect(JSON.parse(h.socket.sent[0] as string)).toMatchObject({
      token: "temporary-ticket",
      keyterms: ["cat", "dog", "fish"],
      useKeyterms: true,
    });
    expect(h.transcriber.connectionInfo?.provider).toBe("chirp3");
    await h.transcriber.close();
  });
  it("uses the existing SpeechSession for segmented text and final acknowledgement", async () => {
    const h = create();
    const session = new SpeechSession(h.transcriber, {
      externallyControlledEnd: true,
      maximumUtteranceDurationMs: 20000,
    });
    const connecting = session.connect();
    await Promise.resolve();
    h.socket.open();
    h.socket.message({
      type: "ready",
      utteranceId: "trial",
      model: "chirp_3",
      languageCode: "en-US",
      sampleRate: 16000,
    });
    await connecting;
    const result = session.beginUtterance("trial");
    session.pushAudio({
      samples: new Int16Array([1, -2]),
      sampleRate: 16000,
      capturedAtMs: 1,
    });
    expect([...new Uint8Array(h.socket.sent[1] as ArrayBuffer)]).toEqual([
      1, 0, 254, 255,
    ]);
    h.socket.message({ type: "segment", utteranceId: "trial", text: "cat" });
    expect(session.state).toBe("listening");
    session.requestCommit();
    h.socket.message({
      type: "segment",
      utteranceId: "trial",
      text: "dog fish",
    });
    expect(session.state).toBe("finalizing");
    h.socket.message({ type: "complete", utteranceId: "trial" });
    await expect(result).resolves.toMatchObject({ text: "cat dog fish" });
    await session.close();
  });
  it("keeps empty success separate from provider failure", async () => {
    const h = create();
    await h.ready();
    const events: TranscriberEvent[] = [];
    h.transcriber.subscribe((event) => events.push(event));
    h.transcriber.beginUtterance("trial");
    h.transcriber.requestCommit("trial");
    h.socket.message({
      type: "error",
      code: "providerUnavailable",
      utteranceId: "trial",
    });
    expect(events.some((event) => event.type === "commit")).toBe(false);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "error",
        utteranceId: "trial",
      }),
    );
    expect(h.socket.readyState).toBe(3);
    expect(h.transcriber.state).toBe("failed");
    await h.transcriber.close();
  });
  it("reports a disconnect between readiness and capture to the session immediately", async () => {
    const h = create();
    await h.ready();
    const session = new SpeechSession(h.transcriber, {
      maximumUtteranceDurationMs: 20000,
    });
    await session.connect();
    const events: TranscriberEvent[] = [];
    h.transcriber.subscribe((event) => events.push(event));
    h.socket.message({
      type: "error",
      code: "quotaExceeded",
      utteranceId: "trial",
    });
    expect(session.state).toBe("failed");
    expect(h.socket.readyState).toBe(3);
    h.socket.listeners.get("close")?.forEach((listener) => listener({}));
    expect(events).toEqual([
      expect.objectContaining({ type: "error", utteranceId: undefined }),
      expect.objectContaining({ type: "closed", expected: false }),
    ]);
    expect(() => session.beginUtterance("trial")).toThrow();
    await expect(h.transcriber.connect()).rejects.toThrow();
    await session.close();
  });
  it("cancels a connection while credentials are pending", async () => {
    let resolve!: (credential: { token: string; websocketUrl: string }) => void;
    const socketFactory = jest.fn();
    const transcriber = new GoogleChirp3Transcriber({
      utteranceId: "trial",
      languageCode: "en-US",
      keyterms: [],
      targetKeytermBiasEnabled: false,
      webSocketFactory: socketFactory,
      credentialProvider: () =>
        new Promise((done) => {
          resolve = done;
        }),
    });
    const cancelled = expect(transcriber.connect()).rejects.toMatchObject({
      code: "closed",
    });
    await transcriber.close();
    resolve({ token: "ticket", websocketUrl: "wss://relay.run.app/v1/stream" });
    await cancelled;
    expect(socketFactory).not.toHaveBeenCalled();
  });

  it("does not complete from partials or segments before explicit finish", async () => {
    const h = create();
    await h.ready();
    const events: TranscriberEvent[] = [];
    h.transcriber.subscribe((event) => events.push(event));
    h.transcriber.beginUtterance("trial");
    h.socket.message({
      type: "partial",
      utteranceId: "trial",
      text: "cat dog fish",
    });
    h.socket.message({
      type: "segment",
      utteranceId: "trial",
      text: "cat dog fish",
    });
    expect(
      events.some(
        (event) => event.type === "commit" && event.finalAcknowledgement,
      ),
    ).toBe(false);
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "partial", settled: false }),
        expect.objectContaining({
          type: "commit",
          finalAcknowledgement: false,
        }),
      ]),
    );
    await h.transcriber.close();
  });

  it("acknowledges healthy empty output only after finish", async () => {
    const h = create();
    await h.ready();
    const session = new SpeechSession(h.transcriber, {
      externallyControlledEnd: true,
      maximumUtteranceDurationMs: 20000,
    });
    await session.connect();
    const result = session.beginUtterance("trial");
    session.requestCommit();
    h.socket.message({ type: "complete", utteranceId: "trial" });
    await expect(result).resolves.toMatchObject({
      text: "",
      committedSegments: [],
    });
    await session.close();
  });

  it("rejects late output from another trial instead of registering it", async () => {
    const h = create();
    await h.ready();
    h.transcriber.beginUtterance("trial");
    h.socket.message({
      type: "segment",
      utteranceId: "previous-trial",
      text: "cat",
    });
    expect(h.transcriber.state).toBe("failed");
    await h.transcriber.close();
  });

  it("rejects a response acknowledging completion before finish", async () => {
    const h = create();
    await h.ready();
    h.transcriber.beginUtterance("trial");
    h.socket.message({ type: "complete", utteranceId: "trial" });
    expect(h.transcriber.state).toBe("failed");
    await h.transcriber.close();
  });
});
