// Title page shown at the start of the study, controlled by _showTitlePage.

import { readi18nPhrases } from "./readPhrases";
import { enterPageMode, exitPageMode } from "./pageMode";
import { renderMarkdown } from "./markdownInline.js";
import { syncEarlyExitAdvice } from "./earlyExitAdvice";
import { clearFullscreenWasLost, requestNativeFullscreen } from "./utils.js";
import {
  SIM_PHASE,
  simulateActive,
  publishPhaseEntered,
  publishResponseAffordance,
} from "./simulatedState.ts";
import { createLanguageSelector } from "./compatibilityUI.js";

const TITLE_PAGE_ID = "easyeyes-title-page";
const TITLE_PAGE_BUTTON_ID = "easyeyes-title-page-proceed-button";
const TITLE_PAGE_LANGUAGE_WRAPPER_ID = "easyeyes-title-page-language-wrapper";
const TITLE_PAGE_LANGUAGE_TOP_MOBILE = "7rem";

const isRTLLanguage = (languageValue) =>
  (readi18nPhrases("EE_LanguageDirection", languageValue) || "LTR")
    .toString()
    .toLowerCase() === "rtl";

const tryReadPhrase = (key, languageValue) => {
  try {
    return readi18nPhrases(key, languageValue) || "";
  } catch {
    return "";
  }
};

/**
 * If _showTitlePage requests it, show the study's title (and optionally
 * description) plus a Proceed button. Dismisses the title page immediately on
 * Proceed; fullscreen is entered in the same click (native API, no RC dialog)
 * so the following page is already full-screen. Resolves immediately when
 * _showTitlePage is "none" or unset.
 *
 * @param {object} paramReader paramReader instance from PsychoJS / EasyEyes
 * @param {object} rc          Remote Calibrator instance (or anything with a
 *                             `.language.value` ISO code and `.newLanguage()`)
 * @returns {Promise<void>}
 */
export async function showTitlePage(paramReader, rc) {
  const mode = (paramReader.read("_showTitlePage")?.[0] || "title").trim();

  if (mode === "none") return;

  const title = paramReader.read("_online1Title")?.[0] || "";
  const description =
    mode === "titleAndDescription"
      ? paramReader.read("_online2Description")?.[0] || ""
      : "";

  // If we have nothing to show, treat as "none".
  if (!title && !description) return;

  const getLanguageValue = () => rc?.language?.value || "en";
  const computeProceedLabel = () =>
    readi18nPhrases("T_proceed", getLanguageValue()) || "Proceed";

  return new Promise((resolve) => {
    enterPageMode();
    const savedBodyBg = document.body.style.backgroundColor;
    document.body.style.backgroundColor = "#eee";
    // Suppress body scrollbars while the title page is visible.
    const savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const container = document.createElement("div");
    container.id = TITLE_PAGE_ID;
    container.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: #eee;
      z-index: 1000000;
      display: flex;
      flex-direction: column;
      overflow-y: auto;
    `;

    const smallScreen = window.matchMedia("(max-width: 480px)").matches;
    const edge = smallScreen ? "1rem" : "2rem";
    const showLanguageSelector = !!paramReader.read(
      "_languageSelectionByParticipantBool",
    )?.[0];

    const inner = document.createElement("div");
    // Static layout styles. Direction / text-align are applied separately.
    inner.style.flex = "1";
    inner.style.maxWidth = "900px";
    inner.style.boxSizing = "border-box";
    // Top padding is measured from the title block after layout, since the
    // title may wrap to any number of lines.
    inner.style.padding = "0 0 clamp(20px, 5vh, 60px) 0";

    const TITLE_FONT_FAMILY =
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Open Sans', 'Helvetica Neue', sans-serif";

    const titleBlock = document.createElement("div");
    titleBlock.id = "easyeyes-title-page-title-block";
    titleBlock.style.position = "fixed";
    titleBlock.style.top = smallScreen ? "1rem" : "2rem";
    titleBlock.style.margin = "0";
    titleBlock.style.padding = "0";
    titleBlock.style.maxWidth = smallScreen
      ? "calc(100vw - 2rem)"
      : "calc(100vw - 4rem)";
    titleBlock.style.color = "#000";
    titleBlock.style.pointerEvents = "none";
    titleBlock.style.zIndex = "1000007";
    titleBlock.style.fontFamily = TITLE_FONT_FAMILY;

    const welcomeEl = document.createElement("div");
    welcomeEl.id = "easyeyes-title-page-welcome";
    welcomeEl.style.margin = "0 0 0.15em 0";
    welcomeEl.style.padding = "0";
    welcomeEl.style.fontFamily = TITLE_FONT_FAMILY;
    welcomeEl.style.fontSize = "1.4rem";
    welcomeEl.style.fontWeight = "400";
    welcomeEl.style.color = "#000";
    welcomeEl.style.lineHeight = "1.6";
    welcomeEl.textContent = tryReadPhrase("EE_Welcome", getLanguageValue());
    if (!welcomeEl.textContent) welcomeEl.style.display = "none";

    const titleEl = document.createElement("h1");
    titleEl.id = "easyeyes-title-page-title";
    titleEl.style.margin = "0";
    titleEl.style.padding = "0";
    titleEl.style.fontFamily = TITLE_FONT_FAMILY;
    titleEl.style.fontSize = smallScreen ? "1.8rem" : "2.5rem";
    titleEl.style.fontWeight = "400";
    titleEl.style.color = "#000";
    titleEl.style.lineHeight = smallScreen ? "120%" : "100%";
    titleEl.style.whiteSpace = "pre-line";
    titleEl.innerHTML = renderMarkdown(title);

    titleBlock.appendChild(welcomeEl);
    titleBlock.appendChild(titleEl);

    // Early-exit advice (Prolific only — the phrase names Prolific's
    // redirect/Return flow), above the description.
    syncEarlyExitAdvice(inner, getLanguageValue());

    let descEl = null;
    if (description) {
      descEl = document.createElement("div");
      descEl.style.cssText = `
        font-size: clamp(16px, 2vw, 18px);
        line-height: 1.5;
        margin-bottom: clamp(20px, 4vh, 40px);
      `;
      descEl.innerHTML = renderMarkdown(description);
      // Collapse the leading margin of the first rendered block (<p>, <ul>, …)
      // so the gap below the title is the one we compute, not the browser's.
      if (descEl.firstElementChild)
        descEl.firstElementChild.style.marginTop = "0";
      inner.appendChild(descEl);
    }

    let languageSelector = null;
    if (showLanguageSelector) {
      languageSelector = createLanguageSelector({
        rc,
        id: TITLE_PAGE_LANGUAGE_WRAPPER_ID,
        topMobile: TITLE_PAGE_LANGUAGE_TOP_MOBILE,
        zIndex: "1000008",
        onChange: () => {
          refreshLanguageTexts();
          applyDirection();
          layoutBelowTitle();
        },
      });
    }

    // The title wraps to as many lines as it needs, so nothing below it may
    // assume a fixed height. Measure the (fixed-position) title block and push
    // the body column — and, on narrow screens, the language menu, which sits
    // in the same column — below its bottom edge.
    const BLOCK_GAP_PX = smallScreen ? 16 : 24;
    const layoutBelowTitle = () => {
      let contentTop = titleBlock.getBoundingClientRect().bottom + BLOCK_GAP_PX;
      if (languageSelector && smallScreen) {
        languageSelector.wrapper.style.top = `${Math.ceil(contentTop)}px`;
        contentTop =
          languageSelector.wrapper.getBoundingClientRect().bottom +
          BLOCK_GAP_PX;
      }
      inner.style.paddingTop = `${Math.ceil(contentTop)}px`;
    };

    const applyDirection = () => {
      const rtl = isRTLLanguage(getLanguageValue());
      inner.style.direction = rtl ? "rtl" : "ltr";
      inner.style.textAlign = rtl ? "right" : "left";
      // Anchor the inner column to the same edge as the title so the
      if (rtl) {
        inner.style.marginLeft = "auto";
        inner.style.marginRight = edge;
      } else {
        inner.style.marginLeft = edge;
        inner.style.marginRight = "auto";
      }
      welcomeEl.style.direction = rtl ? "rtl" : "ltr";
      welcomeEl.style.textAlign = rtl ? "right" : "left";
      if (descEl) {
        descEl.style.direction = rtl ? "rtl" : "ltr";
        descEl.style.textAlign = rtl ? "right" : "left";
      }
      // Pin the fixed title block to the same corner as the body column.
      if (rtl) {
        titleBlock.style.right = edge;
        titleBlock.style.left = "";
        titleBlock.style.textAlign = "right";
        titleBlock.style.direction = "rtl";
      } else {
        titleBlock.style.left = edge;
        titleBlock.style.right = "";
        titleBlock.style.textAlign = "left";
        titleBlock.style.direction = "ltr";
      }
    };
    applyDirection();

    const refreshLanguageTexts = () => {
      const lang = getLanguageValue();
      welcomeEl.textContent = tryReadPhrase("EE_Welcome", lang);
      welcomeEl.style.display = welcomeEl.textContent ? "" : "none";
      button.innerText = computeProceedLabel();
      syncEarlyExitAdvice(inner, lang);
    };

    container.appendChild(titleBlock);
    if (languageSelector) container.appendChild(languageSelector.wrapper);

    container.appendChild(inner);

    const button = document.createElement("button");
    button.id = TITLE_PAGE_BUTTON_ID;
    button.classList.add("btn", "btn-success");
    button.type = "button";
    button.tabIndex = 0;
    button.innerText = computeProceedLabel();
    button.style.width = "fit-content";
    button.style.padding = "10px";
    button.style.margin = "5rem auto";
    button.style.display = "block";
    button.style.fontWeight = "bold";
    container.appendChild(button);
    document.body.appendChild(container);

    // Re-measure whenever the title's height can change: initial layout, line
    // count changes from a resize or a new language, and late-loading fonts.
    layoutBelowTitle();
    const titleResizeObserver =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => layoutBelowTitle())
        : null;
    if (titleResizeObserver) {
      titleResizeObserver.observe(titleBlock);
      if (languageSelector)
        titleResizeObserver.observe(languageSelector.wrapper);
    }
    window.addEventListener("resize", layoutBelowTitle);
    document.fonts?.ready?.then(layoutBelowTitle).catch(() => {});

    // Tell the simulated participant this is a screen it can advance via
    // its INSTRUCTIONS handler (clicks any visible button[id*="proceed"]).
    // Gated at the call site for zero cost to real participants.
    if (simulateActive) {
      publishPhaseEntered(SIM_PHASE.INSTRUCTIONS);
      publishResponseAffordance({ validCharsTyped: " " });
    }

    button.focus({ preventScroll: true });

    let done = false;
    const cleanupAndResolve = () => {
      if (done) return;
      done = true;
      button.removeEventListener("click", onProceed);
      window.removeEventListener("resize", layoutBelowTitle);
      titleResizeObserver?.disconnect();
      document.body.style.overflow = savedBodyOverflow;
      document.body.style.backgroundColor = savedBodyBg;
      exitPageMode();
      if (container.parentNode) container.parentNode.removeChild(container);
      resolve();
    };

    // Dismiss the title page first, then enter fullscreen in the same user-
    // gesture turn. Enter on the focused button fires a click event, so one
    // listener is enough (a separate keydown handler duplicated Proceed).
    const onProceed = (event) => {
      event.preventDefault();
      if (done) return;
      cleanupAndResolve();
      void requestNativeFullscreen().then((ok) => {
        if (ok) clearFullscreenWasLost();
      });
    };

    button.addEventListener("click", onProceed);
  });
}
