import type { PageModel } from "./wordTimings";

export interface PageTranscriber {
  readonly model: PageModel;
  transcribe(wav: Blob, signal: AbortSignal): Promise<unknown>;
}

async function post(
  url: string | URL,
  body: Blob | FormData,
  signal: AbortSignal,
) {
  const response = await fetch(url, {
    method: "POST",
    body,
    signal,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) throw new Error("Page transcription failed.");
  return response.json();
}

// A batch token is consumed by a single upload. Never use a realtime token or
// give this client an API key. The caller supplies the authorized token issuer.
export function scribePageTranscriber(
  getBatchToken: (signal: AbortSignal) => Promise<string>,
  language: string,
): PageTranscriber {
  return {
    model: "scribe_v3",
    async transcribe(wav, signal) {
      const token = await getBatchToken(signal);
      if (typeof token !== "string" || !token.trim() || signal.aborted)
        throw new Error("Batch token unavailable.");
      const url = new URL("https://api.elevenlabs.io/v1/speech-to-text");
      url.searchParams.set("token", token);
      const form = new FormData();
      form.set("file", wav, "page.wav");
      form.set("model_id", this.model);
      form.set("language_code", language);
      form.set("timestamps_granularity", "word");
      form.set("no_verbatim", "false");
      return post(url, form, signal);
    },
  };
}

// The relay, not the browser, owns Google authentication and model selection.
export function geminiPageTranscriber(relay: string): PageTranscriber {
  return {
    model: "gemini-transcribe-1",
    transcribe: (wav, signal) => post(relay, wav, signal),
  };
}
