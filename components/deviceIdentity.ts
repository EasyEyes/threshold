/**
 * Browser/device identity primitives shared by evaluation and presentation.
 * No DOM mounting, requirement verdicts, or experiment-state writes live here.
 */

export const normalizeBrowserName = (browserName: unknown): string => {
  const name = String(browserName ?? "").trim();
  if (/^Microsoft Edge$/i.test(name)) return "Edge";
  if (/^Chrome Mobile$/i.test(name)) return "Chrome";
  return name;
};

export const browserMatches = (
  requiredBrowser: unknown,
  detectedBrowser: unknown,
): boolean => {
  const requiredRaw = String(requiredBrowser ?? "").trim();
  const detectedRaw = String(detectedBrowser ?? "").trim();
  if (normalizeBrowserName(requiredRaw) !== normalizeBrowserName(detectedRaw))
    return false;
  return (
    !/^Chrome Mobile$/i.test(requiredRaw) ||
    /^Chrome Mobile$/i.test(detectedRaw)
  );
};

export const browserListIncludes = (
  browserList: readonly unknown[] | null | undefined,
  detectedBrowser: unknown,
): boolean =>
  (browserList ?? []).some((candidate) =>
    browserMatches(candidate, detectedBrowser),
  );

export const browserListExcludes = (
  browserList: readonly unknown[] | null | undefined,
  detectedBrowser: unknown,
): boolean =>
  (browserList ?? []).some((candidate) => {
    const candidateRaw = String(candidate ?? "").trim();
    if (!/^not/i.test(candidateRaw)) return false;
    return browserMatches(candidateRaw.replace(/^not/i, ""), detectedBrowser);
  });

interface LegacyBrowserGlobals {
  InstallTrigger?: unknown;
  StyleMedia?: unknown;
}

/** Detect the browser label only; compatibility policy lives in deviceEvaluation. */
export const detectBrowser = (): string => {
  if (typeof navigator === "undefined" || typeof window === "undefined")
    return "Unknown";
  const legacyWindow = window as typeof window & {
    opera?: string;
    chrome?: { webstore?: unknown };
    safari?: unknown;
  };
  const userAgent =
    navigator.userAgent || navigator.vendor || legacyWindow.opera || "";
  let browserName = "Unknown";

  if (/vivaldi/i.test(userAgent)) {
    browserName = "Vivaldi";
  } else if (/Arc\/[\d.]/i.test(userAgent)) {
    browserName = "Arc";
  } else if (/edg/i.test(userAgent)) {
    browserName = "Edge";
  } else if (/opr\//i.test(userAgent)) {
    browserName = "Opera";
  } else if (/firefox|fxios/i.test(userAgent)) {
    browserName = "Firefox";
  } else if (
    /chrome|crios|chromium/i.test(userAgent) &&
    !/edg/i.test(userAgent)
  ) {
    browserName = "Chrome";
  } else if (
    /safari/i.test(userAgent) &&
    !/chrome|crios|chromium/i.test(userAgent)
  ) {
    browserName = "Safari";
  }

  if (browserName !== "Unknown") return browserName;

  const legacy = globalThis as typeof globalThis & LegacyBrowserGlobals;
  const legacyDocument = document as Document & { documentMode?: unknown };
  if (typeof legacy.InstallTrigger !== "undefined") {
    browserName = "Firefox";
  } else if (
    typeof legacyWindow.chrome !== "undefined" &&
    !!legacyWindow.chrome.webstore
  ) {
    browserName = "Chrome";
  } else if (
    typeof legacyWindow.safari !== "undefined" &&
    /constructor/i.test(String(window.HTMLElement))
  ) {
    browserName = "Safari";
  } else if (
    /@cc_on!@/i.test(navigator.userAgent) ||
    !!legacyDocument.documentMode
  ) {
    browserName = "Internet Explorer";
  } else if (!!legacy.StyleMedia) {
    browserName = "Edge";
  }
  return browserName;
};

interface NavigatorUserAgentData {
  mobile?: boolean;
  platform?: string;
}

export const getDeviceType = (): string => {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return "desktop";
  }

  const width = window.innerWidth || 0;
  const touch = "ontouchstart" in window || (navigator.maxTouchPoints || 0) > 0;
  const isTabletLike = width >= 768 && width <= 1366;
  const uaData = (
    navigator as Navigator & { userAgentData?: NavigatorUserAgentData }
  ).userAgentData;
  if (uaData && typeof uaData.mobile === "boolean") {
    if (uaData.mobile) return "mobile";
    const platform = (uaData.platform || "").toLowerCase();
    if (
      (platform === "android" || platform === "ios") &&
      touch &&
      isTabletLike
    ) {
      return "tablet";
    }
    return "desktop";
  }

  const ua = (navigator.userAgent || "").toLowerCase();
  const isIpadDesktopMode =
    /macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1;
  if (/tablet|ipad|playbook|silk/.test(ua) || isIpadDesktopMode)
    return "tablet";
  if (/mobi|iphone|ipod|android.*mobile|windows phone/.test(ua))
    return "mobile";
  return "desktop";
};
