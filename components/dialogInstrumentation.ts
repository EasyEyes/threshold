/**
 * Simulator dialog events, backed by the shared production-capable Swal core.
 * The core also accepts persistence sinks without changing this API.
 */
import { publishDialogOpened, publishDialogClosed } from "./simulatedState";
import {
  currentDialogId,
  installDialogTraceCore,
  type DialogTraceEvent,
} from "./dialogTraceCore";

const publish = (event: DialogTraceEvent): void => {
  if (event.type === "opened") {
    publishDialogOpened(
      "swal",
      event.label ?? "",
      `Swal: ${event.label ?? ""}`,
    );
    return;
  }
  // SweetAlert resolves on every close path, including ones that never call
  // Swal.close(). A late resolution from an older dialog must not clear a
  // newer dialog's title.
  if (
    (event.type === "resolved" || event.type === "closed") &&
    event.dialogId === currentDialogId()
  )
    publishDialogClosed();
};

export function installDialogReporter(): void {
  installDialogTraceCore(publish);
}
