import { getEasyEyesBaseUrl } from "../easyeyesBaseUrl";
import { TranscriberError } from "./transcriber";
import { PageRateLimitError } from "./batch/retry";

export type GoogleRelayProvider = "chirp3" | "gemini-live";
export type SpeechProvider = "elevenlabs" | "deepgram" | GoogleRelayProvider;

export const isGoogleRelayProvider = (
  provider: unknown,
): provider is GoogleRelayProvider =>
  provider === "chirp3" || provider === "gemini-live";

export const getSpeechRelayUrl = (
  value: string,
  provider: GoogleRelayProvider,
): string => {
  const url = new URL(value);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (
    (url.protocol !== "wss:" && !(local && url.protocol === "ws:")) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !==
      (provider === "gemini-live" ? "/v1/gemini/stream" : "/v1/stream")
  )
    throw new Error("Invalid speech relay URL.");
  return url.toString();
};

export interface SpeechCredential {
  readonly token: string;
  readonly websocketUrl?: string;
  readonly uploadUrl?: string;
}

export interface SpeechTokenRequestContext {
  readonly experimentFullPath: string;
  readonly pavloviaSessionToken: string;
}

export interface SpeechTokenProviderOptions {
  readonly requestContext: () => SpeechTokenRequestContext;
  readonly endpoint?: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}

const SPEECH_TOKEN_PATH = "/.netlify/functions/speech-token";
const SPEECH_TOKEN_PROTOCOL_VERSION = 1;
const DEFAULT_TIMEOUT_MS = 5000;
const PRODUCTION_ORIGIN = "https://easyeyes.app";
const NETLIFY_PREVIEW_ORIGIN = /^https:\/\/[a-z0-9-]+--easyeyes\.netlify\.app$/;
const LOCAL_DEVELOPMENT_ORIGIN = /^http:\/\/localhost:\d+$/;

export const buildSpeechTokenEndpoint = (baseUrl: string): string => {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    throw new TranscriberError(
      "invalidConfiguration",
      "The speech credential service URL is invalid.",
    );
  }

  const trusted =
    base.origin === PRODUCTION_ORIGIN ||
    NETLIFY_PREVIEW_ORIGIN.test(base.origin) ||
    LOCAL_DEVELOPMENT_ORIGIN.test(base.origin);
  if (!trusted || base.username || base.password) {
    throw new TranscriberError(
      "invalidConfiguration",
      "The speech credential service URL is not trusted.",
    );
  }

  return `${base.origin}${SPEECH_TOKEN_PATH}`;
};

export const createSpeechCredentialProvider = (
  provider: SpeechProvider | "elevenlabs-batch" | "gemini-batch",
  options: SpeechTokenProviderOptions,
): ((signal?: AbortSignal) => Promise<SpeechCredential>) => {
  if (!options || typeof options.requestContext !== "function") {
    throw new TranscriberError(
      "invalidConfiguration",
      "A Pavlovia session context provider is required.",
    );
  }
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new TranscriberError(
      "invalidConfiguration",
      "Token request timeout must be a finite positive number.",
    );
  }

  return async (signal) => {
    if (signal?.aborted) throw new Error("Credential request cancelled.");
    const fetchImpl = options.fetchImpl ?? globalThis.fetch;
    if (typeof fetchImpl !== "function") {
      throw new TranscriberError(
        "unsupported",
        "Credential requests are unavailable in this browser.",
      );
    }
    const endpoint =
      options.endpoint ?? buildSpeechTokenEndpoint(await getEasyEyesBaseUrl());
    const context = options.requestContext();
    if (
      !context.experimentFullPath.trim() ||
      !context.pavloviaSessionToken.trim()
    ) {
      throw new TranscriberError(
        "credentialFailure",
        "The active Pavlovia session is unavailable.",
      );
    }

    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) throw new Error("Credential request cancelled.");
    signal?.addEventListener("abort", abort, { once: true });
    const timeoutId = globalThis.setTimeout(
      () => controller.abort(),
      timeoutMs,
    );
    try {
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          protocolVersion: SPEECH_TOKEN_PROTOCOL_VERSION,
          provider,
          experimentFullPath: context.experimentFullPath,
          pavloviaSessionToken: context.pavloviaSessionToken,
        }),
        cache: "no-store",
        signal: controller.signal,
      });
      if (
        response.status === 429 &&
        (provider === "elevenlabs-batch" || provider === "gemini-batch")
      )
        throw new PageRateLimitError(response);
      if (!response.ok) {
        throw new TranscriberError(
          "credentialFailure",
          "A realtime transcription credential could not be issued.",
          { retryable: response.status === 429 || response.status >= 500 },
        );
      }
      const body = (await response.json()) as {
        token?: unknown;
        websocketUrl?: unknown;
        uploadUrl?: unknown;
      };
      if (typeof body.token !== "string" || !body.token.trim()) {
        throw new TranscriberError(
          "credentialFailure",
          "The credential service returned an invalid response.",
          { retryable: true },
        );
      }
      if (provider === "gemini-batch") {
        if (typeof body.uploadUrl !== "string")
          throw new Error("Missing upload URL.");
        const url = new URL(body.uploadUrl);
        const local =
          url.hostname === "localhost" || url.hostname === "127.0.0.1";
        if (
          (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
          url.username ||
          url.password ||
          url.search ||
          url.hash ||
          url.pathname !== "/v1/gemini/reading"
        )
          throw new Error("Invalid reading relay URL.");
        return { token: body.token, uploadUrl: url.href };
      }
      if (isGoogleRelayProvider(provider)) {
        if (typeof body.websocketUrl !== "string")
          throw new Error("Missing speech relay URL.");
        return {
          token: body.token,
          websocketUrl: getSpeechRelayUrl(body.websocketUrl, provider),
        };
      }
      return { token: body.token };
    } catch (error) {
      if (error instanceof TranscriberError) throw error;
      throw new TranscriberError(
        "credentialFailure",
        "The realtime transcription credential request failed.",
        { retryable: true, originalError: error },
      );
    } finally {
      signal?.removeEventListener("abort", abort);
      globalThis.clearTimeout(timeoutId);
    }
  };
};

export const createSpeechTokenProvider = (
  provider: SpeechProvider,
  options: SpeechTokenProviderOptions,
): (() => Promise<string>) => {
  const credentials = createSpeechCredentialProvider(provider, options);
  return async () => (await credentials()).token;
};
