import { TranscriberError } from "../transcriber";
import type { PageTranscriber } from "./transcribers";

export class PageRateLimitError extends TranscriberError {
  readonly delayMs: number;
  constructor(response: Response) {
    super("rateLimited", "Page request rate limited.", { retryable: true });
    const after = response.headers?.get("Retry-After")?.trim();
    const ms = !after
      ? 0
      : /^\d+$/.test(after)
      ? Number(after) * 1000
      : Date.parse(after) - Date.now();
    this.delayMs = Number.isNaN(ms) ? 0 : Math.max(0, ms);
  }
}

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(new Error("Reading upload cancelled."));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal.addEventListener("abort", abort, { once: true });
  });
}

// Retry credential acquisition and explicit rejections only. A network
// failure after posting audio does not tell us whether it was processed.
export function withPageRetries(
  provider: PageTranscriber,
  armTimeout: (delayMs: number, wavBytes: number) => void,
): PageTranscriber {
  return {
    model: provider.model,
    async transcribe(wav, signal) {
      // A page may need several sequential requests. Only retry this WAV.
      if (!signal.aborted) armTimeout(0, wav.size);
      for (let attempt = 0; ; attempt++) {
        if (signal.aborted) throw new Error("Reading upload cancelled.");
        try {
          return await provider.transcribe(wav, signal);
        } catch (error) {
          if (
            signal.aborted ||
            attempt >= 2 ||
            !(error instanceof TranscriberError) ||
            !error.retryable ||
            !(
              error instanceof PageRateLimitError ||
              error.code === "credentialFailure"
            )
          )
            throw error;
          const delay = Math.max(
            500 * 2 ** attempt,
            error instanceof PageRateLimitError ? error.delayMs : 0,
          );
          armTimeout(delay, wav.size);
          await pause(delay, signal);
        }
      }
    },
  };
}
