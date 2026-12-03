import { onStudyTermination } from "./interaction/termination";
import { status } from "./status";
import { getGlossary } from "../parameters/glossaryRegistry";
import { isProlificExperiment } from "./externalServices.ts";
import { readi18nPhrases } from "./readPhrases";
import { checkBrowserSoundOutputSelectionSupport } from "./soundOutput.ts";
import { renderMarkdown } from "./markdownInline.js";

import { db } from "./firebase/firebase.js";
import { doc, getDocs, query, where, collection } from "firebase/firestore";
import {
  AllBrands,
  AllModelNames,
  AllModelNumbers,
  addQRSkipButtons,
  fetchAllPhoneModels,
  getAutoCompleteSuggestionElements,
  matchPhoneModelInDatabase,
} from "./compatibilityCheckHelpers";
import { recruitmentServiceData } from "./recruitmentService";
import { measureFontRender, measureHeapAllocation } from "./performanceTests";
import { getWebGLRequirements } from "./webglRequirements";
import { getOptimalSharedFontSize } from "./fontSizeUtils.ts";
import {
  buildKnownFactsList,
  COMPAT_LIST_FONT_SIZE,
  COMPAT_LIST_LINE_HEIGHT,
  detectBrowser,
  fillPhrase,
  getCompatibilityBodyTopOffset,
  getDeviceType,
  getPaperRulerNote,
  getScreenColorPipelineNeeds,
  handleLanguage,
  isLanguageRTL,
  mountCompatibilityChrome,
  neutralizeEnlargedInlineIcons,
  browserListIncludes,
  browserListExcludes,
  setBodyDirForLanguage,
  styleCompatListItemGrid,
  summarizeKnownDeviceFacts,
  tryReadPhrase,
  unmountCompatibilityReportPage,
  willCalibrateDistance,
  willCalibrateScreenSize,
} from "./compatibilityUI";

// Re-exported for back-compat: threshold.js and compatibilityFlow.js have
// historically imported these device-detection primitives from this module.
// They now live in compatibilityUI.js (the shared UI module).
export { detectBrowser, getDeviceType, handleLanguage };

// import { _key_resp_allKeys, _key_resp_event_handlers } from "./global";

function ifTrue(arr) {
  for (let a of arr) if (a) return true;
  return false;
}

var isFodLoaded = false; // Flag to track loading state
if (typeof document !== "undefined")
  document.addEventListener("DOMContentLoaded", function () {
    var script = document.getElementById("51DegreesScript");

    if (script) {
      script.onload = function () {
        console.log("Fod script loaded successfully.");
        isFodLoaded = true;
      };

      script.onerror = function () {
        console.error("Failed to load the fod script.");
        isFodLoaded = false;
      };
    }
  });

let gotLoudspeakerMatchBool = false;

const microphoneInfo = {
  micFullName: "",
  micFullSerialNumber: "",
  micrFullManufacturerName: "",
  phoneSurvey: {},
};

const loudspeakerInfo = {
  modelName: "",
  modelNumber: "",
  detailsFrom51Degrees: {},
  loudspeaker: null,
  Brand: "",
};

export const QRSkipResponse = {
  QRBool: false,
  QRCantBool: false,
  QRPreferNotToBool: false,
  QRNoSmartphoneBool: false,
};

// Shared ending screen. Only explicit compatibility failures use EE_Incompatible.
export const showExperimentEnding = (
  newEnding = true,
  addReturnToProlificButton = false,
  lang = "en",
  { deviceIncompatible = false } = {},
) => {
  let endingText;
  if (newEnding) endingText = document.createElement("div");
  else
    endingText =
      document.getElementById("exp-end-text") || document.createElement("div");

  endingText.innerHTML = renderMarkdown(readi18nPhrases("EE_ThankYou", lang));
  endingText.id = "exp-end-text";
  document.body.appendChild(endingText);
  endingText.style.visibility = "visible";
  endingText.style.lineHeight = "1.5";
  endingText.style.paddingTop = "40vh";

  if (recruitmentServiceData?.incompatibleCode) {
    const returnToProlificButton = document.createElement("button");
    returnToProlificButton.classList.add("form-input-btn");
    returnToProlificButton.innerHTML = renderMarkdown(
      readi18nPhrases(
        deviceIncompatible
          ? "EE_BackToProlificAndReturnStudyButton"
          : "EE_Cancel",
        lang,
      ),
    );
    returnToProlificButton.addEventListener("click", () => {
      window.location.href =
        "https://app.prolific.com/submissions/complete?cc=" +
        recruitmentServiceData?.incompatibleCode;
    });
    endingText.innerHTML = "";

    const p = document.createElement("p");
    if (deviceIncompatible) {
      returnToProlificButton.classList.add("prolific-return-button");
      p.innerHTML = renderMarkdown(readi18nPhrases("EE_Incompatible", lang));
      p.style.maxWidth = "60ch";
      endingText.style.padding = "24px";
      endingText.style.minHeight = "100vh";
      endingText.style.boxSizing = "border-box";
      endingText.style.fontSize = "clamp(18px, 2vw, 24px)";
      endingText.style.textAlign = "center";
      endingText.style.overflowY = "auto";
    } else {
      p.innerText =
        readi18nPhrases("EE_ThankYou", lang) +
        " " +
        readi18nPhrases("EE_NoPhonePleaseCancel", lang);
    }
    p.style.marginBottom = "20px";
    endingText.appendChild(p);
    // The Return-submission ask lives in the EE_Incompatible phrase itself
    // (sheet): it names Prolific's actual controls (Cancel participation /
    // Return and cancel reward). Do not duplicate it in code.
    endingText.appendChild(returnToProlificButton);
    endingText.style.display = "flex";
    endingText.style.flexDirection = "column";
    endingText.style.alignItems = "center";
    endingText.style.paddingTop = "0vh";
    endingText.style.justifyContent = "center";
  }
};

export const getPreferredModelNumberAndName = (
  OEM,
  platformName,
  lang,
  lowercase = false,
) => {
  let preferredModelNumber = "";
  let preferredModelName = "";

  if (OEM === "Samsung") {
    preferredModelNumber = readi18nPhrases(
      lowercase
        ? "RC_modelNumberAndroidSamsungLowercase"
        : "RC_modelNumberAndroidSamsung",
      lang,
    );
    preferredModelName = readi18nPhrases(
      lowercase
        ? "RC_modelNameAndroidSamsungLowercase"
        : "RC_modelNameAndroidSamsung",
      lang,
    );
  } else if (OEM === "Motorola") {
    preferredModelNumber = readi18nPhrases(
      lowercase
        ? "RC_modelNumberAndroidMotorolaLowercase"
        : "RC_modelNumberAndroidMotorola",
      lang,
    );
    preferredModelName = readi18nPhrases(
      lowercase
        ? "RC_modelNameAndroidMotorolaLowercase"
        : "RC_modelNameAndroidMotorola",
      lang,
    );
  } else if (OEM === "Blackberry") {
    preferredModelNumber = readi18nPhrases(
      lowercase
        ? "RC_modelNumberBlackberryLowercase"
        : "RC_modelNumberBlackberry",
      lang,
    );
    preferredModelName = readi18nPhrases(
      lowercase ? "RC_modelName" : "RC_modelName", //temp: replace first back to RC_modelNameBlackberryLowercase later
      lang,
    );
  } else if (OEM === "Google") {
    preferredModelNumber = readi18nPhrases(
      lowercase
        ? "RC_modelNumberAndroidGoogleLowercase"
        : "RC_modelNumberAndroidGoogle",
      lang,
    );
    preferredModelName = readi18nPhrases(
      lowercase
        ? "RC_modelNameAndroidGoogleLowercase"
        : "RC_modelNameAndroidGoogle",
      lang,
    );
  } else if (OEM === "Huawei") {
    preferredModelNumber = readi18nPhrases(
      lowercase
        ? "RC_modelNumberAndroidHuaweiLowercase"
        : "RC_modelNumberAndroidHuawei",
      lang,
    );
    preferredModelName = readi18nPhrases(
      lowercase
        ? "RC_modelNameAndroidHuaweiLowercase"
        : "RC_modelNameAndroidHuawei",
      lang,
    );
  } else if (OEM === "Xiaomi") {
    preferredModelNumber = readi18nPhrases(
      lowercase
        ? "RC_modelNumberAndroidXiaomiLowercase"
        : "RC_modelNumberAndroidXiaomi",
      lang,
    );
    preferredModelName = readi18nPhrases(
      lowercase
        ? "RC_modelNameAndroidXiaomiLowercase"
        : "RC_modelNameAndroidXiaomi",
      lang,
    );
  } else if (OEM === "Apple") {
    if (platformName === "iOS") {
      preferredModelNumber = readi18nPhrases(
        lowercase ? "RC_modelNumberIOsLowercase" : "RC_modelNumberIOs",
        lang,
      );
      preferredModelName = readi18nPhrases(
        lowercase ? "RC_modelNameIOsLowercase" : "RC_modelName",
        lang,
      );
    } else if (platformName === "macOS") {
      preferredModelNumber = readi18nPhrases(
        lowercase ? "RC_modelNumberMacOSLowercase" : "RC_modelNumberMacOS",
        lang,
      );
      preferredModelName = readi18nPhrases(
        lowercase ? "RC_modelNameMacOSLowercase" : "RC_modelName",
        lang,
      );
    } else {
      preferredModelNumber = readi18nPhrases(
        lowercase ? "RC_modelNumberIOsLowercase" : "RC_modelNumberIOs",
        lang,
      );
      preferredModelName = readi18nPhrases(
        lowercase ? "RC_modelNameIOsLowercase" : "RC_modelName",
        lang,
      );
    }
  } else if (platformName === "Android") {
    preferredModelNumber = readi18nPhrases(
      lowercase
        ? "RC_modelNumberAndroidGenericLowercase"
        : "RC_modelNumberAndroid",
      lang,
    );
    preferredModelName = readi18nPhrases(
      lowercase
        ? "RC_modelNameAndroidGenericLowercase"
        : "RC_modelNameAndroidGeneric",
      lang,
    );
  } else if (platformName === "Bada") {
    preferredModelNumber = readi18nPhrases(
      lowercase ? "RC_modelNumberBadaLowercase" : "RC_modelNumberBada",
      lang,
    );
    preferredModelName = readi18nPhrases(
      lowercase ? "RC_modelNameAndroidGenericLowercase" : "RC_modelName",
      lang,
    );
  } else if (platformName === "Firefox") {
    preferredModelNumber = readi18nPhrases(
      lowercase ? "RC_modelNumberFirefoxLowercase" : "RC_modelNumberFirefox",
      lang,
    );
    preferredModelName = readi18nPhrases(
      lowercase ? "RC_modelNameAndroidGenericLowercase" : "RC_modelName",
      lang,
    );
  } else if (platformName === "Linux") {
    preferredModelNumber = readi18nPhrases(
      lowercase ? "RC_modelNumberLinuxLowercase" : "RC_modelNumberLinux",
      lang,
    );
    preferredModelName = readi18nPhrases(
      lowercase ? "RC_modelNameAndroidGenericLowercase" : "RC_modelName",
      lang,
    );
  } else if (platformName === "Maemo") {
    preferredModelNumber = readi18nPhrases(
      lowercase ? "RC_modelNumberMaemoLowercase" : "RC_modelNumberMaemo",
      lang,
    );
    preferredModelName = readi18nPhrases(
      lowercase ? "RC_modelNameAndroidGenericLowercase" : "RC_modelName",
      lang,
    );
  } else if (platformName === "Palm") {
    preferredModelNumber = readi18nPhrases(
      lowercase ? "RC_modelNumberPalmLowercase" : "RC_modelNumberPalm",
      lang,
    );
    preferredModelName = readi18nPhrases(
      lowercase ? "RC_modelNameAndroidGenericLowercase" : "RC_modelName",
      lang,
    );
  } else if (platformName === "WebOS") {
    preferredModelNumber = readi18nPhrases(
      lowercase ? "RC_modelNumberWebOSLowercase" : "RC_modelNumberWebOS",
      lang,
    );
    preferredModelName = readi18nPhrases(
      lowercase ? "RC_modelNameAndroidGenericLowercase" : "RC_modelName",
      lang,
    );
  } else if (platformName === "Windows") {
    preferredModelNumber = readi18nPhrases(
      lowercase ? "RC_modelNumberWindowsLowercase" : "RC_modelNumberWindows",
      lang,
    );
    preferredModelName = readi18nPhrases(
      lowercase ? "RC_modelNameAndroidGenericLowercase" : "RC_modelName",
      lang,
    );
  } else {
    preferredModelNumber = readi18nPhrases(
      lowercase ? "RC_modelNumberAndroidGenericLowercase" : "RC_modelNumber",
      lang,
    );
    preferredModelName = readi18nPhrases(
      lowercase ? "RC_modelNameAndroidGenericLowercase" : "RC_modelName",
      lang,
    );
  }

  return { preferredModelNumber, preferredModelName };
};

export const getInstructionText = (
  thisDevice,
  language,
  isSmartPhone,
  isLoudspeakerCalibration,
  preferredModelNumberText = "model number",
  needPhoneSurvey = false,
  OEM = "",
  needComputerSurveyBool = false,
) => {
  //RC_phoneBrandAndModel
  const needModelNumberPrefix = isSmartPhone
    ? readi18nPhrases("RC_needPhoneModel", language) + "<br><br>"
    : "";
  const userOS = thisDevice.PlatformName;
  var findModelNumber = "";
  if (needComputerSurveyBool) {
    if (OEM === "Apple") {
      findModelNumber = readi18nPhrases("RC_findModelMacOs", language);
    } else if (userOS === "Windows") {
      findModelNumber = readi18nPhrases("RC_findModelWindows", language);
    } else if (userOS === "Linux") {
      findModelNumber = readi18nPhrases("RC_findModelLinux", language);
    } else {
      findModelNumber = readi18nPhrases(
        "RC_findComputerModelGeneric",
        language,
      );
    }
  } else {
    if (OEM === "Samsung") {
      findModelNumber = readi18nPhrases("RC_findModelAndroidSamsung", language);
    } else if (OEM === "Motorola") {
      findModelNumber = readi18nPhrases(
        "RC_findModelAndroidMotorola",
        language,
      );
    } else if (OEM === "Google") {
      findModelNumber = readi18nPhrases("RC_findModelAndroidGoogle", language);
    } else if (OEM === "Huawei") {
      findModelNumber = readi18nPhrases("RC_findModelAndroidHuawei", language);
    } else if (OEM === "Xiaomi") {
      findModelNumber = readi18nPhrases("RC_findModelAndroidXiaomi", language);
    } else if (OEM === "Apple") {
      if (userOS === "iOS") {
        findModelNumber = readi18nPhrases("RC_findModelIOs", language);
      } else if (userOS === "macOS") {
        findModelNumber = readi18nPhrases("RC_findModelMacOs", language);
      } else {
        findModelNumber = readi18nPhrases("RC_findModelIOs", language);
      }
    } else {
      findModelNumber = readi18nPhrases("RC_findModelGeneric", language);
    }
  }

  return `${needModelNumberPrefix}${findModelNumber}`;
};

export const doesMicrophoneExistInFirestore = async (speakerID, OEM) => {
  const collectionRef = collection(db, "Microphones");
  // get the document in the collection with the speakerID, OEM and isDefault = true
  const q = query(
    collectionRef,
    where("ID", "==", speakerID),
    where("lowercaseOEM", "==", OEM),
    where("isDefault", "==", true),
  );
  const querySnapshot = await getDocs(q);
  if (querySnapshot.size > 0) {
    return true;
  }
  return false;
};

const displayBrowserNameInput = async (reader, Language, rc = null) => {
  // Create a container for the browser input elements
  const container = document.createElement("div");
  container.id = "browser-name-input-section";
  container.style.maxWidth = "600px";
  container.style.margin = "20px auto";
  container.style.padding = "0 15px";
  container.style.position = "absolute";
  container.style.top = "5vh";
  container.style.left = "20vw";
  container.style.width = "70vw";
  document.body.appendChild(container);

  // Title
  const title = document.createElement("h2");
  title.textContent = "Browser Identification";
  title.style.marginBottom = "15px";
  // container.appendChild(title);

  // Instructions
  const instructions = document.createElement("p");
  instructions.id = "browserInstructions";
  instructions.innerHTML = renderMarkdown(
    readi18nPhrases("RC_BrowserIdentify", Language),
  );
  instructions.style.marginBottom = "20px";
  instructions.style.lineHeight = "1.5";
  container.appendChild(instructions);

  // Browser detection info
  const browserNameDetectedFromFunction = detectBrowser();
  const browserNameDetectedFromPlatform = rc.browser.value;

  // Device info paragraph
  const browserInfoElem = document.createElement("p");
  browserInfoElem.id = "browserInfo";
  browserInfoElem.innerHTML = renderMarkdown(
    readi18nPhrases("RC_Browser", Language),
  );
  browserInfoElem.style.marginBottom = "15px";
  container.appendChild(browserInfoElem);

  // Input field for browser name
  const browserNameGuess =
    browserNameDetectedFromFunction === "Unknown"
      ? browserNameDetectedFromPlatform
      : browserNameDetectedFromFunction;

  const browserNameInput = document.createElement("input");
  browserNameInput.type = "text";
  browserNameInput.id = "browserNameInput";
  browserNameInput.name = "browserNameInput";

  browserNameInput.placeholder = browserNameGuess;
  browserNameInput.style.display = "block";
  browserNameInput.style.width = "100%";
  browserNameInput.style.padding = "8px";
  browserNameInput.style.marginBottom = "20px";
  browserNameInput.style.border = "1px solid #ccc";
  browserNameInput.style.borderRadius = "4px";
  browserNameInput.style.fontSize = "16px";
  container.appendChild(browserNameInput);

  // Proceed button
  const proceedButton = document.createElement("button");
  proceedButton.innerHTML =
    renderMarkdown(readi18nPhrases("EE_ok", Language)) || "Proceed";
  proceedButton.style.padding = "8px 16px";
  proceedButton.style.backgroundColor = "#4CAF50";
  proceedButton.style.color = "white";
  proceedButton.style.border = "none";
  proceedButton.style.borderRadius = "4px";
  proceedButton.style.fontSize = "16px";
  proceedButton.style.cursor = "pointer";
  proceedButton.classList.add(...["btn", "btn-success"]);
  container.appendChild(proceedButton);

  // Wait for user to submit
  await new Promise((resolve) => {
    proceedButton.addEventListener("click", () => {
      // Update the browser value with user input or keep the guess if empty
      if (browserNameInput.value) {
        if (rc._environmentData && rc._environmentData.length > 0) {
          rc._environmentData[0].value.browser = browserNameInput.value;
        }
      } else {
        if (rc._environmentData && rc._environmentData.length > 0) {
          rc._environmentData[0].value.browser = browserNameGuess;
        }
      }

      // Remove the container
      container.remove();
      resolve();
    });
  });
};

const RECOVERABLE_SCREEN_NEEDS = new Set([
  "_needScreenWidthDeg",
  "_needScreenHeightDeg",
]);

/** Early rejection follows the evaluation's sole recoverability verdict. */
export const shouldRejectEarlyCompatibility = (compMsg) =>
  Boolean(compMsg && !compMsg.proceed && !compMsg.promptRefresh);

export const checkSystemCompatibility = async (
  reader,
  lang,
  rc,
  useEnglishNamesForLanguage = true,
  psychoJS = null,
  MeasureMeters = null,
  needBrowserName = "allowSpoofing",
  headphoneCheckMeetsRequirement = true,
) => {
  // handle language
  handleLanguage(lang, rc, useEnglishNamesForLanguage);

  var Language = rc.language.value;
  var check = false;

  if (needBrowserName === "writeIn" && rc) {
    await displayBrowserNameInput(reader, Language, rc);
  } else if (needBrowserName === "overcomeSpoofing" && rc) {
    const browserName = detectBrowser();

    if (browserName !== "Unknown") {
      if (rc._environmentData && rc._environmentData.length > 0) {
        rc._environmentData[0].value.browser = browserName;
      }
    }
  }

  const requirements = getCompatibilityRequirements(
    reader,
    Language,
    false,
    rc,
  );
  // Publish the base verdict immediately, retaining the previous complete
  // verdict while this synchronous evaluation runs. The complete verdict
  // replaces both below, before any telemetry benchmark can await.
  status.compatibilityUnmetNeeds = [
    ...new Set([
      ...(status.compatibilityUnmetNeeds ?? []),
      ...(requirements.unmetNeeds ?? []),
    ]),
  ];

  // NOTE: `requirements.compatibilityRequirements` (the compact "this study
  // needs ..." statement) and `requirements.describeDevice` (the "your device
  // is ..." sentence) are intentionally NOT shown to the participant here. The
  // participant instead sees the friendly ✓/✗ device-facts checklist rendered
  // by displayCompatibilityMessage (via summarizeKnownDeviceFacts). Those
  // strings are still produced by getCompatibilityRequirements for the Compiler
  // (scientist) page, which renders them in the experiment Description.
  var deviceIsCompatibleBool = requirements.deviceIsCompatibleBool;
  const cameraMsg = requirements.cameraMsg || "";
  // Failed needs of THIS evaluation — seeded from the requirements check and
  // extended below. Never a session history: a re-run (language change,
  // refresh) replaces the verdict, so a resolved need must disappear.
  const unmetNeeds = [...(requirements.unmetNeeds ?? [])];

  // if (MeasureMeters) {
  //   MeasureMeters.needMeasureMeters = reader.read("_needMeasureMeters")[0];
  //   MeasureMeters.canMeasureMeters = reader.read("_canMeasureMeters")[0];
  //   if (MeasureMeters && MeasureMeters.needMeasureMeters > 0) {
  //     await displayNeedMeasureMetersInput(
  //       reader,
  //       rc.language.value,
  //       MeasureMeters,
  //     );
  //     if (MeasureMeters.canMeasureMeters < MeasureMeters.needMeasureMeters) {
  //       deviceIsCompatibleBool = false;
  //       compatibilityRequirements.push(
  //         " " +
  //           readi18nPhrases("EE_minimumMeasureMeters", Language).replace(
  //             "[[N11]]",
  //             MeasureMeters.needMeasureMeters,
  //           ),
  //       );
  //       unmetNeeds.push("_needMeasureMeters");
  //     }
  //   }
  // }
  // const unmetNeeds = requirements.unmetNeeds;

  // add screen size to compatibility test
  // Get screenWidthPx and screenHeightPx of the participant's screen
  const screenWidthPx = window.screen.width;
  const screenHeightPx = window.screen.height;
  // read blocks
  const nBlocks = Math.max(...reader.read("block", "__ALL_BLOCKS__"));

  const disabledBlocks = [];
  const disabledConditions = [];
  for (let i = 1; i <= nBlocks; i++) {
    const conditionEnabled = reader.read("conditionEnabledBool", i);
    const conditionTrials = reader.read("conditionTrials", i);
    const isActive = (j) => conditionEnabled[j] && conditionTrials[j] > 0;
    const blockEnabledBool = conditionEnabled.some((_, j) => isActive(j));
    if (!blockEnabledBool) {
      disabledBlocks.push(i);
    }

    for (let j = 1; j <= conditionEnabled.length; j++) {
      if (!isActive(j - 1)) {
        disabledConditions.push(i + "_" + j);
      }
    }
  }

  const minScreenWidthPx = [];
  const minScreenHeightPx = [];
  for (let i = 1; i <= nBlocks; i++) {
    const conditionEnabled = reader.read("conditionEnabledBool", i);
    const conditionTrials = reader.read("conditionTrials", i);
    const blockEnabledBool = conditionEnabled.some(
      (_, j) => conditionEnabled[j] && conditionTrials[j] > 0,
    );
    if (!blockEnabledBool) {
      continue;
    }
    // compute across all conditions
    const needTargetAsSmallAsDegAll = reader.read("needTargetAsSmallAsDeg", i);
    const minScreenWidthDegAll = reader.read("needScreenWidthDeg", i);
    const minScreenHeightDegAll = reader.read("needScreenHeightDeg", i);

    // remove disabled conditions
    const needTargetAsSmallAsDeg = needTargetAsSmallAsDegAll.filter(
      (item, index) => !disabledConditions.includes(i + "_" + (index + 1)),
    );
    const minScreenWidthDeg = Math.max(
      ...minScreenWidthDegAll.filter(
        (item, index) => !disabledConditions.includes(i + "_" + (index + 1)),
      ),
    );
    const minScreenHeightDeg = Math.max(
      ...minScreenHeightDegAll.filter(
        (item, index) => !disabledConditions.includes(i + "_" + (index + 1)),
      ),
    );

    const nConditions = needTargetAsSmallAsDeg.length;
    //calculate minPxPerDeg for each condition
    const minPxPerDegInCondition = [];
    for (let j = 0; j < nConditions; j++) {
      const targetMinPx =
        reader.read("targetMinPhysicalPx", i + "_" + (j + 1)) /
        window.devicePixelRatio;

      minPxPerDegInCondition.push(targetMinPx / needTargetAsSmallAsDeg[j]);
    }

    const minPxPerDegInBlock = Math.max(...minPxPerDegInCondition);
    const minScreenWidthDegInBlock = minScreenWidthDeg;
    const minScreenHeightDegInBlock = minScreenHeightDeg;

    const tand = (x) => Math.tan((x * Math.PI) / 180);

    minScreenWidthPx.push(
      (minPxPerDegInBlock * tand(minScreenWidthDegInBlock / 2)) / tand(1 / 2),
    );
    minScreenHeightPx.push(
      (minPxPerDegInBlock * tand(minScreenHeightDegInBlock / 2)) / tand(1 / 2),
    );
  }

  const minWidthPx = Math.ceil(Math.max(...minScreenWidthPx));
  const minHeightPx = Math.ceil(Math.max(...minScreenHeightPx));

  // require minimum screen width, or height, or both, and say so
  const screenSizeMsg = [];
  if (minWidthPx > 0 && minHeightPx > 0) {
    // non-zero minimum width and height
    // Internation phrase EE_compatibileScreenSize - replace N11 with minWidthPx and N22 with minHeightPx
    const ssMsg = readi18nPhrases("EE_needScreenSize", Language)
      .replace(/\[\[N11\]\]/g, minWidthPx.toString())
      .replace(/\[\[N22\]\]/g, minHeightPx.toString());
    screenSizeMsg.push(ssMsg + ".");
    const screenSizeCompatible =
      screenWidthPx >= minWidthPx && screenHeightPx >= minHeightPx;

    deviceIsCompatibleBool = deviceIsCompatibleBool && screenSizeCompatible;
    if (screenWidthPx < minWidthPx) {
      unmetNeeds.push("_needScreenWidthDeg");
    }
    if (screenHeightPx < minHeightPx) {
      unmetNeeds.push("_needScreenHeightDeg");
    }
  } else if (minWidthPx > 0) {
    // non-zero minimum width
    // Internation phrase EE_compatibileScreenWidth - replace N11 with minWidthPx
    const ssMsg = readi18nPhrases("EE_needScreenWidth", Language).replace(
      /\[\[N11\]\]/g,
      minWidthPx.toString(),
    );
    screenSizeMsg.push(ssMsg + ".\n\n");

    const screenSizeCompatible = screenWidthPx >= minWidthPx;
    deviceIsCompatibleBool = deviceIsCompatibleBool && screenSizeCompatible;
    if (screenWidthPx < minWidthPx) {
      unmetNeeds.push("_needScreenWidthDeg");
    }
  } else if (minHeightPx > 0) {
    // non-zero minimum height
    // Internation phrase EE_compatibileScreenHeight - replace N11 with minHeightPx
    const ssMsg = readi18nPhrases("EE_needScreenHeight", Language).replace(
      /\[\[N11\]\]/g,
      minHeightPx.toString(),
    );
    screenSizeMsg.push(ssMsg + ".\n\n");
    const screenSizeCompatible = screenHeightPx >= minHeightPx;
    deviceIsCompatibleBool = deviceIsCompatibleBool && screenSizeCompatible;
    if (screenHeightPx < minHeightPx) {
      unmetNeeds.push("_needScreenHeightDeg");
    }
  }

  // Screen color-pipeline needs. _screenColorSpace=display-p3 requires
  // wide-gamut (Display-P3) support — a browser that can tag the canvas
  // display-p3 AND a wide-gamut display. _screenFloat16Bool=TRUE requires
  // the WebGL2 drawingBufferStorage API (Chrome or Edge 122+). The ✓/✗
  // checklist (summarizeKnownDeviceFacts) shows the same verdicts; here we
  // enforce them. English fallbacks pending phrase keys (see
  // notes/hardcoded-english-strings-for-phrases.md in the website repo).
  const screenColorNeeds = getScreenColorPipelineNeeds(reader, rc);
  const screenColorMsg = [];
  if (!screenColorNeeds.wideGamutOk) {
    deviceIsCompatibleBool = false;
    unmetNeeds.push("_screenColorSpace");
    screenColorMsg.push(
      screenColorNeeds.capabilities.displayP3Gamut
        ? tryReadPhrase("EE_needP3Browser", Language)
        : tryReadPhrase("EE_needP3Screen", Language),
    );
  }
  if (!screenColorNeeds.float16Ok) {
    deviceIsCompatibleBool = false;
    unmetNeeds.push("_screenFloat16Bool");
    screenColorMsg.push(tryReadPhrase("EE_needFloat16Browser", Language));
  }

  // WebGL minimums (_needWebGL): inclusive floors for version, textureSize,
  // portSize. Unsupported WebGL is always unmet. The ✓/✗ checklist
  // (summarizeKnownDeviceFacts) shows the same verdict; here we enforce it.
  const webglNeeds = getWebGLRequirements(reader, rc);
  const webglMsg = [];
  if (!webglNeeds.meetsNeed) {
    deviceIsCompatibleBool = false;
    unmetNeeds.push("_needWebGL");
    // Phrase key pending sheet translation; English fallback meanwhile.
    const webglPhrase = tryReadPhrase("EE_needWebGL", Language);
    webglMsg.push(
      webglPhrase
        ? fillPhrase(webglPhrase, {
            N11: webglNeeds.need.version,
            N22: webglNeeds.need.textureSize,
            N33: webglNeeds.need.portSize,
          })
        : `This study needs WebGL ${webglNeeds.need.version} (texture size ${webglNeeds.need.textureSize}, viewport size ${webglNeeds.need.portSize}) graphics support.`,
    );
  }

  // Build the list of extra notes shown BELOW the friendly device-facts
  // checklist on the participant's report page. The compact requirements
  // statement and the "your device is ..." describeDevice sentence are
  // deliberately omitted (the checklist conveys both, more friendly).
  const notes = [];

  // Screen-size requirement (functional: the study may need a bigger screen).
  notes.push(...screenSizeMsg);

  // Screen color-pipeline requirements this device fails to meet.
  notes.push(...screenColorMsg);

  // WebGL requirement this device fails to meet.
  notes.push(...webglMsg);

  // Camera status is NOT repeated here: the ✓/✗ checklist above the notes
  // now has a camera row (with the selected camera's name), and a rejected
  // camera still surfaces through the requirements message (`msg`).

  if (!headphoneCheckMeetsRequirement) {
    deviceIsCompatibleBool = false;
    unmetNeeds.push("_needSoundOutput");
  }

  if (MeasureMeters && MeasureMeters.needMeasureMeters > 0)
    notes.push(
      readi18nPhrases("EE_actualMeasureMeters", Language).replace(
        "[[N11]]",
        MeasureMeters.canMeasureMeters,
      ),
    );

  // The "You'll need a paper / ruler" alert is deliberately NOT repeated
  // here: the participant already saw it in the numbered requirements list
  // on the preview page (compatibilityFlow.js).

  const currentUnmetNeeds = [...new Set(unmetNeeds)];
  // Refresh can help only when every failure is screen geometry. Decide after
  // all checks so a later non-screen failure cannot leave a stale offer.
  const promptRefresh =
    !deviceIsCompatibleBool &&
    currentUnmetNeeds.length > 0 &&
    currentUnmetNeeds.every((need) => RECOVERABLE_SCREEN_NEEDS.has(need));

  //  if the study is compatible except for screen size, prompt to refresh
  if (promptRefresh) {
    notes.push(
      readi18nPhrases("EE_needExceptForScreenResolution", Language)
        .replace(/\[\[N11\]\]/g, screenWidthPx.toString())
        .replace(/\[\[N22\]\]/g, screenHeightPx.toString())
        .replace(/\[\[N33\]\]/g, minWidthPx.toString())
        .replace(/\[\[N44\]\]/g, minHeightPx.toString()),
    );
  }

  status.compatibilityUnmetNeeds = currentUnmetNeeds;
  if (psychoJS && currentUnmetNeeds.length > 0) {
    const unmetNeedsString = currentUnmetNeeds.join(",");
    psychoJS.experiment.addData("unmetNeeds", unmetNeedsString);
    psychoJS.experiment.nextEntry();
  }

  // Everything that determines compatibility above is synchronous once the
  // optional write-in identity has been resolved. Publish the complete verdict
  // and its diagnostic row BEFORE these telemetry-only awaits. A close while a
  // benchmark is pending can therefore preserve every evaluated need, and a
  // re-evaluation never carries resolved needs into that asynchronous window.
  const fontRenderResult = rc?.fontRenderSec ?? (await measureFontRender());
  const heapAllocResult =
    rc?.heap100MBAllocSec ??
    // Allocation failure is missing telemetry, not an incompatible device.
    (await measureHeapAllocation().catch(() => -1));
  if (rc) {
    rc.fontRenderSec = fontRenderResult;
    rc.heap100MBAllocSec = heapAllocResult;
  }

  return {
    notes: notes,
    proceed: deviceIsCompatibleBool,
    promptRefresh: promptRefresh,
    unmetNeeds: currentUnmetNeeds,
  };
};

/**
 * 
 * When _needMeasureMeters>0 the Requirements page will show a box with a number next to the word EE_meters
"meters"
In the number box, show the value of _canMeasureMeters (from experiment spreadsheet) as the default. Display the number with one digit after the decimal, e.g. "1.0". When edited, read the box's edited value back into _canMeasureMeters.

Near the number box, show the explanation:
EE_needMeasureMeters
"This experiment requires a meter stick or metric measuring tape. Type in the maximum length, in meters, that you can measure, e.g. 1 or 2.5."

The participant can pass the Requirements page if the value is greater than or equal to the required value, i.e.
_canMeasureMeters ≥ _needMeasureMeters
Otherwise the participant fails to meet requirements.
 */
export const displayNeedMeasureMetersInput = async (
  reader,
  Language,
  MeasureMeters,
) => {
  const applyInstructionTitleStyle = (titleEl) => {
    titleEl.style.whiteSpace = "pre-line";
    titleEl.style.textAlign = "start";
    titleEl.style.margin = "0 0 3rem 0";
    titleEl.style.padding = "0";
    titleEl.style.minWidth = "360px";
    titleEl.style.fontWeight = "400";
    titleEl.style.fontFamily =
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Open Sans', 'Helvetica Neue', sans-serif";
    if (window.matchMedia("(max-width: 480px)").matches) {
      titleEl.style.fontSize = "1.8rem";
      titleEl.style.lineHeight = "120%";
    } else {
      titleEl.style.fontSize = "2.5rem";
      titleEl.style.lineHeight = "100%";
    }
  };
  const msg = readi18nPhrases("EE_needMeasureMeters", Language);

  // create the input element
  const input = document.createElement("input");
  input.type = "number";
  input.value = MeasureMeters.canMeasureMeters;
  input.id = "canMeasureMeters";
  input.style.width = "50px";
  // input.style.marginLeft = "10px";
  //when input is changed, update the MeasureMeters.canMeasureMeters
  input.addEventListener("input", () => {
    MeasureMeters.canMeasureMeters = input.value;
  });

  // create the label element
  const label = document.createElement("label");
  label.htmlFor = "canMeasureMeters";
  label.innerText = readi18nPhrases("EE_meters", Language);
  label.style.marginLeft = "10px";

  // create the explanation element
  const explanation = document.createElement("p");
  explanation.innerText = msg;
  explanation.style.marginTop = "20px";

  //create a proceed button
  const proceedButton = document.createElement("button");
  proceedButton.innerText = readi18nPhrases("T_proceed", Language);
  proceedButton.style.marginLeft = "0px";
  proceedButton.style.marginTop = "20px";
  proceedButton.classList.add("form-input-btn");
  proceedButton.style.width = "auto";

  // //create title msg
  const titleMsg = document.createElement("h3");
  let T = readi18nPhrases("EE_compatibilityTitle", Language);
  // replace "xxx"  or "XXX" or "Xxx" with "EasyEyes"
  T = T.replace(/\[\[xxx\]\]/g, "EasyEyes");
  T = T.replace(/\[\[XXX\]\]/g, "EasyEyes");
  T = T.replace(/Xxx/g, "EasyEyes");
  titleMsg.innerHTML = renderMarkdown(T);
  applyInstructionTitleStyle(titleMsg);

  // titleMsg.id = "compatibility-title";
  const titleContainer = document.createElement("div");
  const compatibilityTitleDirection = readi18nPhrases(
    "EE_LanguageDirection",
    Language,
  );
  titleContainer.style.textAlign =
    compatibilityTitleDirection.toLowerCase() === "rtl" ? "right" : "left";
  titleContainer.style.marginBottom = "8px";
  titleContainer.appendChild(titleMsg);

  // append the elements to the document
  const container = document.createElement("div");
  container.style.zIndex = "999999";
  container.style.position = "absolute";
  container.style.top = "5vh";
  container.style.left = "20vw";
  container.style.width = "70vw";
  container.style.backgroundColor = "#eee";
  container.appendChild(titleContainer);
  container.appendChild(explanation);

  const inputContainer = document.createElement("div");
  inputContainer.style.display = "flex";
  inputContainer.style.alignItems = "baseline";
  inputContainer.appendChild(input);
  inputContainer.appendChild(label);
  container.appendChild(inputContainer);
  container.appendChild(proceedButton);
  document.body.appendChild(container);

  await new Promise((resolve) => {
    proceedButton.addEventListener("click", () => {
      container.remove();
      resolve();
    });
  });
};

// `detectBrowser` and `getDeviceType` now live in compatibilityUI.js and are
// imported (and re-exported) at the top of this file.

export const getCompatibilityRequirements = (
  reader = null,
  Language,
  isForScientistPage,
  rc = null,
  parsed,
) => {
  //  If isForScientistPage is true, then the returned data will include deviceIsCompatibleBool.
  //  If isForScientistPage is false, then the returned data will not include deviceIsCompatibleBool - only the compatibility requirements as an array of strings (used in scientist page) - no rc is needed in this case.

  //values from the experiment table
  var compatibleBrowser,
    compatibleBrowserVersionMinimum,
    compatibleDevice,
    compatibleOS,
    compatibleProcessorCoresMinimum,
    needMemoryGB,
    needMeasureMeters,
    screenColorSpace,
    screenFloat16Bool;

  // const unmetNeeds = [];

  const deviceInfo = {};
  // if isForScientistPage is false, then we don't need to get the device info
  if (!isForScientistPage) {
    deviceInfo["deviceBrowser"] = rc.browser.value;
    deviceInfo["deviceBrowserVersion"] = rc.browserVersion.value;
    deviceInfo["deviceType"] = getDeviceType();
    deviceInfo["deviceSysFamily"] = rc.systemFamily.value;
    deviceInfo["hardwareConcurrency"] = rc.concurrency.value;
    deviceInfo["computeRandomMHz"] = rc.computeRandomMHz
      ? rc.computeRandomMHz.value
      : 0;

    compatibleBrowser = reader.read("_needBrowser")[0].split(",");
    compatibleBrowserVersionMinimum = reader.read(
      "_needBrowserVersionMinimum",
    )[0];
    compatibleDevice = reader.read("_needDeviceType")[0].split(",");
    compatibleOS = reader.read("_needOperatingSystem")[0].split(",");
    compatibleProcessorCoresMinimum = reader.read(
      "_needProcessorCoresMinimum",
    )[0];
    // the above lists might have spaces in the beginning or end of the string, so we need to remove them
    compatibleBrowser = compatibleBrowser.map((item) => item.trim());
    compatibleDevice = compatibleDevice.map((item) => item.trim());
    compatibleOS = compatibleOS.map((item) => item.trim());
  } else {
    // default values
    // will be ignored in the return value
    deviceInfo["deviceBrowser"] = "";
    deviceInfo["deviceBrowserVersion"] = "";
    deviceInfo["deviceType"] = "";
    deviceInfo["deviceSysFamily"] = "";
    deviceInfo["hardwareConcurrency"] = 0;
    deviceInfo["computeRandomMHz"] = 0;

    const compatibilityInfo = parsed;
    compatibleBrowser = compatibilityInfo.compatibleBrowser;
    compatibleBrowserVersionMinimum =
      compatibilityInfo.compatibleBrowserVersionMinimum;
    compatibleDevice = compatibilityInfo.compatibleDevice;
    compatibleOS = compatibilityInfo.compatibleOS;
    compatibleProcessorCoresMinimum =
      compatibilityInfo.compatibleProcessorCoresMinimum;
    needMemoryGB = compatibilityInfo.needMemoryGB;
    // Absent in CompatibilityRequirements.txt files saved before these
    // parameters existed; treated as the defaults (srgb / FALSE) below.
    screenColorSpace = compatibilityInfo.screenColorSpace;
    screenFloat16Bool = compatibilityInfo.screenFloat16Bool;
  }

  // some adjustments to the device info
  if (deviceInfo["hardwareConcurrency"] <= 0)
    deviceInfo["hardwareConcurrency"] = Math.round(
      2 * deviceInfo["computeRandomMHz"],
    );

  deviceInfo["deviceBrowserVersion"] =
    deviceInfo["deviceBrowserVersion"]?.split(".");
  if (deviceInfo["deviceBrowserVersion"]?.length >= 2)
    deviceInfo["deviceBrowserVersion"] = Number(
      deviceInfo["deviceBrowserVersion"][0] +
        "." +
        Math.round(deviceInfo["deviceBrowserVersion"][1] * 10) / 10,
    );
  else
    deviceInfo["deviceBrowserVersion"] = Number(
      deviceInfo["deviceBrowserVersion"][0],
    );

  if (deviceInfo["deviceSysFamily"] == "Mac")
    deviceInfo["deviceSysFamily"] = "macOS";

  var deviceIsCompatibleBool = true;
  var msg = [];
  var check = false;
  // This invocation's failed needs — returned to the caller (checkSystemCompatibility
  // seeds its own list from here); no shared state between evaluations.
  const unmetNeeds = [];
  // compatibilityType ----> all, not, or a browser name
  const browserCompatibilityType = compatibleBrowser[0].trim().slice(0, 3);
  const OSCompatibilityType = compatibleOS[0].trim().slice(0, 3);
  // COMPUTE deviceIsCompatibleBool and compatibilityRequirements
  switch (browserCompatibilityType) {
    case "all": // ignore browser
      switch (OSCompatibilityType) {
        case "all": //ignore OSes
          msg.push(readi18nPhrases("EE_needDeviceCores", Language));
          break;
        case "not": // report incompatible OSes
          check = compatibleOS.includes("not" + deviceInfo["deviceSysFamily"]);
          deviceIsCompatibleBool = deviceIsCompatibleBool && !check;
          if (check) {
            unmetNeeds.push("_needOperatingSystem");
          }
          msg.push(readi18nPhrases("EE_needNotOSDeviceCores", Language));
          break;
        default: // report compatible OSes
          check = compatibleOS.includes(deviceInfo["deviceSysFamily"]);
          deviceIsCompatibleBool = deviceIsCompatibleBool && check;
          if (!check) {
            unmetNeeds.push("_needOperatingSystem");
          }
          msg.push(readi18nPhrases("EE_needOSDeviceCores", Language));
          break;
      }
      break;
    case "not": //report incompatible browsers, ignore browser version
      check = browserListExcludes(
        compatibleBrowser,
        deviceInfo["deviceBrowser"],
      );
      deviceIsCompatibleBool = deviceIsCompatibleBool && !check;
      if (check) {
        unmetNeeds.push("_needBrowser");
      }
      switch (OSCompatibilityType) {
        case "all": //ignore OSes
          msg.push(readi18nPhrases("EE_needNotBrowserDeviceCores", Language));
          break;
        case "not": //report incompatible OSes
          check = compatibleOS.includes("not" + deviceInfo["deviceSysFamily"]);
          deviceIsCompatibleBool = deviceIsCompatibleBool && !check;
          if (check) {
            unmetNeeds.push("_needOperatingSystem");
          }
          msg.push(
            readi18nPhrases("EE_needNotBrowserNotOSDeviceCores", Language),
          );
          break;
        default: //report compatible OSes
          check = compatibleOS.includes(deviceInfo["deviceSysFamily"]);
          deviceIsCompatibleBool = deviceIsCompatibleBool && check;
          if (!check) {
            unmetNeeds.push("_needOperatingSystem");
          }
          msg.push(readi18nPhrases("EE_needNotBrowserOSDeviceCores", Language));
          break;
      }
      break;
    default: // report compatible browsers
      check = browserListIncludes(
        compatibleBrowser,
        deviceInfo["deviceBrowser"],
      );
      deviceIsCompatibleBool = deviceIsCompatibleBool && check;
      if (!check) {
        unmetNeeds.push("_needBrowser");
      }
      switch (OSCompatibilityType) {
        case "all":
          if (compatibleBrowserVersionMinimum > 0) {
            //report browser version
            check =
              deviceInfo["deviceBrowserVersion"] >=
              compatibleBrowserVersionMinimum;
            deviceIsCompatibleBool = deviceIsCompatibleBool && check;
            if (!check) {
              unmetNeeds.push("_needBrowserVersionMinimum");
            }
            msg.push(
              readi18nPhrases("EE_needBrowserVersionDeviceCores", Language),
            );
          } //ignore browser version
          else msg.push(readi18nPhrases("EE_needBrowserDeviceCores", Language));
          break;
        case "not": //report incompatible OSes
          check = compatibleOS.includes("not" + deviceInfo["deviceSysFamily"]);
          deviceIsCompatibleBool = deviceIsCompatibleBool && !check;
          if (check) {
            unmetNeeds.push("_needOperatingSystem");
          }
          if (compatibleBrowserVersionMinimum > 0) {
            //report browser version
            check =
              deviceInfo["deviceBrowserVersion"] >=
              compatibleBrowserVersionMinimum;
            deviceIsCompatibleBool = deviceIsCompatibleBool && check;
            if (!check) {
              unmetNeeds.push("_needBrowserVersionMinimum");
            }
            msg.push(
              readi18nPhrases("EE_needBrowserNotOSDeviceCores", Language),
            );
          } //ignore browser version
          else
            msg.push(
              readi18nPhrases("EE_needBrowserNotOSDeviceCores", Language),
            );
          break;
        default: //report compatible browsers
          check = compatibleOS.includes(deviceInfo["deviceSysFamily"]);
          deviceIsCompatibleBool = deviceIsCompatibleBool && check;
          if (!check) {
            unmetNeeds.push("_needOperatingSystem");
          }
          if (compatibleBrowserVersionMinimum > 0) {
            //report browser version
            check =
              deviceInfo["deviceBrowserVersion"] >=
              compatibleBrowserVersionMinimum;
            deviceIsCompatibleBool = deviceIsCompatibleBool && check;
            if (!check) {
              unmetNeeds.push("_needBrowserVersionMinimum");
            }
            msg.push(
              readi18nPhrases("EE_needBrowserVersionOSDeviceCores", Language),
            );
          } //ignore browser version
          else
            msg.push(readi18nPhrases("EE_needBrowserOSDeviceCores", Language));
          break;
      }
      break;
  }

  check = compatibleDevice.includes(deviceInfo["deviceType"]);
  deviceIsCompatibleBool = deviceIsCompatibleBool && check;
  if (!check) {
    unmetNeeds.push("_needDeviceType");
  }

  check = deviceInfo["hardwareConcurrency"] >= compatibleProcessorCoresMinimum;
  deviceIsCompatibleBool = deviceIsCompatibleBool && check;
  if (!check) {
    unmetNeeds.push("_needProcessorCoresMinimum");
  }

  // Sound-output device selection, if demanded anywhere (any block's
  // needSoundOutput or block 0's _needSoundOutput): the browser must offer
  // enumerateDevices + setSinkId (e.g. Firefox lacks setSinkId → reject,
  // RC_BrowserLacksSoundSupport). The Requirements checklist shows the
  // reason as a ✗ row (summarizeKnownDeviceFacts in compatibilityUI.js).
  if (reader) {
    check = checkBrowserSoundOutputSelectionSupport(reader);
    deviceIsCompatibleBool = deviceIsCompatibleBool && check;
    if (!check) {
      unmetNeeds.push("_needSoundOutputSelectability");
    }
  }

  let describeMemory = "";
  let hasEnoughMemoryPhrase = "";
  if (!isForScientistPage) {
    const needMemoryGB = reader.read("_needMemoryGB")[0];
    msg.push(
      readi18nPhrases("EE_needMemory", Language)
        .replace("[[N11]]", needMemoryGB)
        .replace("[[N22]]", (Number(needMemoryGB) / 2).toFixed(0)),
    );

    const deviceMemoryGB = navigator.deviceMemory;
    if (deviceMemoryGB !== undefined) {
      check = deviceMemoryGB >= needMemoryGB;
      deviceIsCompatibleBool = deviceIsCompatibleBool && check;
      if (!check) {
        unmetNeeds.push("_needMemoryGB");
        describeMemory =
          " " +
          readi18nPhrases("EE_needMemoryNotEnough", Language)
            .replace("[[N11]]", needMemoryGB)
            .replace("[[N22]]", deviceMemoryGB);
      } else if (Number(needMemoryGB) > 0) {
        hasEnoughMemoryPhrase =
          " " +
          readi18nPhrases("EE_hasEnoughMemory", Language).replace(
            "[[N11]]",
            needMemoryGB,
          );
      }
    } else if (rc.systemFamily.value === "Windows") {
      //if OS is Windows, reject, else accept
      deviceIsCompatibleBool = false;
      unmetNeeds.push("_needMemoryGB");
      describeMemory =
        " " + readi18nPhrases("EE_needBrowserSupportOfMemoryAPI", Language);
    }
  }

  // Camera incorporation check for distance calibration.
  // When calibrateDistanceBool is TRUE in any condition, a camera is required.
  // _calibrateDistanceAllowExternalCameraBool controls whether an external
  // camera is acceptable. cameraIncorporation is set by Remote Calibrator's
  // Choose Camera page (values: "built-in", "external", "unknown").
  // The Choose Camera / Choose Screen / Camera Resolution pages now run BEFORE
  // the Device Compatibility page, so rc already holds the chosen camera data
  // by the time this code runs.

  let cameraMsg = "";
  let cameraOk = true;
  if (!isForScientistPage && reader) {
    const calibrateDistValues = reader.read(
      "calibrateDistanceBool",
      "__ALL_BLOCKS__",
    );
    const anyCalibrateDist = ifTrue(calibrateDistValues);
    if (anyCalibrateDist) {
      const allowExternalCamera =
        reader.read("_calibrateDistanceAllowExternalCameraBool")[0] !== false;

      let cameraIncorporation = null;
      let cameraName = "";
      if (rc) {
        const cameraRecord =
          (rc.cameraData && rc.cameraData.length
            ? rc.cameraData[rc.cameraData.length - 1]
            : null) || rc.camera;
        if (cameraRecord && cameraRecord.value) {
          cameraIncorporation = cameraRecord.value.cameraIncorporation;
          cameraName = cameraRecord.value.selectedCameraName || "";
        }
      }

      if (cameraIncorporation) {
        switch (cameraIncorporation) {
          case "built-in":
            cameraOk = true;
            cameraMsg = readi18nPhrases("RC_cameraIsBuiltIn", Language);
            break;
          case "external":
            cameraOk = allowExternalCamera;
            cameraMsg = cameraOk
              ? readi18nPhrases("RC_cameraIsExternalAccepted", Language)
              : readi18nPhrases("RC_cameraIsExternalRejected", Language);
            break;
          case "unknown":
            cameraOk = true;
            cameraMsg = readi18nPhrases(
              "RC_cameraIncorporationUnknown",
              Language,
            );
            break;
        }
        cameraMsg = cameraMsg.replace("[[CCC]]", cameraName);

        if (!cameraOk) {
          deviceIsCompatibleBool = false;
          unmetNeeds.push("_calibrateDistanceAllowExternalCameraBool");
          msg.push(cameraMsg);
        }
      }
    }
  }

  // Do substitutions to plug in the requirements.
  // BBB = allowed browser(s), separated by "or"
  // N11 = minimum version
  // OOO = allowed operating system(s), , separated by "or"
  // DDD = allowed deviceType(s) , separated by "or"s
  // N22 = minimum number of cpu cores
  // N33 = minimum memory in GB
  // Each allowed field can hold one, e.g. "Chrome", or several possibilities, e.g. "Chrome or Firefox".
  // Source code for StringOfItems and StringOfNotItems below.
  const isNotValues = (ss) =>
    ss.includes("not") ||
    (Array.isArray(ss) && ss.every((s) => s.includes && s.includes("not")));
  msg.forEach((item, idx, arr) => {
    // BROWSER
    if (isNotValues(compatibleBrowser)) {
      // Incompatible with items connected by AND.
      arr[idx] = arr[idx].replace(
        /\[\[BBB\]\]/g,
        StringOfNotItems(compatibleBrowser),
      );
    } else {
      //Compatible with items connected by OR.
      arr[idx] = arr[idx].replace(
        /\[\[BBB\]\]/g,
        StringOfItems(compatibleBrowser, Language),
      );
    }
    // OS
    if (isNotValues(compatibleOS)) {
      arr[idx] = arr[idx].replace(
        /\[\[OOO\]\]/g,
        StringOfNotItems(compatibleOS),
      );
    } else {
      arr[idx] = arr[idx].replace(
        /\[\[OOO\]\]/g,
        StringOfItems(compatibleOS, Language),
      );
    }
    arr[idx] = arr[idx].replace(
      /\[\[DDD\]\]/g,
      StringOfItems(compatibleDevice, Language),
    );
    arr[idx] = arr[idx].replace(
      /\[\[N11\]\]/g,
      compatibleBrowserVersionMinimum.toString(),
    );
    arr[idx] = arr[idx].replace(
      /\[\[N22\]\]/g,
      compatibleProcessorCoresMinimum.toString(),
    );
    arr[idx] = arr[idx].replace(
      /\[\[N33\]\]/g,
      needMemoryGB ? needMemoryGB.toString() : "8",
    );
  });

  // Add memory requirement to the message for scientist page if needed
  if (isForScientistPage && needMemoryGB && Number(needMemoryGB) > 0) {
    msg.forEach((item, idx, arr) => {
      // Modify the message to include memory requirement
      if (arr[idx].includes("CPU cores")) {
        arr[idx] = arr[idx].replace(
          /(\d+) CPU cores/g,
          `$1 CPU cores and at least ${needMemoryGB} GB memory`,
        );
      }
    });
  }

  // Declare the screen color-pipeline requirements in the scientist-page
  // statement, so that copying it into _online2Description announces every
  // Device Compatibility check to participants in advance (Prolific requires
  // this). The Device Compatibility page enforces both on the participant's
  // device (see checkSystemCompatibility). English pending phrase keys (see
  // notes/hardcoded-english-strings-for-phrases.md in the website repo).
  if (isForScientistPage && msg.length > 0) {
    if (
      String(screenColorSpace ?? "")
        .trim()
        .toLowerCase() === "display-p3"
    )
      msg[0] += " It also needs a wide-gamut (Display-P3) display.";
    if (
      String(screenFloat16Bool ?? "")
        .trim()
        .toUpperCase() === "TRUE"
    )
      msg[0] +=
        " It also needs Chrome or Edge, version 122 or later, for high-precision (float16) color.";
  }

  // if (isForScientistPage) {
  //   // remove the phrase "As stated in its description, t" and make the t Uppercase
  //   msg[0] = msg[0].replace(/As stated in its description, t/g, "T");
  // }

  //Create describeDevice, a sentence describing the participant's device.
  let describeDevice = readi18nPhrases("EE_describeDevice", Language);
  // Do substitutions to describe the actual device.
  // BBB = browser
  // N11 = version
  // OOO = operating system
  // DDD = deviceType
  // N22 = number of cpu cores
  describeDevice = describeDevice.replace(
    /\[\[BBB\]\]/g,
    deviceInfo["deviceBrowser"],
  );
  describeDevice = describeDevice.replace(
    /\[\[N11\]\]/g,
    deviceInfo["deviceBrowserVersion"].toString(),
  );
  describeDevice = describeDevice.replace(
    /\[\[OOO\]\]/g,
    deviceInfo["deviceSysFamily"],
  );
  describeDevice = describeDevice.replace(
    /\[\[DDD\]\]/g,
    deviceInfo["deviceType"],
  );
  describeDevice = describeDevice.replace(
    /\[\[N22\]\]/g,
    deviceInfo["hardwareConcurrency"] > 0
      ? deviceInfo["hardwareConcurrency"]
      : Math.round(2 * deviceInfo["computeRandomMHz"]),
  );
  describeDevice = describeDevice.replace(/Mac/g, "macOS");
  describeDevice = describeDevice.replace(/OS X/g, "macOS");
  describeDevice = describeDevice.replace(/Microsoft Edge/g, "Edge");
  if (hasEnoughMemoryPhrase) {
    const lastChar = describeDevice.slice(-1);
    describeDevice =
      describeDevice.slice(0, -1) + hasEnoughMemoryPhrase + lastChar;
  }
  return {
    deviceIsCompatibleBool: !isForScientistPage
      ? deviceIsCompatibleBool
      : undefined,
    compatibilityRequirements: msg,
    describeDevice: describeDevice,
    describeMemory: describeMemory,
    cameraMsg: cameraMsg,
    unmetNeeds: unmetNeeds,
  };
};

const StringOfNotItems = (items) => {
  // Listing items that we are incompatible with, they are joined by AND.
  var notItemString;
  switch (items.length) {
    case 0:
      notItemString = "";
    case 1:
      notItemString = items[0].trim().slice(3); //First item. Strip the leading 'not'.
    default:
      notItemString = items[0].trim().slice(3);
      for (var i = 1; i < items.length; i++) {
        notItemString += " and " + items[i].trim().slice(3); //i-th item. Strip leading 'not'.
      }
  }
  return notItemString;
};

const StringOfItems = (items, Language) => {
  //Listing items that we are compatible with, they are joined by OR.
  var itemString;
  const Or = readi18nPhrases("EE_or", Language);
  const space =
    readi18nPhrases("EE_LanguageUsesSpacesBool", Language) === "TRUE"
      ? " "
      : "";
  switch (items.length) {
    case 0:
      itemString = "";
    case 1:
      itemString = items[0].trim();
    default:
      itemString = items[0].trim();
      for (var i = 1; i < items.length; i++) {
        itemString += Or + space + items[i].trim();
      }
  }
  return itemString;
};

let disposeCompatibilityReport = null;

/** Standalone needs row for the no-smartphone exit — writes its own need
 * directly (this exit does not flow through the final report's evaluation).
 * Joined from an array like every other needs write: needs are data, not
 * termination labels, so no bare need literal goes into addData. */
const needsUnmetRowForNoSmartphone = (psychoJS) => {
  if (!psychoJS) return;
  psychoJS.experiment.addData(
    "unmetNeeds",
    ["_needSmartphoneSurveyBool"].join(","),
  );
  psychoJS.experiment.nextEntry();
};

export const displayCompatibilityMessage = async (
  msg,
  reader,
  rc,
  promptRefresh,
  proceedBool,
  compatibilityCheckPeer,
  needAnySmartphone,
  needCalibratedSmartphoneMicrophone,
  needComputerSurveyBool,
  needCalibratedSound,
  psychoJS,
  quitPsychoJS,
  keypad,
  KeypadHandler, // creates an error if imported from the top
  _key_resp_event_handlers,
  _key_resp_allKeys,
  ConnectionManager,
  ConnectionManagerDisplay,
  getConnectionManagerDisplay,
  handleLanguageChangeForConnectionManagerDisplay,
  keypadRequiredInExperiment,
  // Optional: when the participant ran a headphone check before this page,
  // `getHeadphoneCheckSummary(lang)` returns a freshly-translated summary
  // string (with leading "\n\n") to fold back into the compatibility
  // message after the language changes or the refresh button is pressed.
  // `headphoneCheckMeetsRequirement` lets us keep proceedBool=false on
  // refresh / language change when the headphone check failed even if the
  // rest of the system is otherwise compatible.
  getHeadphoneCheckSummary = null,
  headphoneCheckMeetsRequirement = true,
  // The evaluation's failed needs (from checkSystemCompatibility). The
  // OK/Proceed result carries the LATEST list — recompute (language change /
  // refresh) replaces it — so the incompatible exit terminates on the
  // current verdict, never on session history.
  unmetNeeds = [],
) => {
  const applyInstructionTitleStyle = (titleEl) => {
    titleEl.style.whiteSpace = "pre-line";
    titleEl.style.textAlign = "start";
    titleEl.style.margin = "0 0 3rem 0";
    titleEl.style.padding = "0";
    titleEl.style.minWidth = "360px";
    titleEl.style.fontWeight = "400";
    titleEl.style.fontFamily =
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Open Sans', 'Helvetica Neue', sans-serif";
    if (window.matchMedia("(max-width: 480px)").matches) {
      titleEl.style.fontSize = "1.8rem";
      titleEl.style.lineHeight = "120%";
    } else {
      titleEl.style.fontSize = "2.5rem";
      titleEl.style.lineHeight = "100%";
    }
  };
  // The report can still be mounted after Proceed, until the caller hides it.
  // Keep teardown registered for that whole lifetime, not just the button wait.
  disposeCompatibilityReport?.();
  let complete;
  let reject;
  const pending = new Promise((resolve, rejectPromise) => {
    complete = resolve;
    reject = rejectPromise;
  });
  let disposed = false;
  let settled = false;
  let completedNormally = false;
  let currentUnmetNeeds = unmetNeeds;
  let chrome = null;
  let messageWrapper = null;
  let removeHandler = () => {};
  let unregister = () => {};
  const previousOverflowX = document.body.style.overflowX;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    unregister();
    removeHandler();
    messageWrapper?.remove();
    const root = document.getElementById("root");
    const currentRootDisplay = root?.style.display;
    chrome?.unmount();
    // Proceed has already handed visibility back to the caller. Do not
    // overwrite that newer state with the pre-report (usually hidden) root.
    if (completedNormally && root) root.style.display = currentRootDisplay;
    document.body.style.overflowX = previousOverflowX;
    if (disposeCompatibilityReport === dispose)
      disposeCompatibilityReport = null;
    if (!settled) {
      settled = true;
      complete({
        proceedButtonClicked: false,
        proceedBool: false,
        mic: {},
        loudspeaker: {},
        gotLoudspeakerMatchBool: false,
        terminationLabel: "",
        unmetNeeds: currentUnmetNeeds,
      });
    }
  };
  const resolve = (result) => {
    if (disposed || settled) return;
    settled = true;
    completedNormally = true;
    removeHandler();
    complete({
      terminationLabel: "",
      unmetNeeds: currentUnmetNeeds,
      ...result,
    });
  };
  disposeCompatibilityReport = dispose;
  unregister = onStudyTermination(dispose);
  const render = async () => {
    const needPhoneSurvey = reader.read("_needSmartphoneSurveyBool")[0];
    document.body.style.overflowX = "hidden";
    if (needComputerSurveyBool) {
      const thisDevice = await identifyDevice();
      if (disposed) return;
      psychoJS.experiment.addData(
        "ComputerInfoFrom51Degrees",
        JSON.stringify(thisDevice),
      );
      psychoJS.experiment.nextEntry();
    }
    const languageDirection = readi18nPhrases(
      "EE_LanguageDirection",
      rc.language.value,
    );

    // The H1 step title, e.g. "Device compatibility (2 of 2)". The eyebrow is
    // omitted (showEyebrow=false) because this phrase already names the
    // section, matching the compatibility preview page ("1 of 2").
    const stepTitleFor = (lang) =>
      readi18nPhrases("EE_compatibilityTitle2of2", lang)
        .replace(/\[\[xxx\]\]/g, "EasyEyes")
        .replace(/\[\[XXX\]\]/g, "EasyEyes")
        .replace(/Xxx/g, "EasyEyes");

    // ----- Shared page chrome (fixed title + mirrored language menu) -----
    // Identical to the compatibility preview page (compatibilityFlow.js) so
    // the two pages feel like one section. Owns the gray background, the
    // top shield and #root hiding.
    chrome = mountCompatibilityChrome({
      paramReader: reader,
      rc,
      showEyebrow: false,
      stepTitle: stepTitleFor(rc.language.value),
      onLanguageChange: async (newLang) => {
        if (disposed) return;
        chrome.setStepTitle(stepTitleFor(newLang));
        await recompute();
        retranslateAuxiliaryText(newLang);
      },
    });

    // Back-compat handles for the QR / phone-survey helpers, which expect a
    // `titleContainer`, `languageWrapper` and `elem` they can hide / remove.
    const titleContainer = chrome.titleEl;
    const languageWrapper = chrome.languageWrapper;

    //message wrapper
    messageWrapper = document.createElement("div");
    messageWrapper.id = "msg-container";
    messageWrapper.style.display = "flex";
    messageWrapper.style.flexDirection = "column";
    messageWrapper.style.position = "absolute";
    // Sync with the chrome's shield + language-menu stacking (matches the
    // compatibility preview page's body offset).
    messageWrapper.style.top = getCompatibilityBodyTopOffset();
    messageWrapper.style.right = "20vw";
    messageWrapper.style.left = "20vw";
    messageWrapper.style.minWidth = "60vw";
    messageWrapper.style.zIndex = "10001";
    messageWrapper.style.backgroundColor = "#eee";
    messageWrapper.style.lineHeight = "1.5";

    // The "elem" container holds the verdict headline + the friendly ✓/✗
    // device-facts checklist + any extra notes. It keeps the id
    // "compatibility-message" so the QR / phone-survey flows can hide /
    // remove / restore it as a single unit.
    const elem = document.createElement("div");
    elem.id = "compatibility-message";

    const verdict = document.createElement("h2");
    verdict.id = "compatibility-verdict";
    verdict.style.margin = "0 0 0.75rem 0";
    verdict.style.fontSize = "1.5rem";
    verdict.style.fontWeight = "500";
    verdict.style.lineHeight = "1.4";

    const knownList = document.createElement("ul");
    knownList.id = "compatibility-known-list";
    knownList.style.listStyle = "none";
    knownList.style.padding = "0";
    knownList.style.margin = "0 0 1.5rem 0";
    // List typography shared with the preview page (see compatibilityUI).
    knownList.style.fontSize = COMPAT_LIST_FONT_SIZE;
    knownList.style.lineHeight = COMPAT_LIST_LINE_HEIGHT;

    const notesContainer = document.createElement("div");
    notesContainer.id = "compatibility-notes";
    notesContainer.style.whiteSpace = "pre-line";

    elem.appendChild(verdict);
    elem.appendChild(knownList);
    elem.appendChild(notesContainer);
    messageWrapper.appendChild(elem);

    // `currentNotes` (formerly the joined `msg`) is the list of extra note
    // strings shown below the checklist (screen-size requirement, paper/ruler,
    // headphone summary, refresh prompt, ...). Replaced wholesale on refresh /
    // language change by `recompute()`.
    let currentNotes = Array.isArray(msg) ? msg.slice() : [];

    const renderBody = (lang) => {
      if (disposed) return;
      const rtl = isLanguageRTL(lang);
      elem.style.direction = rtl ? "rtl" : "ltr";
      elem.style.textAlign = rtl ? "right" : "left";

      verdict.innerHTML = renderMarkdown(
        readi18nPhrases(
          proceedBool ? "EE_compatible" : "EE_incompatible",
          lang,
        ),
      );

      const facts = summarizeKnownDeviceFacts(reader, rc);
      knownList.innerHTML = buildKnownFactsList(facts, lang).innerHTML;

      // Checklist rows confirming the requirements from the preview page's
      // numbered list (camera, credit card, paper), using the same phrases,
      // in the same order.
      const appendCheckRow = (ok, html) => {
        const li = document.createElement("li");
        styleCompatListItemGrid(li);
        const mark = document.createElement("span");
        mark.textContent = ok ? "✓" : "✗";
        mark.style.fontWeight = "bold";
        mark.style.color = ok ? "#1a7f37" : "#b42318";
        mark.style.textAlign = "start";
        const content = document.createElement("span");
        content.innerHTML = html;
        neutralizeEnlargedInlineIcons(content);
        li.appendChild(mark);
        li.appendChild(content);
        knownList.appendChild(li);
      };

      if (willCalibrateDistance(reader)) {
        // Same camera record that checkSystemCompatibility's gate reads.
        const cameraRecord =
          (rc.cameraData && rc.cameraData.length
            ? rc.cameraData[rc.cameraData.length - 1]
            : null) || rc.camera;
        const cameraIncorporation =
          cameraRecord?.value?.cameraIncorporation || null;
        const cameraName = cameraRecord?.value?.selectedCameraName || "";
        const allowExternalCamera =
          reader.read("_calibrateDistanceAllowExternalCameraBool")[0] !== false;
        const cameraOk =
          cameraIncorporation !== "external" || allowExternalCamera;
        const cameraLabel = renderMarkdown(
          tryReadPhrase("EE_compatibilityTestChooseCamera", lang) ||
            "Built-in camera (to track viewing distance)",
        );
        appendCheckRow(
          cameraOk,
          cameraName ? `${cameraLabel}: "${cameraName}"` : cameraLabel,
        );
      }

      if (willCalibrateScreenSize(reader)) {
        appendCheckRow(
          true,
          renderMarkdown(
            tryReadPhrase("EE_compatibilityNeedCreditCard", lang) ||
              "Credit card (to measure screen size)",
          ),
        );
      }

      const paperNote = getPaperRulerNote(reader, lang);
      if (paperNote) appendCheckRow(true, renderMarkdown(paperNote));

      if (typeof getHeadphoneCheckSummary === "function") {
        const rawSummary = getHeadphoneCheckSummary(lang);
        if (rawSummary && rawSummary.trim()) {
          const summaryText = rawSummary
            .replace(/^[\s\u2705\u274C\u2714\u2716\u2713\u2717\uFE0F]+/u, "")
            .trim();
          const li = document.createElement("li");
          styleCompatListItemGrid(li);
          const mark = document.createElement("span");
          mark.textContent = headphoneCheckMeetsRequirement ? "✓" : "✗";
          mark.style.fontWeight = "bold";
          mark.style.color = headphoneCheckMeetsRequirement
            ? "#1a7f37"
            : "#b42318";
          mark.style.textAlign = "start";
          const textSpan = document.createElement("span");
          textSpan.textContent = summaryText;
          li.appendChild(mark);
          li.appendChild(textSpan);
          knownList.appendChild(li);
        }
      }

      let notesHTML = "";
      currentNotes.forEach((item) => {
        if (!item) return;
        notesHTML += item + " ";
      });
      notesHTML = notesHTML.replace(
        /(Study URL:\s*https?:\/\/[^\s]+?)\/(\s|$)/,
        "$1$2",
      );
      notesContainer.innerHTML = renderMarkdown(notesHTML);
      neutralizeEnlargedInlineIcons(notesContainer);
    };

    // Recompute compatibility (after a language change or refresh) and
    // re-render the body. The English-name handoff mirrors what the refresh
    // button historically did so handleLanguage() inside
    // checkSystemCompatibility resolves the (already-applied) language.
    const recompute = async () => {
      const englishName = readi18nPhrases(
        "EE_LanguageEnglishName",
        rc.language.value,
      );
      const newMsg = await checkSystemCompatibility(
        reader,
        englishName,
        rc,
        true,
        null,
        null,
        "allowSpoofing",
        headphoneCheckMeetsRequirement,
      );
      if (disposed) return;
      proceedBool = newMsg.proceed;
      currentNotes = newMsg.notes;
      currentUnmetNeeds = newMsg.unmetNeeds ?? [];
      renderBody(rc.language.value);
      const proceedButton = document.getElementById("procced-btn");
      if (proceedButton) {
        proceedButton.innerHTML = proceedBool
          ? readi18nPhrases("T_proceed", rc.language.value)
          : readi18nPhrases("T_ok", rc.language.value);
      }
    };

    // Re-translate the auxiliary elements that live outside `elem` (Prolific
    // footnote, QR / keypad / connection-manager) after a language change.
    const retranslateAuxiliaryText = (lang) => {
      if (disposed) return;
      const rtl =
        readi18nPhrases("EE_LanguageDirection", lang).toLowerCase() === "rtl";

      const prolificRuleElem = document.getElementById("prolific-rule");
      if (prolificRuleElem)
        prolificRuleElem.innerHTML = renderMarkdown(
          readi18nPhrases("EE_ProlificCompatibilityRule", lang),
        );
      const prolificPolicyEl = document.getElementById("prolific-policy");
      if (prolificPolicyEl) {
        prolificPolicyEl.style.textAlign = rtl ? "right" : "left";
        prolificPolicyEl.style.direction = rtl ? "rtl" : "ltr";
        // The fixed footnote's horizontal inset tracks the page title.
        if (rtl) {
          prolificPolicyEl.style.right = "3rem";
          prolificPolicyEl.style.left = "";
        } else {
          prolificPolicyEl.style.left = "3rem";
          prolificPolicyEl.style.right = "";
        }
      }

      const qrManagerContainer = document.getElementById(
        "connection-manager-qr-container",
      );
      if (qrManagerContainer) {
        const connectionManagerExplanation = document.getElementById(
          "connection-manager-explanation",
        );
        const textColumn = document.getElementById("textColumn");
        if (rtl) {
          qrManagerContainer.style.flexDirection = "row-reverse";
          if (textColumn) textColumn.style.textAlign = "right";
          if (connectionManagerExplanation) {
            connectionManagerExplanation.style.direction = "rtl";
            connectionManagerExplanation.style.textAlign = "right";
          }
        } else {
          qrManagerContainer.style.flexDirection = "row";
          if (textColumn) textColumn.style.textAlign = "left";
          if (connectionManagerExplanation) {
            connectionManagerExplanation.style.direction = "ltr";
            connectionManagerExplanation.style.textAlign = "left";
          }
        }
        handleLanguageChangeForConnectionManagerDisplay();
      }

      const keypadTitle = document.getElementById("virtual-keypad-title");
      if (keypadTitle && keypadTitle.childNodes[0]) {
        keypadTitle.childNodes[0].textContent = readi18nPhrases(
          "T_keypadScanQRCode",
          lang,
        );
        keypadTitle.style.textAlign = rtl ? "right" : "left";
        keypadTitle.style.direction = rtl ? "rtl" : "ltr";
      }

      if (needPhoneSurvey || compatibilityCheckPeer) {
        const qrCodeExplanation = document.getElementById(
          "compatibility-qr-explanation",
        );
        if (qrCodeExplanation)
          qrCodeExplanation.innerHTML = renderMarkdown(
            getMessageForQR(
              needAnySmartphone,
              needCalibratedSmartphoneMicrophone,
              needPhoneSurvey,
              lang,
            ),
          );
        const cantReadButton = document.getElementById("cantReadButton");
        if (cantReadButton)
          cantReadButton.textContent = readi18nPhrases(
            "RC_cantConnectPhone_Button",
            lang,
          );
        const preferNotToReadButton = document.getElementById(
          "preferNotToReadButton",
        );
        if (preferNotToReadButton)
          preferNotToReadButton.textContent = readi18nPhrases(
            "RC_preferNotToConnectPhone_Button",
            lang,
          );
        const noSmartphoneButton =
          document.getElementById("noSmartphoneButton");
        if (noSmartphoneButton)
          noSmartphoneButton.textContent = readi18nPhrases(
            "RC_noSmartphone_Button",
            lang,
          );
        requestAnimationFrame(() => {
          const buttons = [
            cantReadButton,
            preferNotToReadButton,
            noSmartphoneButton,
          ].filter((b) => b && b.parentNode);
          getOptimalSharedFontSize(buttons);
        });
      }
    };

    renderBody(rc.language.value);

    // create refresh button to recalculate compatibility
    if (promptRefresh) {
      const refreshButton = document.createElement("button");
      refreshButton.classList.add("form-input-btn");
      refreshButton.style.width = "fit-content";
      refreshButton.style.marginTop = "10px";
      refreshButton.style.marginLeft = "0";
      refreshButton.id = "refresh-btn";
      refreshButton.innerHTML = renderMarkdown(
        readi18nPhrases("EE_refresh", rc.language.value),
      );
      refreshButton.addEventListener("click", async () => {
        await recompute();
      });
      messageWrapper.appendChild(refreshButton);
    }

    // remove any lingering loading screen
    const loadingContainers = document.querySelectorAll(".loading-container");
    if (loadingContainers.length) {
      loadingContainers.forEach((el) => el.remove());
    }
    document.body.prepend(messageWrapper);
    if (proceedBool && keypadRequiredInExperiment(reader)) {
      const keypadTitle = document.createElement("div");
      keypadTitle.id = "virtual-keypad-title";
      keypadTitle.style.marginTop = "5px";
      keypadTitle.innerHTML = renderMarkdown(
        readi18nPhrases("T_keypadScanQRCode", rc.language.value),
      );
      if (languageDirection.toLowerCase() === "rtl") {
        keypadTitle.style.textAlign = "right";
        keypadTitle.style.direction = "rtl";
      } else {
        keypadTitle.style.textAlign = "left";
        keypadTitle.style.direction = "ltr";
      }
      // keypadTitle.style.display = "none";
      messageWrapper.appendChild(keypadTitle);
      // keypad.handler = new KeypadHandler(reader);
      // await keypad.handler.resolveWhenConnected();
      await getConnectionManagerDisplay(true);
      if (disposed) return;
      const {
        qrContainer,
        cantReadButton,
        preferNotToReadButton,
        noSmartphoneButton,
        explanation,
      } = ConnectionManagerDisplay;
      const qrManagerContainer = document.getElementById(
        "connection-manager-qr-container",
      );
      if (qrManagerContainer) {
        // For RTL, set flexDirection to row-reverse.
        const connectionManagerExplanation = document.getElementById(
          "connection-manager-explanation",
        );
        if (languageDirection.toLowerCase() === "rtl") {
          qrManagerContainer.style.flexDirection = "row-reverse";
          // Also, set the text column's alignment to right.
          const textColumn = document.getElementById("textColumn");
          if (textColumn) {
            textColumn.style.textAlign = "right";
          }
          if (connectionManagerExplanation) {
            connectionManagerExplanation.style.direction = "rtl";
            connectionManagerExplanation.style.textAlign = "right";
          }
        } else {
          qrManagerContainer.style.flexDirection = "row"; // Default for LTR
          const textColumn = document.getElementById("textColumn");
          if (textColumn) {
            textColumn.style.textAlign = "left";
          }
          if (connectionManagerExplanation) {
            connectionManagerExplanation.style.direction = "ltr";
            connectionManagerExplanation.style.textAlign = "left";
          }
        }
      }
      messageWrapper.appendChild(qrContainer);

      // Apply uniform font size to Connection Manager QR skip buttons after they enter the DOM
      requestAnimationFrame(() => {
        const cmButtons = [
          cantReadButton,
          preferNotToReadButton,
          noSmartphoneButton,
        ].filter((b) => b && b.clientWidth > 0);
        getOptimalSharedFontSize(cmButtons);
      });

      // Same fixed bottom-corner placement as the main prolific-policy
      // footnote (3rem insets, 57ch line cap).
      let prolificPlolicy = document.createElement("div");
      prolificPlolicy.id = "prolific-policy-qr";
      prolificPlolicy.style.fontSize = "0.9rem";
      prolificPlolicy.style.position = "fixed";
      prolificPlolicy.style.bottom = "3rem";
      prolificPlolicy.style.maxWidth = "57ch";
      prolificPlolicy.style.zIndex = "10001";
      if (languageDirection.toLowerCase() == "ltr") {
        prolificPlolicy.style.textAlign = "left";
        prolificPlolicy.style.direction = "ltr";
        prolificPlolicy.style.left = "3rem";
      } else {
        prolificPlolicy.style.textAlign = "right";
        prolificPlolicy.style.direction = "rtl";
        prolificPlolicy.style.right = "3rem";
      }

      let prolificRule = document.createElement("p");
      prolificRule.id = "prolific-rule-qr";
      prolificRule.innerHTML = renderMarkdown(
        readi18nPhrases("EE_ProlificCompatibilityRule", rc.language.value),
      );
      prolificRule.style.marginBottom = "2px";
      prolificPlolicy.appendChild(prolificRule);

      const prolificPolicyUrl = document.createElement("p");
      prolificPolicyUrl.innerHTML =
        "https://researcher-help.prolific.com/en/article/4ae222";
      prolificPolicyUrl.style.pointerEvents = "none";
      prolificPolicyUrl.style.marginBottom = "0";
      prolificPlolicy.append(prolificPolicyUrl);

      messageWrapper.appendChild(prolificPlolicy);

      await ConnectionManager.waitForPeerConnection();
      if (disposed) return;
      await ConnectionManager.resolveWhenHandshakeReceived();
      if (disposed) return;
      qrContainer.remove();
      prolificPlolicy.remove();
    }
    if (compatibilityCheckPeer && proceedBool) {
      if (needPhoneSurvey) await fetchAllPhoneModels();
      const compatiblityCheckQR = await compatibilityCheckPeer.getQRCodeElem();
      if (disposed) return;
      const qrlink = await compatibilityCheckPeer.getQRLink();
      if (disposed) return;
      // add id to the QR code
      compatiblityCheckQR.id = "compatibility-qr";
      compatiblityCheckQR.style.maxHeight = "150px";
      compatiblityCheckQR.style.maxWidth = "150px";
      compatiblityCheckQR.style.alignSelf = "left";
      compatiblityCheckQR.style.padding = "0px";
      // move QR code 15px to the left from its current position
      compatiblityCheckQR.style.marginLeft = "-13px";
      const compatibilityCheckQRExplanation = document.createElement("p");
      // add id to the QR code explanation
      compatibilityCheckQRExplanation.id = "compatibility-qr-explanation";
      compatibilityCheckQRExplanation.style.marginBottom = "0px";
      compatibilityCheckQRExplanation.style.marginTop = "10px";
      let messageForQr = getMessageForQR(
        needAnySmartphone,
        needCalibratedSmartphoneMicrophone,
        needPhoneSurvey,
        rc.language.value,
      );
      compatibilityCheckQRExplanation.innerHTML = renderMarkdown(messageForQr);

      const displayUpdate = document.createElement("p");
      displayUpdate.style.display = "none";
      messageWrapper.appendChild(displayUpdate);
      messageWrapper.append(compatibilityCheckQRExplanation);
      const {
        qrContainer,
        cantReadButton,
        preferNotToReadButton,
        noSmartphoneButton,
        explanation,
      } = addQRSkipButtons(
        rc.language.value,
        compatiblityCheckQR,
        qrlink,
        needPhoneSurvey,
      );
      messageWrapper.append(
        // needPhoneSurvey ? qrContainer : compatiblityCheckQR,
        qrContainer,
      );
      cantReadButton.addEventListener("click", async () => {
        await handleCantReadQR(
          QRSkipResponse,
          messageWrapper,
          rc,
          psychoJS,
          needPhoneSurvey,
          compatiblityCheckQR,
          compatibilityCheckQRExplanation,
          languageWrapper,
          titleContainer,
          elem,
          needCalibratedSound,
          numberOfTries,
          qrContainer,
          displayUpdate,
          needComputerSurveyBool,
          "✖Cannot",
          false,
          resolve,
          needCalibratedSmartphoneMicrophone,
          cantReadButton,
          noSmartphoneButton,
          explanation,
        );
      });
      preferNotToReadButton.addEventListener("click", async () => {
        QRSkipResponse.QRPreferNotToBool = true;
        psychoJS.experiment.addData("QRConnect", "✖PreferNot");
        psychoJS.experiment.nextEntry();
        const proceed = await isSmartphoneInDatabase(
          "",
          messageWrapper,
          rc.language.value,
          displayUpdate,
          {},
          needPhoneSurvey,
          compatiblityCheckQR,
          compatibilityCheckQRExplanation,
          languageWrapper,
          titleContainer,
          elem,
          needCalibratedSound,
          numberOfTries,
          {},
          qrContainer,
        );
        if (proceed) {
          if (needPhoneSurvey) {
            if (needComputerSurveyBool) {
              await getLoudspeakerDeviceDetailsFromUser(
                messageWrapper,
                rc.language.value,
              );
            }
            resolve({
              proceedButtonClicked: true,
              proceedBool: true,
              mic: microphoneInfo,
              loudspeaker: loudspeakerInfo,
              gotLoudspeakerMatchBool: false,
            });
          }
        }
      });
      noSmartphoneButton.addEventListener("click", async () => {
        QRSkipResponse.QRNoSmartphoneBool = true;
        psychoJS.experiment.addData("QRConnect", "✖NoPhone");
        if (needPhoneSurvey) {
          needsUnmetRowForNoSmartphone(psychoJS);
        }
        quitPsychoJS(
          "",
          false,
          reader,
          !isProlificExperiment(),
          false,
          "noSmartphone",
        );
        showExperimentEnding(true, isProlificExperiment(), rc.language.value);
      });
      let numberOfTries = 0;

      try {
        while (true) {
          console.log("waiting for compatibilityCheckPeer");
          const result = await compatibilityCheckPeer.getResults();
          if (disposed) return;
          compatibilityCheckPeer.onPeerClose();
          if (result) {
            console.log("result", result);
            QRSkipResponse.QRBool = true;
            psychoJS.experiment.addData("QRConnect", "✔");
            psychoJS.experiment.nextEntry();
            numberOfTries++;
            const tryComputerButton = document.getElementById(
              "try-computer-button",
            );
            const p = document.getElementById("loudspeaker-instead");
            if (tryComputerButton) {
              tryComputerButton.style.display = "none";
            }
            if (p) {
              p.style.display = "none";
            }
            const deviceDetails = result.deviceDetails;
            const OEM = deviceDetails.OEM;
            const screenSizes = result.screenSizes;
            displayUpdate.innerText = "";
            const proceed = await isSmartphoneInDatabase(
              OEM,
              messageWrapper,
              rc.language.value,
              displayUpdate,
              deviceDetails,
              needPhoneSurvey,
              compatiblityCheckQR,
              compatibilityCheckQRExplanation,
              languageWrapper,
              titleContainer,
              elem,
              needCalibratedSound,
              numberOfTries,
              screenSizes,
              qrContainer,
              needCalibratedSmartphoneMicrophone,
              cantReadButton,
              noSmartphoneButton,
              explanation,
            );
            if (proceed) {
              if (needPhoneSurvey) {
                if (needComputerSurveyBool) {
                  await getLoudspeakerDeviceDetailsFromUser(
                    messageWrapper,
                    rc.language.value,
                  );
                }
                resolve({
                  proceedButtonClicked: true,
                  proceedBool: true,
                  mic: microphoneInfo,
                  loudspeaker: loudspeakerInfo,
                  gotLoudspeakerMatchBool: false,
                });
              }
              break;
            } else {
              // if needCalibratedSound includes "loudspeaker"
              // add a button to try the computer microphone
              if (
                needCalibratedSound.includes("loudspeaker") &&
                !needPhoneSurvey
              ) {
                if (numberOfTries === 1) {
                  const p = document.createElement("p");
                  p.innerText = readi18nPhrases(
                    "RC_loudspeakerInstead",
                    rc.language.value,
                  );
                  p.id = "loudspeaker-instead";
                  messageWrapper.appendChild(p);
                  const tryComputerButton = document.createElement("button");
                  tryComputerButton.classList.add(...["btn", "btn-success"]);
                  tryComputerButton.innerText = readi18nPhrases(
                    "RC_tryComputer",
                    rc.language.value,
                  );
                  tryComputerButton.id = "try-computer-button";
                  // tryComputerButton.style.marginTop = "10px";
                  tryComputerButton.style.width = "fit-content";
                  tryComputerButton.addEventListener("click", async () => {
                    compatiblityCheckQR.style.display = "none";
                    compatibilityCheckQRExplanation.style.display = "none";
                    const text = document.getElementById("loudspeaker-instead");
                    text.style.display = "none";
                    displayUpdate.style.display = "none";
                    tryComputerButton.style.display = "none";
                    const loudspeaker =
                      await getLoudspeakerDeviceDetailsFromUser(
                        messageWrapper,
                        rc.language.value,
                        false,
                      );
                    if (loudspeaker) {
                      loudspeakerInfo.loudspeaker = loudspeaker;
                      await new Promise((resolve) => {
                        const proceed = document.createElement("button");
                        proceed.classList.add(...["btn", "btn-success"]);
                        proceed.style.width = "fit-content";
                        proceed.innerText = readi18nPhrases(
                          "T_proceed",
                          rc.language.value,
                        );
                        proceed.addEventListener("click", () => {
                          resolve();
                        });
                        const message = document.createElement("p");
                        message.innerText = readi18nPhrases(
                          "RC_loudspeakerIsInCalibrationLibrary",
                          rc.language.value,
                        )
                          .replace(
                            /\[\[XXX\]\]/g,
                            loudspeaker.fullLoudspeakerModelName,
                          )
                          .replace(
                            /\[\[xxx\]\]/g,
                            loudspeaker.fullLoudspeakerModelName,
                          );
                        message.style.marginTop = "10px";

                        messageWrapper.appendChild(message);
                        messageWrapper.appendChild(proceed);
                      });
                      resolve({
                        proceedButtonClicked: true,
                        proceedBool: true,
                        mic: microphoneInfo,
                        loudspeaker: loudspeakerInfo,
                        gotLoudspeakerMatchBool: true,
                      });
                    }
                  });
                  messageWrapper.appendChild(tryComputerButton);
                } else if (numberOfTries > 1) {
                  const tryComputerButton = document.getElementById(
                    "try-computer-button",
                  );
                  const p = document.getElementById("loudspeaker-instead");
                  if (tryComputerButton) {
                    tryComputerButton.style.display = "";
                  }
                  if (p) {
                    p.style.display = "";
                  }
                }
              }
            }
          }
        }
        // remove the QR code and explanation
        compatiblityCheckQR.remove();
        compatibilityCheckQRExplanation.remove();
        displayUpdate.remove();
      } catch (e) {
        console.log("error", e);
      }
    } else if (proceedBool) {
      if (needComputerSurveyBool) {
        if (languageWrapper) {
          languageWrapper.remove();
        }
        titleContainer.remove();
        elem.remove();
        await getLoudspeakerDeviceDetailsFromUser(
          messageWrapper,
          rc.language.value,
        );
        resolve({
          proceedButtonClicked: true,
          proceedBool: true,
          mic: microphoneInfo,
          loudspeaker: loudspeakerInfo,
          gotLoudspeakerMatchBool: false,
        });
      }
    }

    if (disposed) return;
    //create proceed button
    const buttonWrapper = document.createElement("div");
    const proceedButton = document.createElement("button");
    const isSoundCalibration =
      ifTrue(
        reader.read(
          getGlossary()._calibrateSound1000HzBool.name,
          "__ALL_BLOCKS__",
        ),
      ) ||
      ifTrue(
        reader.read(
          getGlossary()._calibrateSoundAllHzBool.name,
          "__ALL_BLOCKS__",
        ),
      );
    if (isSoundCalibration) {
      buttonWrapper.style.textAlign = "left";
      proceedButton.classList.add(...["btn", "btn-success"]);
    } else {
      buttonWrapper.style.textAlign = "center";
      proceedButton.classList.add(...["btn", "btn-success"]);
    }
    proceedButton.style.width = "fit-content";
    proceedButton.style.margin = "5rem 0";
    proceedButton.id = "procced-btn";
    proceedButton.style.padding = "10px";
    proceedButton.style.fontWeight = "bold";
    proceedButton.innerHTML = proceedBool
      ? readi18nPhrases("T_proceed", rc.language.value)
      : readi18nPhrases("T_ok", rc.language.value);
    proceedButton.addEventListener("click", () => {
      if (disposed || settled) return;
      document.getElementById("root").style.display = "";
      resolve({
        proceedButtonClicked: true,
        proceedBool: proceedBool,
        mic: microphoneInfo,
        loudspeaker: loudspeakerInfo,
        gotLoudspeakerMatchBool: false,
      });
    });
    // Create a new element for the prolific rule, placed just below the title

    // Pinned to the bottom of the viewport like the preview page's footnote:
    // shares the page title's 3rem inset from the screen edge (same margin
    // horizontally and vertically), 57ch line cap so it wraps narrow.
    let prolificPlolicy = document.createElement("div");
    prolificPlolicy.id = "prolific-policy";
    prolificPlolicy.style.fontSize = "0.9rem";
    prolificPlolicy.style.position = "fixed";
    prolificPlolicy.style.bottom = "3rem";
    prolificPlolicy.style.maxWidth = "57ch";
    prolificPlolicy.style.zIndex = "10001";
    if (languageDirection.toLowerCase() == "ltr") {
      prolificPlolicy.style.textAlign = "left";
      prolificPlolicy.style.direction = "ltr";
      prolificPlolicy.style.left = "3rem";
    } else {
      prolificPlolicy.style.textAlign = "right";
      prolificPlolicy.style.direction = "rtl";
      prolificPlolicy.style.right = "3rem";
    }

    let prolificRule = document.createElement("p");
    prolificRule.id = "prolific-rule";
    prolificRule.innerHTML = renderMarkdown(
      readi18nPhrases("EE_ProlificCompatibilityRule", rc.language.value),
    );
    prolificRule.style.marginBottom = "2px";
    prolificPlolicy.appendChild(prolificRule);

    const prolificPolicyUrl = document.createElement("p");
    prolificPolicyUrl.innerHTML =
      "https://researcher-help.prolific.com/en/article/4ae222";
    prolificPolicyUrl.style.pointerEvents = "none";
    // No trailing margin so the block ends exactly 3rem above the screen edge.
    prolificPolicyUrl.style.marginBottom = "0";
    prolificPlolicy.append(prolificPolicyUrl);

    buttonWrapper.appendChild(proceedButton);
    buttonWrapper.appendChild(prolificPlolicy);
    messageWrapper.appendChild(buttonWrapper);

    // Function to add event handlers
    const onVariableChange_key_resp_allKeys = (callback) => {
      _key_resp_event_handlers.current.push(callback);
      // Return a function to remove the specific handler
      return () => {
        _key_resp_event_handlers.current =
          _key_resp_event_handlers.current.filter(
            (handler) => handler !== callback,
          );
      };
    };

    // Function to clear all event handlers
    const clearAllHandlers_key_resp_allKeys = () => {
      _key_resp_event_handlers.current = [];
    };

    removeHandler = onVariableChange_key_resp_allKeys((newValue) => {
      if (_key_resp_allKeys.current.map((r) => r.name).includes("return")) {
        const proceedButton = document.getElementById("procced-btn");
        if (proceedButton) {
          removeHandler();
          clearAllHandlers_key_resp_allKeys();
          proceedButton.click();
        }
      }
    });
  };
  void render().catch((error) => {
    if (disposed) return;
    settled = true;
    dispose();
    reject(error);
  });
  return pending;
};

if (typeof document !== "undefined") {
  document.addEventListener("keydown", function (event) {
    if (event.key === "Enter") {
      const proceedButton = document.getElementById("procced-btn");
      if (proceedButton) {
        proceedButton.click();
      }
    }
  });
}

export const handleCantReadQR = async (
  QRSkipResponse,
  messageWrapper,
  rc,
  psychoJS,
  needPhoneSurvey,
  compatiblityCheckQR,
  compatibilityCheckQRExplanation,
  languageWrapper,
  titleContainer,
  elem,
  needCalibratedSound,
  numberOfTries,
  qrContainer,
  displayUpdate,
  needComputerSurveyBool,
  QRConnectMessage,
  onError = false,
  resolve,
  needCalibratedSmartphoneMicrophone,
  cantReadButton = null,
  noSmartphoneButton = null,
  explanation = null,
) => {
  QRSkipResponse.QRCantBool = true;
  psychoJS.experiment.addData("QRConnect", QRConnectMessage);
  psychoJS.experiment.nextEntry();
  const proceed = await isSmartphoneInDatabase(
    "",
    messageWrapper,
    rc.language.value,
    displayUpdate,
    {},
    needPhoneSurvey,
    compatiblityCheckQR,
    compatibilityCheckQRExplanation,
    languageWrapper,
    titleContainer,
    elem,
    needCalibratedSound,
    numberOfTries,
    {},
    qrContainer,
    needCalibratedSmartphoneMicrophone,
    cantReadButton,
    noSmartphoneButton,
    explanation,
  );
  if (proceed) {
    if (needPhoneSurvey) {
      if (needComputerSurveyBool) {
        await getLoudspeakerDeviceDetailsFromUser(
          messageWrapper,
          rc.language.value,
        );
      }
      if (onError) {
        return {
          proceedButtonClicked: true,
          proceedBool: true,
          mic: microphoneInfo,
          loudspeaker: loudspeakerInfo,
          gotLoudspeakerMatchBool: false,
        };
      } else {
        resolve({
          proceedButtonClicked: true,
          proceedBool: true,
          mic: microphoneInfo,
          loudspeaker: loudspeakerInfo,
          gotLoudspeakerMatchBool: false,
        });
      }
    } else {
      resolve({
        proceedButtonClicked: true,
        proceedBool: true,
        mic: microphoneInfo,
        loudspeaker: loudspeakerInfo,
        gotLoudspeakerMatchBool: false,
      });
    }
  }
};

export const handleCantReadQROnError = async (
  rc,
  psychoJS,
  needPhoneSurvey,
  needCalibratedSound,
  needComputerSurveyBool,
  resolve = ({}) => {},
) => {
  await fetchAllPhoneModels();
  const messageWrapper = document.getElementById("msg-container");
  const displayUpdate = document.createElement("p");
  displayUpdate.style.display = "none";
  messageWrapper.appendChild(displayUpdate);
  const titleContainer = document.getElementById("compatibility-chrome-title");
  const languageWrapper = document.getElementById(
    "compatibility-chrome-language-wrapper",
  );
  const elem = document.getElementById("compatibility-message");
  return await handleCantReadQR(
    QRSkipResponse,
    messageWrapper,
    rc,
    psychoJS,
    needPhoneSurvey,
    null,
    null,
    languageWrapper,
    titleContainer,
    elem,
    needCalibratedSound,
    0,
    null,
    displayUpdate,
    needComputerSurveyBool,
    "✖Cannot-Error_In_Peer_Connection",
    true,
    resolve,
  );
};

export const getMessageForQR = (
  needAnySmartphone,
  needCalibratedSmartphoneMicrophone,
  needPhoneSurvey,
  language,
) => {
  let messageForQr = "";
  if (needAnySmartphone && needCalibratedSmartphoneMicrophone) {
    messageForQr = readi18nPhrases("RC_inDescription", language) + " ";
    needPhoneSurvey
      ? (messageForQr += readi18nPhrases("RC_needPhoneSurvey", language))
      : (messageForQr += readi18nPhrases(
          "RC_needPhoneMicrophoneAndKeypad",
          language,
        ));
    messageForQr += " " + readi18nPhrases("RC_needsPointCameraAtQR", language);
  } else if (needCalibratedSmartphoneMicrophone) {
    messageForQr = readi18nPhrases("RC_inDescription", language) + " ";
    needPhoneSurvey
      ? (messageForQr +=
          readi18nPhrases("RC_needPhoneSurvey", language) +
          "<br>" +
          `<p style="margin-top:10px; margin-bottom:10px">${readi18nPhrases(
            "RC_UseQRCodeToParticipate",
            language,
          )}</p>`)
      : (messageForQr +=
          readi18nPhrases("RC_needPhoneMicrophone", language) +
          " " +
          readi18nPhrases("RC_lookForMicrophoneProfile", language));
  } else if (needAnySmartphone) {
    messageForQr = readi18nPhrases("RC_inDescription", language) + " ";
    needPhoneSurvey
      ? (messageForQr += readi18nPhrases("RC_needPhoneSurvey", language))
      : (messageForQr += readi18nPhrases("RC_needPhoneKeypad", language));
    messageForQr += " " + readi18nPhrases("RC_needsPointCameraAtQR", language);
  }
  return messageForQr;
};
const checkModelNumberandNameForIOS = (
  modelNumber,
  modelName,
  platformName,
) => {
  // check if the model number has 5 characters
  //  check if first character of model number is the letter "A"
  // check if the last 4 characters of the model number are numbers
  if (platformName !== "iOS") {
    return true;
  }
  const modelNumberLength = modelNumber.length;
  if (modelNumberLength !== 5) {
    return false;
  }
  if (modelNumber[0] !== "A") {
    return false;
  }
  const lastFourCharacters = modelNumber.slice(1);
  const lastFourCharactersAreNumbers = /^\d+$/.test(lastFourCharacters);
  if (!lastFourCharactersAreNumbers) {
    return false;
  }

  // check if the model name starts with "iPhone"

  const modelNameLength = modelName.length;
  if (modelNameLength < 6) {
    return false;
  }
  if (modelName.slice(0, 6) !== "iPhone") {
    return false;
  }
  return true;
};

const isSmartphoneInDatabase = async (
  OEM,
  messageWrapper,
  lang,
  displayUpdate,
  deviceDetails,
  needPhoneSurvey = false,
  qrCodeDisplay = null,
  qrCodeExplanation = null,
  languageWrapper = null,
  titleContainer = null,
  elem = null,
  needCalibratedSound = [],
  numberOfTries = 0,
  screenSizes = { width: 0, height: 0 },
  qrContainer = null,
  needCalibratedSmartphoneMicrophone = false,
  cantReadButton = null,
  noSmartphoneButton = null,
  explanation = null,
) => {
  // ask for the model number and name of the device
  // create input box for model number and name
  // hide  the QR code and explanation
  const img = document.createElement("img");
  if (needPhoneSurvey) {
    if (qrCodeDisplay) qrCodeDisplay.remove();
    if (qrCodeExplanation) qrCodeExplanation.remove();
    if (qrContainer) qrContainer.remove();
    if (languageWrapper) {
      languageWrapper.remove();
    }
    if (titleContainer) titleContainer.remove();
    if (elem) elem.remove();
    // center messageWrapper
    messageWrapper.style.top = "5vh";
    // messageWrapper.style.marginLeft = "20vw";
    // messageWrapper.style.marginRight = "20vw";
  } else {
    if (languageWrapper) {
      languageWrapper.remove();
    }
    elem.style.display = "none";
    qrCodeDisplay.style.display = "none";
    qrCodeExplanation.style.display = "none";
    if (qrContainer) qrContainer.style.display = "none";
    if (cantReadButton) cantReadButton.style.display = "none";
    if (noSmartphoneButton) noSmartphoneButton.style.display = "none";
    if (explanation) explanation.style.display = "none";
    if (titleContainer) titleContainer.style.display = "none";
    // titleContainer.style.margin = "0px";
    messageWrapper.style.top = "5vh";
  }
  const { preferredModelNumber, preferredModelName } =
    getPreferredModelNumberAndName(OEM, deviceDetails.PlatformName, lang);

  const preferredModelNumberLowerCase = getPreferredModelNumberAndName(
    OEM,
    deviceDetails.PlatformName,
    lang,
    true,
  )["preferredModelNumber"];

  const brandInput = document.createElement("input");
  brandInput.type = "text";
  brandInput.id = "brandInput";
  brandInput.name = "brandInput";
  brandInput.placeholder = readi18nPhrases("RC_brand", lang);
  brandInput.value = OEM === ("Unknown" || "undefined") ? "" : OEM;

  const modelNumberInput = document.createElement("input");
  modelNumberInput.type = "text";
  modelNumberInput.id = "modelNumberInput";
  modelNumberInput.name = "modelNumberInput";
  modelNumberInput.placeholder = preferredModelNumber;

  const modelNameInput = document.createElement("input");
  modelNameInput.type = "text";
  modelNameInput.id = "modelNameInput";
  modelNameInput.name = "modelNameInput";
  modelNameInput.placeholder = preferredModelName;

  const instructionText = getInstructionText(
    deviceDetails,
    lang,
    true,
    false,
    preferredModelNumberLowerCase,
    needPhoneSurvey,
    OEM,
  );
  const p = document.createElement("p");
  // add id for p
  p.id = "need-phone-survey-instruction";
  p.style.marginBottom = "20px";
  p.style.lineHeight = "1.5";
  p.innerHTML = renderMarkdown(instructionText);

  const checkButton = document.createElement("button");
  checkButton.classList.add(...["btn", "btn-success"]);
  checkButton.style.marginTop = "25px";
  checkButton.innerText = readi18nPhrases("T_proceed", lang);
  checkButton.style.width = "fit-content";

  const modelNumberWrapper = document.createElement("div");
  // modelNumberWrapper.style.marginTop = "20px";
  messageWrapper.appendChild(p);
  modelNumberWrapper.appendChild(brandInput);
  const brandSuggestionsContainer = getAutoCompleteSuggestionElements(
    "Brand",
    AllBrands,
    brandInput,
    preferredModelNumberLowerCase,
    deviceDetails,
    lang,
    needPhoneSurvey,
    p,
    img,
    modelNameInput,
    modelNumberInput,
    needPhoneSurvey,
  );
  modelNumberWrapper.appendChild(brandSuggestionsContainer);
  modelNumberWrapper.appendChild(modelNameInput);

  const modelNameSuggestionsContainer = getAutoCompleteSuggestionElements(
    "ModelName",
    AllModelNames,
    modelNameInput,
    preferredModelNumberLowerCase,
    deviceDetails,
    lang,
    needPhoneSurvey,
    p,
    img,
    modelNameInput,
    modelNumberInput,
    needPhoneSurvey,
  );
  modelNumberWrapper.appendChild(modelNameSuggestionsContainer);

  modelNumberWrapper.appendChild(modelNumberInput);

  const modelNumberSuggestionsContainer = getAutoCompleteSuggestionElements(
    "ModelNumber",
    AllModelNumbers,
    modelNumberInput,
    preferredModelNumberLowerCase,
    deviceDetails,
    lang,
    needPhoneSurvey,
    p,
    img,
    modelNameInput,
    modelNumberInput,
    needPhoneSurvey,
  );
  modelNumberWrapper.appendChild(modelNumberSuggestionsContainer);

  modelNumberWrapper.appendChild(checkButton);
  if (needPhoneSurvey || needCalibratedSmartphoneMicrophone) {
    // insert image of iOS settings
    img.src = "./components/images/ios_settings.png";
    img.style.width = "30%";
    img.style.margin = "auto";
    img.style.marginBottom = "30px";
    if (deviceDetails?.PlatformName === "iOS" || brandInput.value === "Apple") {
      img.style.display = "block";
      //visibility = "visible";
    } else {
      img.style.display = "none";
    }

    // messageWrapper.appendChild(img);
    const container = document.createElement("div");
    container.style.display = "flex";
    // container.style.justifyContent = "center";
    container.appendChild(modelNumberWrapper);
    container.appendChild(img);
    messageWrapper.appendChild(container);
  } else {
    messageWrapper.appendChild(modelNumberWrapper);
  }

  const procceed = await new Promise((resolve) => {
    checkButton.addEventListener("click", async () => {
      checkButton.innerHTML = "Loading ...";
      const modelNumber = modelNumberInput.value;
      const modelName = modelNameInput.value;
      if (modelName === "" || modelNumber === "") {
        alert("Please enter the model number and name of the device");
      } else {
        // check if model number and name are in the correct format
        const valid = checkModelNumberandNameForIOS(
          modelNumber,
          modelName,
          deviceDetails.PlatformName,
        );
        if (!valid) {
          p.innerHTML =
            instructionText +
            "<br>" +
            "<br>" +
            '<span class="highlight-red">' +
            readi18nPhrases("RC_wrongIPhoneModel", lang) +
            "</span>";
        } else {
          if (needPhoneSurvey) {
            // add microphone details to microphoneInfo.phoneSurvey array
            const smallerNumber = Math.min(
              screenSizes.width,
              screenSizes.height,
            );
            const largerNumber = Math.max(
              screenSizes.width,
              screenSizes.height,
            );
            const match = await matchPhoneModelInDatabase(
              brandInput.value,
              modelName,
              modelNumber,
              smallerNumber,
              largerNumber,
            );
            microphoneInfo.phoneSurvey = {
              smartphoneManufacturer: brandInput.value,
              smartphoneModelName: modelName,
              smartphoneModelNumber: modelNumber,
              smartphoneInfoFrom51Degrees: deviceDetails,
              smartphoneScreenSizePx: screenSizes,
              smartphoneMatch: match,
            };
            p.innerHTML = renderMarkdown(
              readi18nPhrases("RC_smartphoneSurveyEnd", lang),
            );
            // center p
            // messageWrapper.style.textAlign = "center";
            modelNumberInput.remove();
            modelNameInput.remove();
            checkButton.remove();
            img.remove();
            brandInput.remove();
            resolve(true);
          } else {
            const exists = await doesMicrophoneExistInFirestore(
              modelNumber,
              brandInput.value.toLowerCase().split(" ").join(""),
            );
            modelNumberInput.remove();
            modelNameInput.remove();
            checkButton.remove();
            p.remove();
            img.remove();
            brandInput.remove();
            if (exists) {
              elem.style.display = "";
              elem.innerText = readi18nPhrases(
                "RC_microphoneIsInCalibrationLibrary",
                lang,
              ).replace("[[xxx]]", OEM + " " + modelName);
              if (languageWrapper) languageWrapper.remove();
              microphoneInfo.micFullName = modelName;
              microphoneInfo.micFullSerialNumber = modelNumber;
              microphoneInfo.micrFullManufacturerName = OEM;
              resolve(true);
            } else {
              // restore the QR code and explanation
              qrCodeDisplay.style.display = "";
              displayUpdate.style.display = "";
              if (qrContainer) qrContainer.style.display = "";
              if (noSmartphoneButton) {
                noSmartphoneButton.style.display = "";
                noSmartphoneButton.style.marginTop = "5px";
                noSmartphoneButton.style.width = "60px";
              }
              const container = document.getElementById("skipQRContainer");
              if (container) {
                container.style = {
                  // display: "flex",
                  // flexDirection: "column"
                };
              }
              displayUpdate.innerText =
                displayUpdate.innerText +
                "<br><br>" +
                readi18nPhrases(
                  "RC_microphoneNotInCalibrationLibrary",
                  lang,
                ).replace("[[xxx]]", modelName);

              resolve(false);
            }
          }
        }
      }
      checkButton.innerHTML = renderMarkdown(
        readi18nPhrases("T_proceed", lang),
      );
    });
  });

  return procceed;
};

const findLoudspeakerMatchInDatabase = async (OEM, DeviceId, ModelNumber) => {
  // check for a loudspeaker with the same OEM, DeviceId and ModelNumber.
  // If exists return the loudspeaker object from the database, otherwise return false
  const loudspeakerRef = collection(db, "Loudspeakers");
  const q = query(
    loudspeakerRef,
    where("OEM", "==", OEM),
    where("DeviceId", "==", DeviceId),
    where("fullLoudspeakerModelNumber", "==", ModelNumber),
  );
  const snapshot = await getDocs(q);
  if (snapshot.empty) {
    return false;
  }
  const loudspeaker = snapshot.docs[0].data();
  return loudspeaker;
};
export const hideCompatibilityMessage = () => {
  disposeCompatibilityReport?.();
  unmountCompatibilityReportPage();
};

// Floating language menu for the Remote Calibrator camera-flow sub-pages
// (Choose Camera → Choose Screen → Camera Resolution).
//
// Shown on ALL THREE of those sub-pages whenever calibrateDistanceBool
// === TRUE in any condition AND _languageSelectionByParticipantBool ===
// TRUE. The menu persists across the entire rc.selectCamera flow and is
// removed by the caller (threshold.js) once selectCamera resolves, just
// before the Device Compatibility page renders its own equivalent menu.
//
// Position is symmetric with the RC page title
// (#rc-camera-title-top-right), which sits at top: 2rem; left: 3rem in
// LTR (right: 3rem in RTL). We mirror that to the opposite corner so
// the language selector lives in the upper-right (LTR) or upper-left
// (RTL) with tight margins.
//
// When calibrateDistanceBool === FALSE the camera-flow pages never
// appear, and the language menu lives on Device Compatibility instead.
// See the language menu inside displayCompatibilityMessage for that
// other instance (which is positioned identically for visual
// consistency).
//
// onLanguageChange is invoked AFTER rc.newLanguage(...) has been called.
// The caller can use this hook to restart rc.selectCamera so that Remote
// Calibrator re-renders the camera-flow page text in the new language
// (RC does not retranslate already-painted UI on its own).
//
// Returns the wrapper element (or null when the menu should not appear).
// Caller is responsible for removing the returned element with
// `wrapper?.remove()`; doing so also tears down all watchers.
export const createCameraPageLanguageMenu = (
  reader,
  rc,
  { onLanguageChange } = {},
) => {
  if (!reader.read("_languageSelectionByParticipantBool")[0]) return null;

  const languageDirection = readi18nPhrases(
    "EE_LanguageDirection",
    rc.language.value,
  );
  const isRTL = languageDirection.toLowerCase() === "rtl";

  // Pin font-family / font-size to the body's computed values so the menu
  // looks identical to the one built inside displayCompatibilityMessage,
  // even when our wrapper ends up mounted inside a fullscreen element or
  // inside a Remote Calibrator container that has its own font stack.
  const bodyStyle = window.getComputedStyle(document.body);
  const bodyFontFamily = bodyStyle.fontFamily;
  const bodyFontSize = bodyStyle.fontSize;

  const wrapper = document.createElement("div");
  wrapper.id = "camera-page-language-wrapper";
  wrapper.style.position = "fixed";
  wrapper.style.top = "2rem";
  wrapper.style.zIndex = "2147483647";
  wrapper.style.fontFamily = bodyFontFamily;
  wrapper.style.fontSize = bodyFontSize;
  wrapper.style.display = "flex";
  wrapper.style.flexDirection = "column";

  const title = document.createElement("p");
  title.id = "camera-page-language-title";
  title.style.fontSize = "1.1rem";
  title.style.fontWeight = "bold";
  title.style.marginTop = "0px";
  title.style.marginBottom = "5px";
  title.style.fontFamily = "inherit";
  title.style.alignSelf = "stretch";
  title.style.lineHeight = "1.94rem";
  title.innerHTML = renderMarkdown(
    readi18nPhrases("EE_languageChoose", rc.language.value),
  );
  wrapper.appendChild(title);

  const dropdown = document.createElement("select");
  dropdown.id = "camera-page-language-dropdown";
  dropdown.style.width = "fit-content";
  dropdown.style.backgroundColor = "#999";
  dropdown.style.color = "white";
  dropdown.style.borderRadius = "0.3rem";
  dropdown.style.fontFamily = "inherit";
  // The list always shows English names sorted by English name, so keep it
  // left-aligned (LTR) regardless of the study's _languageDirection.
  dropdown.style.direction = "ltr";
  dropdown.style.textAlign = "left";

  // Mirror the RC page title (top: 2rem; left: 3rem in LTR / right: 3rem
  // in RTL). In LTR the selector sits in the top-right at right: 3rem;
  // in RTL it moves to the top-left at left: 3rem.
  //
  // Inside the wrapper the dropdown is anchored to the outer corner
  // (right in LTR, left in RTL) and the label is anchored to the inner
  // corner so its first character sits directly above the dropdown's
  // text -- not above the gray box's outer edge. A small inline padding
  // (`SELECT_TEXT_INSET_PX`) matches the native <select> left padding so
  // the label's first glyph lines up with the dropdown's first glyph.
  const SELECT_TEXT_INSET_PX = 4;
  const applyMenuLayout = (rtl) => {
    if (rtl) {
      wrapper.style.left = "3rem";
      wrapper.style.right = "";
      title.style.textAlign = "right";
      title.style.direction = "rtl";
      title.style.paddingLeft = "0";
      title.style.paddingRight = `${SELECT_TEXT_INSET_PX}px`;
      dropdown.style.alignSelf = "flex-start";
    } else {
      wrapper.style.left = "";
      wrapper.style.right = "3rem";
      title.style.textAlign = "left";
      title.style.direction = "ltr";
      title.style.paddingLeft = `${SELECT_TEXT_INSET_PX}px`;
      title.style.paddingRight = "0";
      dropdown.style.alignSelf = "flex-end";
    }
  };
  applyMenuLayout(isRTL);

  const languagesNative = readi18nPhrases("EE_LanguageNativeName");
  const languagesEnglish = readi18nPhrases("EE_LanguageEnglishName");
  // Order the menu with English first, then alphabetically by English name.
  const sortedKeys = Object.keys(languagesNative).sort((a, b) => {
    if (a === "en") return -1;
    if (b === "en") return 1;
    return (languagesEnglish[a] || "").localeCompare(
      languagesEnglish[b] || "",
      "en",
    );
  });
  sortedKeys.forEach((key) => {
    const option = document.createElement("option");
    option.value = languagesNative[key];
    option.innerHTML = `${languagesEnglish[key]} (${languagesNative[key]})`;
    dropdown.appendChild(option);
  });
  dropdown.value = languagesNative[rc.language.value];

  // re-render on top with the same content (idempotent).
  const tryReadPhrase = (key, lang) => {
    try {
      return readi18nPhrases(key, lang);
    } catch {
      return null;
    }
  };

  const refreshCameraFlowTitle = (newLang) => {
    const titleEl = document.getElementById("rc-camera-title-top-right");
    if (!titleEl) return;

    let titleKey = "RC_ChooseCameraTitle";
    if (document.getElementById("rc-resolution-video-wrapper")) {
      titleKey = "RC_CameraResolutionTitle";
    } else if (rc && rc._inChooseScreenMode) {
      titleKey = "RC_ChooseScreenTitle";
    }

    const dirStr = (
      readi18nPhrases("EE_LanguageDirection", newLang) || "LTR"
    ).toLowerCase();
    const isRTL = dirStr === "rtl";

    const h1 = titleEl.querySelector("h1");
    if (h1) {
      const newH1 = tryReadPhrase(titleKey, newLang);
      if (newH1) h1.textContent = newH1;
    }
    const eyebrow = titleEl.querySelector(".rc-camera-title-eyebrow");
    if (eyebrow) {
      const newEyebrow = tryReadPhrase("EE_DeviceCompatibility", newLang);
      if (newEyebrow) eyebrow.textContent = newEyebrow;
    }

    titleEl.dir = isRTL ? "rtl" : "ltr";
    titleEl.style.left = isRTL ? "" : "3rem";
    titleEl.style.right = isRTL ? "3rem" : "";
    titleEl.style.textAlign = isRTL ? "right" : "left";
    titleEl.style.direction = isRTL ? "rtl" : "ltr";
  };

  // Update the Camera Resolution Swal's Proceed button. RC sets this
  // via `confirmButtonText: T_proceed[lang]` exactly once when the
  // modal opens, so it stays in the original language otherwise.
  const refreshCameraFlowProceedButton = (newLang) => {
    if (!document.getElementById("rc-resolution-video-wrapper")) return;
    const confirmBtn = document.querySelector(
      ".my__swal2__container .swal2-confirm",
    );
    if (!confirmBtn) return;
    const newText = tryReadPhrase("T_proceed", newLang);
    if (newText) confirmBtn.textContent = newText;
  };

  // Update the Camera Resolution caption (#rc-resolution-caption).
  // RC builds this as two divs:
  //   <div>{cameraName}</div>
  //   <div>{w}×{h}, {fps} Hz, {built-in|external|unknown}</div>
  // The last token is language-dependent; we re-translate just that
  // segment, leaving the camera name and numeric resolution intact.
  const INCORP_KEY_BY_VALUE = {
    "built-in": "RC_builtIn",
    external: "RC_external",
    unknown: "RC_unknown",
  };
  const refreshCameraFlowCaption = (newLang) => {
    const caption = document.getElementById("rc-resolution-caption");
    if (!caption) return;
    const divs = caption.querySelectorAll("div");
    if (divs.length < 2) return;
    const secondDiv = divs[1];
    const incorp = rc?.cameraIncorporation || "unknown";
    const key = INCORP_KEY_BY_VALUE[incorp] || "RC_unknown";
    const newIncorpLabel = tryReadPhrase(key, newLang) || incorp;
    // Replace the last comma-separated token of the second line so we
    // don't disturb the resolution / frame-rate text in front of it.
    const parts = secondDiv.textContent.split(",");
    if (parts.length >= 1) {
      parts[parts.length - 1] = ` ${newIncorpLabel}`;
      secondDiv.textContent = parts.join(",");
    }
  };

  const refreshCameraFlowChrome = (newLang) => {
    refreshCameraFlowTitle(newLang);
    refreshCameraFlowProceedButton(newLang);
    refreshCameraFlowCaption(newLang);
  };

  dropdown.addEventListener("change", () => {
    const newNativeName = dropdown.value;
    handleLanguage(newNativeName, rc, /* useEnglishNames= */ false);

    const newDirection = readi18nPhrases(
      "EE_LanguageDirection",
      rc.language.value,
    );
    const newIsRTL = newDirection.toLowerCase() === "rtl";
    setBodyDirForLanguage(rc.language.value);
    title.innerHTML = renderMarkdown(
      readi18nPhrases("EE_languageChoose", rc.language.value),
    );
    applyMenuLayout(newIsRTL);
    refreshCameraFlowChrome(rc.language.value);

    if (typeof onLanguageChange === "function") {
      try {
        onLanguageChange(rc.language.value);
      } catch (_e) {
        // Caller's restart logic shouldn't crash the menu.
      }
    }
  });

  wrapper.appendChild(dropdown);

  let cleaning = false;
  let activeObserver = null;
  let activeRoot = null;

  const getRoot = () => document.fullscreenElement || document.body;

  const ensureMounted = () => {
    if (cleaning) return;

    const root = getRoot();
    if (root !== activeRoot) {
      if (activeObserver) activeObserver.disconnect();
      activeRoot = root;
      activeObserver = new MutationObserver(ensureMounted);
      activeObserver.observe(root, { childList: true });
    }
    if (wrapper.parentElement !== root) {
      root.appendChild(wrapper);
    }
  };

  ensureMounted();
  document.addEventListener("fullscreenchange", ensureMounted);
  const intervalId = setInterval(ensureMounted, 250);

  const nativeRemove = wrapper.remove.bind(wrapper);
  wrapper.remove = () => {
    if (cleaning) return;
    cleaning = true;
    clearInterval(intervalId);
    document.removeEventListener("fullscreenchange", ensureMounted);
    if (activeObserver) activeObserver.disconnect();
    nativeRemove();
  };

  return wrapper;
};

// `handleLanguage` now lives in compatibilityUI.js and is imported (and
// re-exported) at the top of this file.

// NOTE: `handleNewMessage` (the old whole-page re-render used on language /
// refresh changes) has been removed. The final compatibility report page now
// re-renders its body via the local `renderBody` / `recompute` closures and
// re-translates auxiliary (QR / keypad / Prolific) elements via
// `retranslateAuxiliaryText`, both inside `displayCompatibilityMessage`.

export const getCompatibilityInfoForScientistPage = (parsed) => {
  const compatibilityInfo = {
    compatibleBrowser: [],
    compatibleBrowserVersionMinimum: "",
    compatibleDevice: [],
    compatibleOS: [],
    compatibleProcessorCoresMinimum: "",
    needMemoryGB: "",
    language: "",
    online2Description: "",
    screenColorSpace: "",
    screenFloat16Bool: "",
  };
  for (let i = 0; i < parsed.data.length; i++) {
    if (parsed.data[i][0] == "_needBrowser") {
      compatibilityInfo.compatibleBrowser = parsed.data[i][1].split(",");
    } else if (parsed.data[i][0] == "_needBrowserVersionMinimum") {
      compatibilityInfo.compatibleBrowserVersionMinimum = parsed.data[i][1];
    } else if (parsed.data[i][0] == "_needDeviceType") {
      compatibilityInfo.compatibleDevice = parsed.data[i][1].split(",");
    } else if (parsed.data[i][0] == "_needOperatingSystem") {
      compatibilityInfo.compatibleOS = parsed.data[i][1].split(",");
    } else if (parsed.data[i][0] == "_needProcessorCoresMinimum") {
      compatibilityInfo.compatibleProcessorCoresMinimum = parsed.data[i][1];
    } else if (parsed.data[i][0] == "_needMemoryGB") {
      compatibilityInfo.needMemoryGB = parsed.data[i][1];
    } else if (parsed.data[i][0] == "_language") {
      compatibilityInfo.language = parsed.data[i][1];
    } else if (parsed.data[i][0] == "_screenColorSpace") {
      compatibilityInfo.screenColorSpace = parsed.data[i][1];
    } else if (parsed.data[i][0] == "_screenFloat16Bool") {
      compatibilityInfo.screenFloat16Bool = parsed.data[i][1];
    }
  }

  if (compatibilityInfo.compatibleBrowser.length == 0) {
    compatibilityInfo.compatibleBrowser = [
      getGlossary()["_needBrowser"].default,
    ];
  }
  if (compatibilityInfo.compatibleBrowserVersionMinimum == "") {
    compatibilityInfo.compatibleBrowserVersionMinimum =
      getGlossary()["_needBrowserVersionMinimum"].default;
  }
  if (compatibilityInfo.compatibleDevice.length == 0) {
    compatibilityInfo.compatibleDevice = [
      getGlossary()["_needDeviceType"].default,
    ];
  }
  if (compatibilityInfo.compatibleOS.length == 0) {
    compatibilityInfo.compatibleOS = [
      getGlossary()["_needOperatingSystem"].default,
    ];
  }
  if (compatibilityInfo.compatibleProcessorCoresMinimum == "") {
    compatibilityInfo.compatibleProcessorCoresMinimum =
      getGlossary()["_needProcessorCoresMinimum"].default;
  }
  if (compatibilityInfo.needMemoryGB == "") {
    compatibilityInfo.needMemoryGB = getGlossary()["_needMemoryGB"].default;
  }
  if (compatibilityInfo.language == "") {
    compatibilityInfo.language = getGlossary()["_language"].default;
  }
  // Guarded (?.): these parameters may be missing from a glossary that
  // predates them.
  if (compatibilityInfo.screenColorSpace == "") {
    compatibilityInfo.screenColorSpace =
      getGlossary()["_screenColorSpace"]?.default ?? "srgb";
  }
  if (compatibilityInfo.screenFloat16Bool == "") {
    compatibilityInfo.screenFloat16Bool =
      getGlossary()["_screenFloat16Bool"]?.default ?? "FALSE";
  }

  //convert language to language code
  // const Languages = phrases.EE_LanguageEnglishName;
  // const languageCode = Object.keys(Languages).find(
  //   (key) => Languages[key] === compatibilityInfo.language
  // );
  // compatibilityInfo.language = languageCode? languageCode : "en-US"

  return compatibilityInfo;
};

export const convertLanguageToLanguageCode = (language) => {
  const Languages = readi18nPhrases("EE_LanguageEnglishName");
  // _language now takes a language code (e.g. "fr", "zh-CN"); pass it through.
  if (language && Object.prototype.hasOwnProperty.call(Languages, language)) {
    return language;
  }
  // Backward compatibility: also accept the full English name (e.g. "French").
  const languageCode = Object.keys(Languages).find(
    (key) => Languages[key] === language,
  );
  return languageCode ? languageCode : "en";
};

const getLoudspeakerDeviceDetailsFromUser = async (
  elems,
  language,
  isSurvey = true,
) => {
  const p = document.getElementById("need-phone-survey-instruction");
  if (p) {
    p.style.display = "none";
  }
  const thisDevice = await identifyDevice();
  const { preferredModelNumber, preferredModelName } =
    getPreferredModelNumberAndName(
      thisDevice.OEM,
      thisDevice.PlatformName,
      language,
    );

  const { preferredModelNumberLowerCase } = getPreferredModelNumberAndName(
    thisDevice.OEM,
    thisDevice.PlatformName,
    language,
    true,
  );
  // display the device info
  const deviceString = getDeviceString(thisDevice, language);
  const instructionText = getInstructionText(
    thisDevice,
    language,
    false,
    false,
    preferredModelNumberLowerCase,
    false,
    thisDevice.OEM,
    true,
  );

  // create title
  const title = document.createElement("h2");
  title.innerHTML = isSurvey ? "Survey" : "";
  title.style.fontSize = "1.5rem";
  elems.appendChild(title);
  const BrandInput = document.createElement("input");
  BrandInput.type = "text";
  BrandInput.id = "brandInput";
  BrandInput.name = "brandInput";
  BrandInput.placeholder = readi18nPhrases("RC_brand", language);
  BrandInput.value = thisDevice.OEM === "Unknown" ? "" : thisDevice.OEM;
  BrandInput.style.marginBottom = "0px";
  BrandInput.addEventListener("input", () => {
    const inst = getInstructionText(
      thisDevice,
      language,
      false,
      false,
      preferredModelNumberLowerCase,
      false,
      BrandInput.value,
      true,
    );
    const p = document.getElementById("loudspeakerInstructions2");
    p.style.lineHeight = "1.5";
    p.innerHTML = renderMarkdown(inst);
  });

  // create input box for model number and name
  const modelNumberInput = document.createElement("input");
  modelNumberInput.type = "text";
  modelNumberInput.id = "modelNumberInput";
  modelNumberInput.name = "modelNumberInput";
  modelNumberInput.placeholder = preferredModelNumber;
  modelNumberInput.style.marginBottom = "10px";

  const modelNameInput = document.createElement("input");
  modelNameInput.type = "text";
  modelNameInput.id = "modelNameInput";
  modelNameInput.name = "modelNameInput";
  modelNameInput.placeholder = preferredModelName;
  modelNameInput.style.marginBottom = "0px";

  const deviceStringElem = document.createElement("p");
  deviceStringElem.id = "loudspeakerInstructions1";
  deviceStringElem.innerHTML = deviceString;
  deviceStringElem.style.marginBottom = "5px";
  deviceStringElem.style.marginTop = "5px";

  const findModel = document.createElement("p");
  findModel.id = "loudspeakerInstructions2";
  findModel.innerHTML = instructionText;
  findModel.style.marginBottom = "0px";
  findModel.style.lineHeight = "1.5";

  // --- "Custom-built" checkbox ---
  const customBuilt = createCustomBuiltCheckbox({
    language,
    brandInput: BrandInput,
    modelNameInput,
    modelNumberInput,
    instructionElem: findModel,
    deviceInfo: thisDevice,
  });

  const proceedButton = document.createElement("button");
  proceedButton.innerHTML = renderMarkdown(
    readi18nPhrases("T_proceed", language),
  );
  proceedButton.classList.add(...["btn", "btn-success"]);
  proceedButton.style.width = "fit-content";

  // add to the page — layout is owned by the helper
  elems.appendChild(customBuilt.container);
  elems.appendChild(proceedButton);
  let Loudspeaker = null;
  await new Promise((resolve) => {
    proceedButton.addEventListener("click", async () => {
      if (
        !customBuilt.checkbox.checked &&
        (modelNameInput.value === "" ||
          modelNumberInput.value === "" ||
          BrandInput.value === "")
      ) {
        alert("Please fill out all the fields");
      } else {
        proceedButton.innerHTML = "Loading ...";
        if (isSurvey) {
          // add loudspeaker details to loudspeakerInfo
          loudspeakerInfo.modelName = modelNameInput.value;
          loudspeakerInfo.modelNumber = modelNumberInput.value;
          loudspeakerInfo.Brand = BrandInput.value;
          loudspeakerInfo.detailsFrom51Degrees = thisDevice;
          removeElements([
            customBuilt.container,
            deviceStringElem,
            proceedButton,
            title,
            subtitle,
          ]);
          resolve();
        } else {
          // check if the loudspeaker is in the database
          const loudspeaker = await findLoudspeakerMatchInDatabase(
            thisDevice.OEM,
            thisDevice.DeviceId,
            modelNumberInput.value,
          );
          if (loudspeaker) {
            Loudspeaker = loudspeaker;
            removeElements([
              customBuilt.container,
              deviceStringElem,
              proceedButton,
              title,
              subtitle,
            ]);
            resolve();
          } else {
            alert("The loudspeaker is not in the database");
          }
        }
      }
      proceedButton.innerHTML = renderMarkdown(
        readi18nPhrases("T_proceed", language),
      );
    });
  });
  return Loudspeaker;
};

const identifyDevice = async () => {
  return new Promise((resolve) => {
    if (!isFodLoaded) {
      const script = document.createElement("script");
      script.src = "https://cloud.51degrees.com/api/v4/AQSjtocC5XcfFwKc20g.js";
      script.type = "text/javascript";
      script.async = true;
      script.crossOrigin = "crossorigin";
      document.head.appendChild(script);
      script.onload = () => {
        isFodLoaded = true;
        try {
          const deviceInfo = {};
          fod.complete(function (data) {
            deviceInfo["IsMobile"] = data.device["ismobile"];
            deviceInfo["HardwareName"] = data.device["hardwarename"];
            deviceInfo["HardwareFamily"] = data.device["hardwarefamily"];
            deviceInfo["HardwareModel"] = data.device["hardwaremodel"];
            deviceInfo["OEM"] = data.device["oem"];
            deviceInfo["HardwareModelVariants"] =
              data.device["hardwaremodelvariants"];
            deviceInfo["DeviceId"] = data.device["deviceid"];
            deviceInfo["PlatformName"] = data.device["platformname"];
            deviceInfo["PlatformVersion"] = data.device["platformversion"];
            deviceInfo["DeviceType"] = data.device["devicetype"];
            resolve(deviceInfo);
          });
        } catch (error) {
          console.error("Error fetching or executing script:", error.message);
          return null;
        }
      };
    }
    try {
      const deviceInfo = {};
      fod.complete(function (data) {
        deviceInfo["IsMobile"] = data.device["ismobile"];
        deviceInfo["HardwareName"] = data.device["hardwarename"];
        deviceInfo["HardwareFamily"] = data.device["hardwarefamily"];
        deviceInfo["HardwareModel"] = data.device["hardwaremodel"];
        deviceInfo["OEM"] = data.device["oem"];
        deviceInfo["HardwareModelVariants"] =
          data.device["hardwaremodelvariants"];
        deviceInfo["DeviceId"] = data.device["deviceid"];
        deviceInfo["PlatformName"] = data.device["platformname"];
        deviceInfo["PlatformVersion"] = data.device["platformversion"];
        deviceInfo["DeviceType"] = data.device["devicetype"];
        resolve(deviceInfo);
      });
    } catch (error) {
      console.error("Error fetching or executing script:", error.message);
      return null;
    }
  });
};

const getDeviceString = (thisDevice, language) => {
  return `<b>${readi18nPhrases("RC_brand", language)}:</b> ${
    thisDevice.OEM
  } <br>`;
};

const removeElements = (elements) => {
  elements.forEach((elem) => elem.remove());
};

/**
 * Builds a side-by-side layout:
 *   LEFT  — instruction text + brand/model inputs
 *   CENTER — vertical "OR" label
 *   RIGHT — checkbox + its label
 *
 * The right column is narrow (content-sized) so the form keeps its full width.
 * RTL reverses the flex direction.
 */
const createCustomBuiltCheckbox = ({
  language,
  brandInput,
  modelNameInput,
  modelNumberInput,
  instructionElem,
  deviceInfo,
}) => {
  let isRtl = false;
  try {
    isRtl =
      readi18nPhrases("EE_LanguageDirection", language).toLowerCase() === "rtl";
  } catch {}

  // --- LEFT: form column ---
  const formCol = document.createElement("div");
  formCol.style.flex = "1";
  formCol.appendChild(instructionElem);
  formCol.appendChild(brandInput);
  formCol.appendChild(modelNameInput);
  formCol.appendChild(modelNumberInput);

  // --- CENTER: vertical "OR" with lines ---
  const orWrapper = document.createElement("div");
  orWrapper.style.display = "flex";
  orWrapper.style.flexDirection = "column";
  orWrapper.style.alignItems = "center";
  orWrapper.style.justifyContent = "center";
  orWrapper.style.alignSelf = "stretch";
  orWrapper.style.flexShrink = "0";
  orWrapper.style.padding = "0 8px";

  const orLineAbove = document.createElement("div");
  orLineAbove.style.flex = "1";
  orLineAbove.style.width = "1px";
  orLineAbove.style.backgroundColor = "#ccc";
  orLineAbove.style.marginBottom = "6px";

  const orText = document.createElement("span");
  orText.innerText = "OR";
  orText.style.writingMode = "vertical-rl";
  orText.style.color = "#999";
  orText.style.fontWeight = "bold";
  orText.style.lineHeight = "1";

  const orLineBelow = document.createElement("div");
  orLineBelow.style.flex = "1";
  orLineBelow.style.width = "1px";
  orLineBelow.style.backgroundColor = "#ccc";
  orLineBelow.style.marginTop = "6px";

  orWrapper.appendChild(orLineAbove);
  orWrapper.appendChild(orText);
  orWrapper.appendChild(orLineBelow);

  // --- RIGHT: checkbox + text ---
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.id = "customBuiltCheckbox";
  checkbox.style.width = "auto";
  checkbox.style.cursor = "pointer";
  checkbox.style.margin = "0";
  checkbox.style.flexShrink = "0";
  checkbox.style.verticalAlign = "middle";

  const label = document.createElement("label");
  label.htmlFor = "customBuiltCheckbox";
  label.style.cursor = "pointer";
  label.style.verticalAlign = "middle";
  try {
    label.innerText = readi18nPhrases("RC_customBuiltComputer", language);
  } catch {
    label.innerText = "My computer is custom-built, not a standard product.";
  }

  const rightCol = document.createElement("div");
  rightCol.style.display = "flex";
  rightCol.style.alignItems = "center";
  rightCol.style.gap = "6px";
  rightCol.style.flexShrink = "1";
  rightCol.style.minWidth = "0";
  rightCol.style.maxWidth = "35%";
  rightCol.style.justifyContent = "flex-end";
  rightCol.appendChild(checkbox);
  rightCol.appendChild(label);

  // --- CONTAINER ---
  const container = document.createElement("div");
  container.style.display = "flex";
  container.style.flexDirection = isRtl ? "row-reverse" : "row";
  container.style.alignItems = "center";
  container.style.gap = "0";
  container.appendChild(formCol);
  container.appendChild(orWrapper);
  container.appendChild(rightCol);

  // --- TOGGLE ---
  checkbox.addEventListener("change", () => {
    const checked = checkbox.checked;
    formCol.style.opacity = checked ? "0.35" : "1";
    formCol.style.pointerEvents = checked ? "none" : "";
    orWrapper.style.opacity = checked ? "0.35" : "1";

    if (checked) {
      brandInput.value = "custom-built";
      modelNameInput.value = "custom-built";
      modelNumberInput.value = "custom-built";
    } else {
      brandInput.value = deviceInfo.OEM === "Unknown" ? "" : deviceInfo.OEM;
      modelNameInput.value = "";
      modelNumberInput.value = "";
    }
  });

  return { container, checkbox };
};
