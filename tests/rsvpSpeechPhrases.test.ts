import { getPhrases } from "../parameters/phrasesRegistry";
import {
  readRsvpSpeechPhrase,
  rsvpSpeechFinishInstructions,
} from "../components/rsvpSpeech/rsvpSpeechPhrases";

jest.mock("../parameters/phrasesRegistry", () => ({ getPhrases: jest.fn() }));

beforeEach(() => {
  jest.mocked(getPhrases).mockReturnValue({
    T_rsvpSpeechReadingInstruction: { en: "Read aloud.", fa: "بلند بخوان" },
    T_rsvpSpeechFinishPhraseInstruction: { en: "Say “[[XXX]]” to finish." },
    T_rsvpSpeechSpaceFinishInstruction: { en: "Press **Space** to finish." },
  });
});

it("uses the study language first and does not expose a missing key", () => {
  expect(readRsvpSpeechPhrase("T_rsvpSpeechReadingInstruction", "fa")).toBe(
    "بلند بخوان",
  );
  expect(readRsvpSpeechPhrase("T_rsvpSpeechReadingInstruction", "fr")).toBe(
    "Read aloud.",
  );
  expect(readRsvpSpeechPhrase("T_missing", "en")).toBe("");
});

it("displays the current condition's finish phrase and the Space shortcut", () => {
  expect(rsvpSpeechFinishInstructions("en", "Quit", true)).toBe(
    "Say “<strong><bdi>Quit</bdi></strong>” to finish.\n\nPress **Space** to finish.",
  );
  expect(rsvpSpeechFinishInstructions("en", "", true)).toBe(
    "Press **Space** to finish.",
  );
  expect(rsvpSpeechFinishInstructions("en", "Quit", false)).toBe(
    "Say “<strong><bdi>Quit</bdi></strong>” to finish.",
  );
});

it("inserts spreadsheet values as text, not markup or substitution patterns", () => {
  expect(rsvpSpeechFinishInstructions("en", "<$&>", false)).toBe(
    "Say “<strong><bdi>&#60;&#36;&#38;&#62;</bdi></strong>” to finish.",
  );
});
