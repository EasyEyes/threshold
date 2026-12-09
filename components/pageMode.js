/**
 * Page mode: the light-gray HTML page backdrop.
 *
 * `easyeyes-gray-bg` on body/html pins them to #eee !important (threshold
 * css), which beats the inline screenColorRGBA the trial phase writes. Every
 * HTML page (title, compatibility, consent/debrief forms) enters page mode
 * while it is up and MUST exit when it is done — a latch left on overrides
 * the experiment's screen color for the rest of the session.
 *
 * This module owns the class only. Each caller saves/restores its own inline
 * body background (titlePage, compatibilityUI already do) — the class is the
 * shared fact, the inline color is the caller's.
 */
const PAGE_MODE_CLASS = "easyeyes-gray-bg";

export const enterPageMode = () => {
  document.body.classList.add(PAGE_MODE_CLASS);
  document.documentElement.classList.add(PAGE_MODE_CLASS);
};

export const exitPageMode = () => {
  document.body.classList.remove(PAGE_MODE_CLASS);
  document.documentElement.classList.remove(PAGE_MODE_CLASS);
};
