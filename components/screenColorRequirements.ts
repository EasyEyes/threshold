/** Screen-color capability probes and table parsing, without DOM page code. */

export interface ScreenColorCapabilities {
  displayP3Gamut: boolean;
  canvasP3Supported: boolean;
  float16Supported: boolean;
}

export interface ScreenColorSessionCache {
  _eeScreenColorCapabilities?: ScreenColorCapabilities;
}

export interface ScreenColorReader {
  read(name: string): unknown;
}

export interface ScreenColorNeeds {
  needsWideGamut: boolean;
  needsFloat16: boolean;
}

export interface ScreenColorRequirementResult extends ScreenColorNeeds {
  wideGamutOk: boolean;
  float16Ok: boolean;
  capabilities: ScreenColorCapabilities | null;
}

export const detectScreenColorCapabilities = (): ScreenColorCapabilities => {
  const caps: ScreenColorCapabilities = {
    displayP3Gamut: false,
    canvasP3Supported: false,
    float16Supported: false,
  };
  try {
    caps.displayP3Gamut = !!(
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(color-gamut: p3)").matches
    );
  } catch {
    // Keep false.
  }
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (gl) {
      const colorGL = gl as (WebGLRenderingContext | WebGL2RenderingContext) & {
        drawingBufferStorage?: unknown;
        RGBA16F?: unknown;
      };
      if ("drawingBufferColorSpace" in colorGL) {
        try {
          colorGL.drawingBufferColorSpace = "display-p3";
          caps.canvasP3Supported =
            colorGL.drawingBufferColorSpace === "display-p3";
        } catch {
          // Keep false.
        }
      }
      caps.float16Supported =
        typeof colorGL.drawingBufferStorage === "function" &&
        typeof colorGL.RGBA16F !== "undefined";
      const lose = colorGL.getExtension("WEBGL_lose_context");
      if (lose) lose.loseContext();
    }
  } catch {
    // Keep false.
  }
  return caps;
};

export const readGlobalParamIfKnown = (
  reader: ScreenColorReader,
  name: string,
): unknown => {
  try {
    const value = reader.read(name);
    return Array.isArray(value) ? value[0] : value;
  } catch {
    return undefined;
  }
};

export const readScreenColorNeeds = (
  reader: ScreenColorReader,
): ScreenColorNeeds => {
  const colorSpaceRaw = readGlobalParamIfKnown(reader, "_screenColorSpace");
  const float16Raw = readGlobalParamIfKnown(reader, "_screenFloat16Bool");
  return {
    needsWideGamut:
      String(colorSpaceRaw ?? "")
        .trim()
        .toLowerCase() === "display-p3",
    needsFloat16:
      float16Raw === true ||
      String(float16Raw ?? "")
        .trim()
        .toUpperCase() === "TRUE",
  };
};

export const getScreenColorCapabilities = (
  sessionCache: ScreenColorSessionCache | null = null,
  probe: () => ScreenColorCapabilities = detectScreenColorCapabilities,
): ScreenColorCapabilities => {
  const cached = sessionCache?._eeScreenColorCapabilities;
  if (cached) return cached;
  const capabilities = probe();
  if (sessionCache) sessionCache._eeScreenColorCapabilities = capabilities;
  return capabilities;
};

/** Legacy result-shaped wrapper retained for existing callers and tests. */
export const getScreenColorPipelineNeeds = (
  reader: ScreenColorReader,
  sessionCache: ScreenColorSessionCache | null = null,
): ScreenColorRequirementResult => {
  const { needsWideGamut, needsFloat16 } = readScreenColorNeeds(reader);
  if (!needsWideGamut && !needsFloat16) {
    return {
      needsWideGamut,
      needsFloat16,
      wideGamutOk: true,
      float16Ok: true,
      capabilities: null,
    };
  }
  const capabilities = getScreenColorCapabilities(sessionCache);
  return {
    needsWideGamut,
    needsFloat16,
    wideGamutOk:
      !needsWideGamut ||
      (capabilities.displayP3Gamut && capabilities.canvasP3Supported),
    float16Ok: !needsFloat16 || capabilities.float16Supported,
    capabilities,
  };
};
