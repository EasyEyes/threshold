import { assign, setup } from "xstate";

export type ProceedSource = "click" | "keyboard" | "keypad";

interface BreakInput {
  minimumDurationMs: number;
  allowClick: boolean;
  allowKeyboard: boolean;
  allowKeypad: boolean;
}

type BreakEvent =
  | { type: "MOUNTED" }
  | { type: "PROCEED"; source: ProceedSource }
  | { type: "CANCEL" }
  | { type: "RESTART" }
  | { type: "FAIL"; error: unknown };

export const breakMachine = setup({
  types: {
    context: {} as BreakInput & { error?: unknown },
    input: {} as BreakInput,
    events: {} as BreakEvent,
  },
  delays: {
    minimumBreak: ({ context }) => context.minimumDurationMs,
  },
}).createMachine({
  id: "break",
  context: ({ input }) => input,
  initial: "mounting",
  on: {
    CANCEL: ".cancelled",
    RESTART: ".restarted",
    FAIL: {
      target: ".failed",
      actions: assign({ error: ({ event }) => event.error }),
    },
  },
  states: {
    mounting: { on: { MOUNTED: "mandatory" } },
    mandatory: { after: { minimumBreak: "ready" } },
    ready: {
      on: {
        PROCEED: {
          guard: ({ context, event }) => {
            if (event.source === "click") return context.allowClick;
            if (event.source === "keyboard") return context.allowKeyboard;
            return context.allowKeypad;
          },
          target: "completed",
        },
      },
    },
    completed: { type: "final" },
    cancelled: { type: "final" },
    restarted: { type: "final" },
    failed: { type: "final" },
  },
});
