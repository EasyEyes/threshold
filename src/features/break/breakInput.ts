import { filter, fromEvent, map, merge, Observable, EMPTY } from "rxjs";

interface Receiver {
  onData: (message: { response?: string }) => void;
}

// Claim the receiver during the delay too. Early Return messages must never
// fall through to the trial's response queue.
function keypadReturns(receiver: Receiver, returnLabel: string) {
  return new Observable<"keypad">((subscriber) => {
    const previous = receiver.onData;
    const handle: Receiver["onData"] = (message) => {
      if (typeof message?.response !== "string") return;
      const key = message.response.toLowerCase();
      if (key === "return" || key === returnLabel) subscriber.next("keypad");
    };
    // Register teardown before assignment in case a device setter throws.
    subscriber.add(() => {
      if (receiver.onData === handle) receiver.onData = previous;
    });
    receiver.onData = handle;
  });
}

export function breakInput(
  allowKeyboard: boolean,
  receiver: Receiver | undefined,
  returnLabel: string,
) {
  const keys = fromEvent<KeyboardEvent>(document, "keydown").pipe(
    filter(
      (event) => event.key === "Enter" && !event.repeat && !event.isComposing,
    ),
    map((event) => ({ source: "keyboard" as const, event })),
  );
  return merge(
    allowKeyboard ? keys : EMPTY,
    receiver
      ? keypadReturns(receiver, returnLabel.toLowerCase()).pipe(
          map((source) => ({ source, event: undefined })),
        )
      : EMPTY,
  );
}
