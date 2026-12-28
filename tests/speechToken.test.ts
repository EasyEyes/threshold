/**
 * @jest-environment jsdom
 */

import {
  buildSpeechTokenEndpoint,
  createSpeechTokenProvider,
  createSpeechCredentialProvider,
} from "../components/speech/speechToken";
import { TranscriberError } from "../components/speech/transcriber";

describe("buildSpeechTokenEndpoint", () => {
  it.each([
    [
      "https://easyeyes.app",
      "https://easyeyes.app/.netlify/functions/speech-token",
    ],
    [
      "https://deploy-preview-123--easyeyes.netlify.app",
      "https://deploy-preview-123--easyeyes.netlify.app/.netlify/functions/speech-token",
    ],
    [
      "http://localhost:8888",
      "http://localhost:8888/.netlify/functions/speech-token",
    ],
  ])("accepts a trusted EasyEyes service origin", (base, expected) => {
    expect(buildSpeechTokenEndpoint(base)).toBe(expected);
  });

  it.each([
    "https://attacker.example",
    "https://easyeyes.app.attacker.example",
    "http://easyeyes.app",
    "https://user:password@easyeyes.app",
    "not a URL",
  ])("rejects an untrusted service origin", (base) => {
    expect(() => buildSpeechTokenEndpoint(base)).toThrow(TranscriberError);
  });
});

describe("createSpeechTokenProvider", () => {
  it.each(["elevenlabs-batch", "gemini-batch"] as const)(
    "cancelling %s also stops the token request",
    async (provider) => {
      const controller = new AbortController();
      const fetchImpl = jest.fn(
        (_url: unknown, init?: RequestInit) =>
          new Promise<Response>((_, reject) => {
            init!.signal!.addEventListener("abort", () =>
              reject(new Error("aborted")),
            );
          }),
      );
      const issue = createSpeechCredentialProvider(provider, {
        endpoint: "https://easyeyes.app/.netlify/functions/speech-token",
        requestContext: () => ({
          experimentFullPath: "owner/test",
          pavloviaSessionToken: "test",
        }),
        fetchImpl,
      });
      const pending = issue(controller.signal);
      controller.abort();
      await expect(pending).rejects.toMatchObject({
        code: "credentialFailure",
      });
      await expect(issue(controller.signal)).rejects.toThrow();
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    },
  );
  it("passes the credential retry delay to the reading queue", async () => {
    const issue = createSpeechCredentialProvider("gemini-batch", {
      endpoint: "https://easyeyes.app/.netlify/functions/speech-token",
      requestContext: () => ({
        experimentFullPath: "owner/test",
        pavloviaSessionToken: "test",
      }),
      fetchImpl: async () =>
        ({
          status: 429,
          headers: {
            get: (name: string) => (name === "Retry-After" ? "60" : null),
          },
        }) as Response,
    });
    await expect(issue()).rejects.toMatchObject({
      code: "rateLimited",
      delayMs: 60000,
    });
  });
  it("only accepts the HTTPS reading route for a remote Gemini batch upload", async () => {
    const get = (uploadUrl: string) =>
      createSpeechCredentialProvider("gemini-batch", {
        endpoint: "https://easyeyes.app/.netlify/functions/speech-token",
        requestContext: () => ({
          experimentFullPath: "owner/test",
          pavloviaSessionToken: "session",
        }),
        fetchImpl: async () =>
          ({
            ok: true,
            json: async () => ({ token: "test-ticket", uploadUrl }),
          }) as Response,
      })();
    const url = "https://relay.run.app/v1/gemini/reading";
    await expect(get(url)).resolves.toEqual({
      token: "test-ticket",
      uploadUrl: url,
    });
    for (const bad of [
      url.replace("https:", "http:"),
      url + "?x=1",
      url.replace("reading", "stream"),
    ])
      await expect(get(bad)).rejects.toThrow();
  });
  it("returns the relay address only for Chirp 3", async () => {
    const provider = createSpeechCredentialProvider("chirp3", {
      endpoint: "https://easyeyes.app/.netlify/functions/speech-token",
      requestContext: () => ({
        experimentFullPath: "owner/test",
        pavloviaSessionToken: "session",
      }),
      fetchImpl: jest.fn(async () => ({
        ok: true,
        json: async () => ({
          token: "ticket",
          websocketUrl: "wss://relay.run.app/v1/stream",
        }),
      })) as unknown as typeof fetch,
    });
    await expect(provider()).resolves.toEqual({
      token: "ticket",
      websocketUrl: "wss://relay.run.app/v1/stream",
    });
  });

  it.each([
    "ws://relay.run.app/v1/stream",
    "wss://user:secret@relay.run.app/v1/stream",
    "wss://relay.run.app/v1/stream?token=secret",
  ])("rejects an unsafe relay address %s", async (websocketUrl) => {
    const provider = createSpeechCredentialProvider("chirp3", {
      endpoint: "https://easyeyes.app/.netlify/functions/speech-token",
      requestContext: () => ({
        experimentFullPath: "owner/test",
        pavloviaSessionToken: "session",
      }),
      fetchImpl: jest.fn(async () => ({
        ok: true,
        json: async () => ({ token: "ticket", websocketUrl }),
      })) as unknown as typeof fetch,
    });
    await expect(provider()).rejects.toMatchObject({
      code: "credentialFailure",
    });
  });
  it("does not send a Pavlovia session to an untrusted default endpoint", async () => {
    window.history.replaceState(
      {},
      "",
      "/?preview-deploy=https%3A%2F%2Fattacker.example",
    );
    const fetchImpl = jest.fn();
    const provider = createSpeechTokenProvider("elevenlabs", {
      requestContext: () => ({
        experimentFullPath: "scientist/study",
        pavloviaSessionToken: "private-session-token",
      }),
      fetchImpl: fetchImpl as typeof fetch,
    });

    await expect(provider()).rejects.toMatchObject({
      code: "invalidConfiguration",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
