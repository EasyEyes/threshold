import { useLayoutEffect, useRef } from "react";
import { useSelector } from "react-redux";
import { useSelector as useActorSelector } from "@xstate/react";
import type { ActorRefFrom } from "xstate";
import { renderMarkdown } from "../../../components/markdownInline";
import { hideCursor, showCursor } from "../../../components/utils";
import { selectLocale } from "../../app/participantStore";
import type { breakMachine } from "./breakMachine";

interface Props {
  id: number;
  actor: ActorRefFrom<typeof breakMachine>;
  title: string;
  hint: string;
  proceedLabel: string;
  onProceed(): void;
  onReady(): void;
}

export function BreakScreen({
  id,
  actor,
  title,
  hint,
  proceedLabel,
  onProceed,
  onReady,
}: Props) {
  const { language, direction } = useSelector(selectLocale);
  const ready = useActorSelector(actor, (state) => state.matches("ready"));
  const { allowClick, allowKeyboard } = actor.getSnapshot().context;
  const dialog = useRef<HTMLElement>(null);
  const titleId = `ee-react-break-title-${id}`;
  const hintId = `ee-react-break-hint-${id}`;

  useLayoutEffect(() => {
    const element = dialog.current!;
    const previous = document.activeElement;
    element.focus({ preventScroll: true });
    actor.send({ type: "MOUNTED" });
    return () => {
      if (
        element.contains(document.activeElement) &&
        previous instanceof HTMLElement &&
        previous.isConnected
      )
        previous.focus({ preventScroll: true });
    };
  }, [actor]);

  useLayoutEffect(() => {
    if (!ready) return;
    const restore =
      allowClick && document.body.classList.contains("hide-cursor");
    if (allowClick) showCursor();
    onReady();
    return () => {
      if (restore) hideCursor();
    };
  }, [ready, allowClick, onReady]);

  return (
    <section
      className="popup-container"
      style={{ display: "block" }}
      data-visit-id={id}
      data-ready={ready}
      data-renderer="react"
      role="dialog"
      ref={dialog}
      tabIndex={-1}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={ready ? hintId : undefined}
      lang={language}
      dir={direction}
      onKeyDown={(event) => {
        if (event.key === "Tab") {
          event.preventDefault();
          dialog.current?.querySelector("button")?.focus();
        }
        // A focused button would otherwise turn a disallowed Enter into a click.
        if (event.key === "Enter" && (!allowKeyboard || event.repeat))
          event.preventDefault();
      }}
    >
      <div className="popup-background" />
      <div className="popup">
        <h1
          id={titleId}
          className="popup-title"
          dangerouslySetInnerHTML={{ __html: renderMarkdown(title) }}
        />
        {ready && (
          <p
            id={hintId}
            role="status"
            className="popup-sub-text"
            style={{ display: "block" }}
            dangerouslySetInnerHTML={{ __html: renderMarkdown(hint) }}
          />
        )}
        {ready && allowClick && (
          <button
            type="button"
            className="popup-continue-button"
            style={{ display: "block" }}
            onClick={onProceed}
            dangerouslySetInnerHTML={{ __html: renderMarkdown(proceedLabel) }}
          />
        )}
      </div>
    </section>
  );
}
