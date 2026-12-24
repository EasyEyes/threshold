import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

export interface ParticipantApp {
  render(screen: ReactNode): void;
  unmount(): void;
}

const apps = new WeakMap<HTMLElement, ParticipantApp>();

/** Leave PsychoJS dialogs, the loading UI and the calibrator in their own hosts. */
export function mountParticipantApp(
  host: HTMLElement | null,
): ParticipantApp | undefined {
  // An older compiled template can still run the legacy workflows.
  if (!host) return undefined;
  const existing = apps.get(host);
  if (existing) return existing;

  const root = createRoot(host);
  const onPageHide = (event: PageTransitionEvent) => {
    if (!event.persisted) app.unmount();
  };
  const app: ParticipantApp = {
    render(screen) {
      if (apps.get(host) === app)
        root.render(<StrictMode>{screen}</StrictMode>);
    },
    unmount() {
      if (apps.get(host) !== app) return;
      apps.delete(host);
      window.removeEventListener("pagehide", onPageHide);
      root.unmount();
    },
  };
  apps.set(host, app);
  // Study termination still needs a host for debrief, saving and completion.
  window.addEventListener("pagehide", onPageHide);
  app.render(null);
  return app;
}
