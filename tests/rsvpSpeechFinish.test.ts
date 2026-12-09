import {
  stripRsvpSpeechFinishPhrase,
  hasAllRsvpSpeechTargets,
} from "../components/rsvpSpeech/rsvpSpeechFinish";

describe("RSVP spoken finish phrases", () => {
  it.each([
    "don't know",
    "dont know",
    "don’t know",
    "do not know",
    "dont no",
    "dunno",
  ])(
    "recognizes the bounded English variant %s and preserves preceding answers",
    (phrase) => {
      expect(
        stripRsvpSpeechFinishPhrase(`cat dog I ${phrase}.`, "en-US"),
      ).toEqual({ text: "cat dog", finished: true });
    },
  );
  it("does not match a phrase in the middle of speech or fuzzy target words", () => {
    expect(stripRsvpSpeechFinishPhrase("don't know cat", "en").finished).toBe(
      false,
    );
    expect(stripRsvpSpeechFinishPhrase("donut snow", "en").finished).toBe(
      false,
    );
    expect(stripRsvpSpeechFinishPhrase("know", "en").finished).toBe(false);
  });
  it("removes consecutive trailing commands without removing earlier speech", () => {
    expect(
      stripRsvpSpeechFinishPhrase(
        "don't know cat dog I don't know. I do not know. Dunno.",
        "en-US",
      ),
    ).toEqual({ text: "don't know cat dog", finished: true });
    expect(
      stripRsvpSpeechFinishPhrase("I don't know, don't know", "en"),
    ).toEqual({ text: "", finished: true });
  });
  it.each(["I'm done.", "I’m done", "IM DONE!", "I   am done"] as const)(
    "accepts the exact English finish form %s",
    (command) => {
      expect(
        stripRsvpSpeechFinishPhrase(
          `window fish ${command}`,
          "en-US",
          "I'm done",
        ),
      ).toEqual({ text: "window fish", finished: true });
    },
  );
  it("accepts different forms of the same command in consecutive suffixes", () => {
    expect(
      stripRsvpSpeechFinishPhrase(
        "window I’m done. I am done! im done.",
        "en-US",
        "I am done",
      ),
    ).toEqual({ text: "window", finished: true });
  });
  it.each([
    ["tiger I'm down.", "I'm done"],
    ["tiger done.", "I'm done"],
    ["I'm done. window", "I'm done"],
    ["tiger well stop.", "we'll stop"],
    ["tiger don't know.", "I don't know"],
    ["tiger let's stop.", "…"],
  ])("does not interpret %s as the configured %s", (text, phrase) => {
    expect(stripRsvpSpeechFinishPhrase(text, "en-US", phrase)).toEqual({
      text,
      finished: false,
    });
  });
  it("preserves a preceding answer I for a custom command", () => {
    expect(
      stripRsvpSpeechFinishPhrase("cat I. End trial.", "en-US", "end trial"),
    ).toEqual({ text: "cat I.", finished: true });
  });
  it("normalizes the shape, but not the absence, of a custom apostrophe", () => {
    expect(
      stripRsvpSpeechFinishPhrase(
        "livre. J’arrête ici!",
        "fr-FR",
        "j'arrête ici",
      ),
    ).toEqual({ text: "livre.", finished: true });
    expect(
      stripRsvpSpeechFinishPhrase(
        "livre. jarrête ici!",
        "fr-FR",
        "j'arrête ici",
      ).finished,
    ).toBe(false);
  });
  it("supports custom localized phrases and disabling the command", () => {
    expect(
      stripRsvpSpeechFinishPhrase("کتاب نمی‌دانم", "fa", "نمی‌دانم"),
    ).toEqual({ text: "کتاب", finished: true });
    expect(
      stripRsvpSpeechFinishPhrase("کتاب نمی‌دانم نمی‌دانم", "fa", "نمی‌دانم"),
    ).toEqual({ text: "کتاب", finished: true });
    expect(
      stripRsvpSpeechFinishPhrase("cat don't know", "en", "").finished,
    ).toBe(false);
  });
  it("normalizes Persian character and half-space variants without merging separate words", () => {
    expect(
      stripRsvpSpeechFinishPhrase("کتاب. تموم كردم؟", "fa-IR", "تموم کردم"),
    ).toEqual({ text: "کتاب.", finished: true });
    expect(
      stripRsvpSpeechFinishPhrase("کتاب نميدانم", "fa-IR", "نمی‌دانم"),
    ).toEqual({ text: "کتاب", finished: true });
    expect(
      stripRsvpSpeechFinishPhrase("کتاب تمومکردم", "fa-IR", "تموم کردم")
        .finished,
    ).toBe(false);
  });
  it("uses the scoring policy rather than counting recognized words", () => {
    const targets = ["cat", "dog", "fish"];
    expect(
      hasAllRsvpSpeechTargets("cat wrong other", targets, "en", true),
    ).toBe(false);
    expect(hasAllRsvpSpeechTargets("dog cat fish", targets, "en", true)).toBe(
      true,
    );
    expect(hasAllRsvpSpeechTargets("dog cat fish", targets, "en", false)).toBe(
      false,
    );
  });
});
