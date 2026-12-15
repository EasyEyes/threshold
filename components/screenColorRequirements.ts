/** Screen-color capability probes and table parsing, without DOM page code. */

/**
 * NAMES. Every device-compatibility need is named _need*, so the two
 * color needs that began life as _screen* have new names. The old names
 * still work: an experiment is compiled against the Glossary of its day,
 * and that Glossary may know only the old name, only the new one, or both.
 * A need is in force when ANY of its names asks for it, and an unmet need
 * is reported under the name the experiment used (new name first).
 */
export const COLOR_SPACE_NAMES = ["_needColorSpace", "_screenColorSpace"];
export const FLOAT16_NAMES = ["_needColorFloat16Bool", "_screenFloat16Bool"];
export const COLOR_MANAGEMENT_NAME = "_needColorManagementBool";

export interface ScreenColorCapabilities {
  displayP3Gamut: boolean;
  canvasP3Supported: boolean;
  float16Supported: boolean;
  /**
   * Does the browser honor an ICC profile embedded in an image? This is
   * what _needColorManagementBool requires. null: not known, either because
   * prepareScreenColorCapabilities has not run yet or because the test
   * could not tell.
   */
  iccProfileHonoredBool: boolean | null;
  /**
   * Does the browser convert a Display-P3 WebGL canvas to sRGB? Recorded
   * for the scientist; no need depends on it.
   */
  canvasColorConvertedBool: boolean;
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
  needsColorManagement: boolean;
  /** The name to report each need under: the one the experiment used. */
  colorSpaceName: string;
  float16Name: string;
}

export interface ScreenColorRequirementResult {
  needsWideGamut: boolean;
  needsFloat16: boolean;
  wideGamutOk: boolean;
  float16Ok: boolean;
  capabilities: ScreenColorCapabilities | null;
}

type ProbeGL = (WebGLRenderingContext | WebGL2RenderingContext) & {
  drawingBufferStorage?: (
    format: number,
    width: number,
    height: number,
  ) => void;
  drawingBufferFormat?: number;
  drawingBufferColorSpace?: string;
  RGBA16F?: number;
};

const scratchGL = (
  names: string[],
  attributes?: WebGLContextAttributes,
): ProbeGL | null => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  for (const name of names) {
    const gl = canvas.getContext(name, attributes) as ProbeGL | null;
    if (gl) return gl;
  }
  return null;
};

const releaseGL = (gl: ProbeGL | null): void => {
  try {
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    // Nothing to release.
  }
};

// getError returns one queued error per call. Bounded, so a lost context
// (which can keep reporting) cannot hang the page.
const drainGLErrors = (gl: ProbeGL): void => {
  for (let i = 0; i < 16 && gl.getError() !== gl.NO_ERROR; i++);
};

/** Can the WebGL canvas be tagged Display-P3? */
const probeCanvasP3 = (): boolean => {
  const gl = scratchGL(["webgl2", "webgl"]);
  try {
    if (!gl || !("drawingBufferColorSpace" in gl)) return false;
    gl.drawingBufferColorSpace = "display-p3";
    // A browser that lacks the space leaves the property unchanged.
    return gl.drawingBufferColorSpace === "display-p3";
  } catch {
    return false;
  } finally {
    releaseGL(gl);
  }
};

// A gray that float16 holds exactly (0.5 + 2^-10) and 8 bits cannot: times
// 255 it is 127.75, between codes 127 and 128, and an 8-bit buffer returns
// one of those, 0.001 or more away.
const FLOAT16_TEST_GRAY = 0.5 + 1 / 1024;
const FLOAT16_TEST_TOLERANCE = 1 / 4096;

/**
 * Does the WebGL drawing buffer really hold float16? This detects the
 * feature, never the browser's name or version, so a browser that gains
 * the feature is accepted the day it ships. Having the function is not
 * enough: ask for the storage, check that the browser granted it, then
 * draw a value that 8 bits cannot hold and read it back.
 */
const probeFloat16 = (): boolean => {
  const gl = scratchGL(["webgl2"]);
  try {
    if (
      !gl ||
      typeof gl.drawingBufferStorage !== "function" ||
      typeof gl.RGBA16F === "undefined"
    )
      return false;
    // RGBA16F is renderable only once one of these is enabled.
    gl.getExtension("EXT_color_buffer_float") ||
      gl.getExtension("EXT_color_buffer_half_float");
    drainGLErrors(gl);
    // A refusal arrives through the error queue, not as an exception.
    gl.drawingBufferStorage(gl.RGBA16F, 1, 1);
    if (gl.getError() !== gl.NO_ERROR) return false;
    if (
      typeof gl.drawingBufferFormat !== "undefined" &&
      gl.drawingBufferFormat !== gl.RGBA16F
    )
      return false;
    gl.clearColor(FLOAT16_TEST_GRAY, FLOAT16_TEST_GRAY, FLOAT16_TEST_GRAY, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const pixel = new Float32Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, pixel);
    return (
      gl.getError() === gl.NO_ERROR &&
      Math.abs(pixel[0] - FLOAT16_TEST_GRAY) < FLOAT16_TEST_TOLERANCE
    );
  } catch {
    return false;
  } finally {
    releaseGL(gl);
  }
};

// Display-P3 (0.7, 0.3, 0.3) is sRGB (193, 68, 73) of 255. A browser that
// ignores the tag hands the numbers back unconverted: (179, 77, 77).
const CANVAS_TEST_P3 = [0.7, 0.3, 0.3];
const CANVAS_EXPECTED_SRGB = [193, 68, 73];
const CANVAS_TOLERANCE = 3;

/**
 * Does the browser convert the colors of a WebGL canvas from one color
 * space to another? Paint a Display-P3-tagged WebGL canvas (the kind
 * EasyEyes draws stimuli on), hand it to an ordinary (sRGB) canvas, and
 * read the sRGB numbers.
 *
 * This is recorded, not required. It is a different question from the ICC
 * test below, and browsers answer them differently: Firefox (137 and 162) honors ICC
 * profiles in images but hands this canvas over unconverted.
 */
const probeCanvasColorConverted = (): boolean => {
  const gl = scratchGL(["webgl2", "webgl"], { preserveDrawingBuffer: true });
  try {
    if (!gl || !("drawingBufferColorSpace" in gl)) return false;
    gl.drawingBufferColorSpace = "display-p3";
    if (gl.drawingBufferColorSpace !== "display-p3") return false;
    const [r, g, b] = CANVAS_TEST_P3;
    gl.clearColor(r, g, b, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d");
    if (!context) return false;
    context.drawImage(gl.canvas as HTMLCanvasElement, 0, 0);
    const pixel = context.getImageData(0, 0, 1, 1).data;
    return CANVAS_EXPECTED_SRGB.every(
      (expected, i) => Math.abs(pixel[i] - expected) <= CANVAS_TOLERANCE,
    );
  } catch {
    return false;
  } finally {
    releaseGL(gl);
  }
};

/**
 * ICC COLOR MANAGEMENT (_needColorManagementBool). The Glossary asks
 * whether the browser supports ICC color management, and the test is the
 * one it describes: an image of gray 128 carrying a linear-sRGB ICC
 * profile, drawn on an ordinary sRGB canvas. A browser that honors the
 * profile converts linear 128 to sRGB 188. One that ignores it hands back
 * 128.
 *
 * The image is a 1x1 PNG whose only color metadata is that profile (no
 * gAMA, sRGB or cHRM chunk), inlined so the test needs no extra file.
 *
 * LIMIT. This shows that the browser reads ICC profiles and converts
 * between color spaces. It cannot show that the display's own profile is
 * applied: no web page can read what is sent to the display. Only a
 * photometer shows that (_screenColorCheckBool).
 */
const ICC_TEST_IMAGE =
  "data:image/png;base64," +
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAA42lDQ1BsaW5lYXItc3" +
  "JnYgAAeJxjYGB8wgAETAIMDLl5JUVB7k4KEZFRCuyvGBiBEAwSk4sLGPCCb9cgai/r" +
  "4leHFXCmpBYnA+kPQJyWXFBUwsDAGAFki5WXFIDYILtFioCOArJbQOx0CHsGiJ0EYa" +
  "8BqwkJcgayDwDZPOkQ9hkQOwnCvgFiQ+0CAR6fzLzUxCKFYqCfyXA2flCSWlECogNK" +
  "k3IykxVS8nMTM/OAfFDYQlQgwgwhlj+PgcHiGwMDcz9CLGkaA8P2dgYGiTsIMZVFDA" +
  "z8zQwM284nlxaVwezExQYArWBAYZUpM68AAAAMSURBVHicY2hoaAAAAwQBgUvT0hAA" +
  "AAAASUVORK5CYII=";
const ICC_HONORED = 188;
const ICC_IGNORED = 128;
const ICC_TOLERANCE = 2;
// A decode that never settles must not hold up the compatibility page.
const ICC_TIMEOUT_MS = 3000;

/**
 * Honored (true), ignored (false), or neither (null). Only a reading of the
 * untouched 128 says the profile was ignored. Anything else, such as the
 * noise some browsers return from a canvas to resist fingerprinting, says
 * nothing about color management, and must not reject a computer.
 */
export const classifyIccReading = (
  pixel: ArrayLike<number> | null | undefined,
): boolean | null => {
  if (!pixel || pixel.length < 3) return null;
  const all = (target: number) =>
    [0, 1, 2].every((i) => Math.abs(pixel[i] - target) <= ICC_TOLERANCE);
  if (all(ICC_HONORED)) return true;
  if (all(ICC_IGNORED)) return false;
  return null;
};

const readIccTestImage = async (): Promise<number[] | null> => {
  const image = new Image();
  image.src = ICC_TEST_IMAGE;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { colorSpace: "srgb" });
  if (!context) return null;
  context.drawImage(image, 0, 0);
  return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3));
};

const probeIccProfileHonored = async (): Promise<boolean | null> => {
  try {
    const timeout = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), ICC_TIMEOUT_MS),
    );
    return classifyIccReading(
      await Promise.race([readIccTestImage(), timeout]),
    );
  } catch {
    return null;
  }
};

// The answer cannot change while the page is open: test once, and let
// every later capability report include it.
let iccProbe: Promise<boolean | null> | null = null;
let iccProfileHonored: boolean | null = null;
const probeIccProfileHonoredOnce = (): Promise<boolean | null> => {
  iccProbe ??= probeIccProfileHonored().then((honored) => {
    iccProfileHonored = honored;
    return honored;
  });
  return iccProbe;
};

export const detectScreenColorCapabilities = (): ScreenColorCapabilities => {
  const caps: ScreenColorCapabilities = {
    displayP3Gamut: false,
    canvasP3Supported: false,
    float16Supported: false,
    // Decoding an image takes a moment, so this one is filled in by
    // prepareScreenColorCapabilities.
    iccProfileHonoredBool: iccProfileHonored,
    canvasColorConvertedBool: false,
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
  // Each probe has its own scratch context, released when it is done, and
  // catches its own failures: one probe cannot spoil another.
  caps.canvasP3Supported = probeCanvasP3();
  caps.float16Supported = probeFloat16();
  caps.canvasColorConvertedBool = probeCanvasColorConverted();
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

const isTrue = (value: unknown): boolean =>
  value === true ||
  String(value ?? "")
    .trim()
    .toUpperCase() === "TRUE";

const isDisplayP3 = (value: unknown): boolean =>
  String(value ?? "")
    .trim()
    .toLowerCase() === "display-p3";

/** The first of `names` that asks for the need; else the first name. */
const askingName = (
  reader: ScreenColorReader,
  names: string[],
  asks: (value: unknown) => boolean,
): { asked: boolean; name: string } => {
  const name = names.find((n) => asks(readGlobalParamIfKnown(reader, n)));
  return { asked: typeof name !== "undefined", name: name ?? names[0] };
};

export const readScreenColorNeeds = (
  reader: ScreenColorReader,
): ScreenColorNeeds => {
  const colorSpace = askingName(reader, COLOR_SPACE_NAMES, isDisplayP3);
  const float16 = askingName(reader, FLOAT16_NAMES, isTrue);
  return {
    needsWideGamut: colorSpace.asked,
    needsFloat16: float16.asked,
    needsColorManagement: isTrue(
      readGlobalParamIfKnown(reader, COLOR_MANAGEMENT_NAME),
    ),
    colorSpaceName: colorSpace.name,
    float16Name: float16.name,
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

/**
 * The capabilities, with the ICC test done. Await this before the device is
 * judged: the ICC test decodes an image, which the synchronous probes
 * cannot wait for. Never rejects.
 */
export const prepareScreenColorCapabilities = async (
  sessionCache: ScreenColorSessionCache | null = null,
  probeIcc: () => Promise<boolean | null> = probeIccProfileHonoredOnce,
): Promise<ScreenColorCapabilities> => {
  const capabilities = getScreenColorCapabilities(sessionCache);
  if (capabilities.iccProfileHonoredBool === null) {
    try {
      capabilities.iccProfileHonoredBool = await probeIcc();
    } catch {
      // Not known; stays null.
    }
  }
  return capabilities;
};

/**
 * RECORDING THE COLOR REPORT WITH THE VERDICT. The compatibility check
 * (compatibilityCheck.js) writes the color report into the row that holds
 * its verdict, but it must not import the color pipeline to do so: the
 * compiler website imports compatibilityCheck.js for its requirements
 * statement, and the pipeline would bring the graphics engine with it.
 * So the pipeline (screenColorPipeline.js), which only a running experiment
 * loads, registers its recorder here, and the check calls whatever is
 * registered. On the compiler website nothing is, and nothing is recorded.
 */
type ColorReportRecorder = (psychoJS: unknown, sessionCache: unknown) => void;
let colorReportRecorder: ColorReportRecorder | null = null;
export const setColorReportRecorder = (
  recorder: ColorReportRecorder | null,
): void => {
  colorReportRecorder = recorder;
};
export const recordColorReport = (
  psychoJS: unknown,
  sessionCache: unknown,
): void => {
  try {
    colorReportRecorder?.(psychoJS, sessionCache);
  } catch {
    // Recording is telemetry: it must never disturb the verdict.
  }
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
