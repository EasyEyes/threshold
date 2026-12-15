/**
 * GPU capability probes are session constants, like the font-render and
 * 100 MB-allocation benchmarks. The early gate adds an extra compatibility
 * evaluation before the preview and report pages, so an uncached probe means
 * an extra canvas + WebGL context per participant. Cache the CAPABILITIES on
 * the RC session; the requirements themselves are still re-read every time.
 *
 * @jest-environment jsdom
 */
import { loadPhrasesForTests } from "./helpers/phrases";
import {
  getScreenColorPipelineNeeds,
  summarizeKnownDeviceFacts,
} from "../components/compatibilityUI";
import { getWebGLRequirements } from "../components/webglRequirements";
import { evaluateDeviceRequirements } from "../components/deviceEvaluation";

const mkReader = (rows: Record<string, string[]>): any => ({
  _blockCount: 1,
  read: (name: string) => rows[name] ?? [""],
});

const webglReader = () => mkReader({ _needWebGL: ["2,8192,16384"] });
const p3Reader = () => mkReader({ _screenColorSpace: ["display-p3"] });
const bothReader = () =>
  mkReader({ _needWebGL: ["2,8192,16384"], _screenColorSpace: ["display-p3"] });

const capableGL = () => {
  const gl: any = {
    VERSION: 1,
    SHADING_LANGUAGE_VERSION: 2,
    VENDOR: 3,
    RENDERER: 4,
    MAX_TEXTURE_SIZE: 5,
    MAX_VIEWPORT_DIMS: 6,
    getExtension: () => null,
  };
  gl.getParameter = (key: number) => {
    switch (key) {
      case gl.VERSION:
        return "WebGL 2.0";
      case gl.SHADING_LANGUAGE_VERSION:
        return "GLSL ES 3.0";
      case gl.VENDOR:
        return "Test vendor";
      case gl.RENDERER:
        return "Test renderer";
      case gl.MAX_TEXTURE_SIZE:
        return 16384;
      case gl.MAX_VIEWPORT_DIMS:
        return [32767, 32767];
      default:
        return null;
    }
  };
  return gl;
};

beforeAll(async () => {
  await loadPhrasesForTests();
});

describe("device capability probes run once per RC session", () => {
  let getContext: jest.SpyInstance;

  beforeEach(() => {
    getContext = jest
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(null);
  });

  afterEach(() => {
    getContext.mockRestore();
  });

  test("WebGL probe is not repeated for a re-evaluation of the same session", () => {
    const rc: any = {};
    getWebGLRequirements(webglReader(), rc);
    const afterFirst = getContext.mock.calls.length;
    expect(afterFirst).toBeGreaterThan(0);

    getWebGLRequirements(webglReader(), rc);

    expect(getContext.mock.calls.length).toBe(afterFirst);
  });

  test("screen color-pipeline probe is not repeated for the same session", () => {
    const rc: any = {};
    getScreenColorPipelineNeeds(p3Reader(), rc);
    const afterFirst = getContext.mock.calls.length;
    expect(afterFirst).toBeGreaterThan(0);

    getScreenColorPipelineNeeds(p3Reader(), rc);

    expect(getContext.mock.calls.length).toBe(afterFirst);
  });

  test("screen-color requirements are re-read without caching a null verdict", () => {
    const rc: any = {};
    const notRequired = getScreenColorPipelineNeeds(mkReader({}), rc);
    expect(notRequired.capabilities).toBeNull();
    expect(getContext).not.toHaveBeenCalled();

    getScreenColorPipelineNeeds(p3Reader(), rc);
    const afterP3 = getContext.mock.calls.length;
    expect(afterP3).toBeGreaterThan(0);

    const noLongerRequired = getScreenColorPipelineNeeds(mkReader({}), rc);
    expect(noLongerRequired.capabilities).toBeNull();
    expect(getContext.mock.calls.length).toBe(afterP3);
  });

  test("a fresh session probes again rather than reusing another session's cache", () => {
    getWebGLRequirements(webglReader(), {} as any);
    const afterFirst = getContext.mock.calls.length;

    getWebGLRequirements(webglReader(), {} as any);

    expect(getContext.mock.calls.length).toBeGreaterThan(afterFirst);
  });

  test("the preview checklist reuses the gate's probe instead of re-measuring", () => {
    // The checklist is the second caller; if it forgets the session cache the
    // participant pays for a second canvas + WebGL context on the preview and
    // report pages.
    const rc: any = {};
    const evaluation = evaluateDeviceRequirements(bothReader(), rc);
    const afterGate = getContext.mock.calls.length;
    expect(afterGate).toBeGreaterThan(0);

    summarizeKnownDeviceFacts(evaluation, "en");

    expect(getContext.mock.calls.length).toBe(afterGate);
  });

  // A WebGL2 context as the float16 probe sees it. `storageError` is what
  // getError reports after drawingBufferStorage; `readBack` is the gray that
  // comes back after the probe draws 0.5 + 1/1024.
  const float16GL = ({
    storageError = 0,
    readBack = 0.5 + 1 / 1024,
    drawingBufferFormat = 0x881a as number | undefined,
  } = {}) => {
    let pending = 0;
    const gl: any = {
      NO_ERROR: 0,
      RGBA16F: 0x881a,
      RGBA: 0x1908,
      FLOAT: 0x1406,
      COLOR_BUFFER_BIT: 0x4000,
      drawingBufferFormat,
      getExtension: () => null,
      getError: () => {
        const error = pending;
        pending = 0;
        return error;
      },
      drawingBufferStorage: jest.fn(() => {
        pending = storageError;
      }),
      clearColor: jest.fn(),
      clear: jest.fn(),
      readPixels: (
        _x: number,
        _y: number,
        _w: number,
        _h: number,
        _format: number,
        _type: number,
        out: Float32Array,
      ) => out.set([readBack, readBack, readBack, 1]),
    };
    return gl;
  };
  const float16Ok = (gl: any) => {
    getContext.mockReturnValue(gl);
    return getScreenColorPipelineNeeds(
      mkReader({ _screenFloat16Bool: ["TRUE"] }),
      {} as any,
    ).float16Ok;
  };

  test("float16 is supported when the storage is granted and holds a sub-8-bit gray", () => {
    const gl = float16GL();
    expect(float16Ok(gl)).toBe(true);
    expect(gl.drawingBufferStorage).toHaveBeenCalledWith(0x881a, 1, 1);
  });

  test("having the float16 function is not enough", () => {
    // The check this replaces passed any context that had the function.
    expect(
      float16Ok({
        drawingBufferStorage: jest.fn(),
        RGBA16F: 1,
        getExtension: () => null,
      }),
    ).toBe(false);
  });

  test("float16 is unsupported when the browser refuses the storage", () => {
    expect(float16Ok(float16GL({ storageError: 0x0500 }))).toBe(false);
  });

  test("float16 is unsupported when the buffer reports another format", () => {
    expect(float16Ok(float16GL({ drawingBufferFormat: 0x8058 }))).toBe(false);
  });

  test("float16 is unsupported when the gray comes back rounded to 8 bits", () => {
    expect(float16Ok(float16GL({ readBack: 128 / 255 }))).toBe(false);
    expect(float16Ok(float16GL({ readBack: 127 / 255 }))).toBe(false);
  });

  test("float16 is accepted from a browser that does not report the buffer format", () => {
    expect(float16Ok(float16GL({ drawingBufferFormat: undefined }))).toBe(true);
  });

  test("float16 support is required only when the table requests it", () => {
    getContext.mockReturnValue(float16GL());
    const supported = getScreenColorPipelineNeeds(
      mkReader({ _screenFloat16Bool: ["TRUE"] }),
      {} as any,
    );
    expect(supported.needsFloat16).toBe(true);
    expect(supported.float16Ok).toBe(true);

    getContext.mockReturnValue(null);
    const unsupported = getScreenColorPipelineNeeds(
      mkReader({ _screenFloat16Bool: ["TRUE"] }),
      {} as any,
    );
    expect(unsupported.needsFloat16).toBe(true);
    expect(unsupported.float16Ok).toBe(false);
  });

  test("cached capabilities do not freeze a changed WebGL requirement", () => {
    getContext.mockReturnValue(capableGL());
    const rc: any = {};
    const passing = getWebGLRequirements(
      mkReader({ _needWebGL: ["1,1,1"] }),
      rc,
    );
    expect(passing.meetsNeed).toBe(true);
    const afterFirst = getContext.mock.calls.length;

    const failing = getWebGLRequirements(
      mkReader({ _needWebGL: ["999,999999,999999"] }),
      rc,
    );

    expect(failing.meetsNeed).toBe(false);
    expect(getContext.mock.calls.length).toBe(afterFirst);
  });

  test("a WebGL parameter-query failure also evaluates as unsupported", () => {
    const gl = capableGL();
    gl.getParameter = () => {
      throw new Error("Context lost during capability query");
    };
    getContext.mockReturnValue(gl);

    const result = getWebGLRequirements(webglReader(), {} as any);

    expect(result.capabilities.supported).toBe(false);
    expect(result.meetsNeed).toBe(false);
    expect(result.unmet).toEqual(["support"]);
  });

  test("a blocked WebGL context throws nowhere and evaluates as unsupported", () => {
    getContext.mockImplementation(() => {
      throw new Error("WebGL blocked by privacy policy");
    });

    const result = getWebGLRequirements(webglReader(), {} as any);

    // Privacy/security hooks may throw from getContext instead of returning
    // null. That is an incompatible device to explain, not a study crash.
    expect(result.capabilities.supported).toBe(false);
    expect(result.meetsNeed).toBe(false);
    expect(result.unmet).toEqual(["support"]);
  });

  test("the cached capability still drives the verdict", () => {
    const rc: any = {};
    const first = getWebGLRequirements(webglReader(), rc);
    const second = getWebGLRequirements(webglReader(), rc);

    expect(second.meetsNeed).toBe(first.meetsNeed);
    expect(second.need).toEqual(first.need);
  });
});

// _needColorManagementBool: the Glossary's ICC test. An image of gray 128
// with a linear-sRGB profile reads back 188 if the browser honors the
// profile and 128 if it ignores it.
describe("ICC color management test", () => {
  const {
    classifyIccReading,
    prepareScreenColorCapabilities,
  } = require("../components/screenColorRequirements");

  test("188 means the profile was honored", () => {
    expect(classifyIccReading([188, 188, 188])).toBe(true);
    expect(classifyIccReading([187, 189, 190])).toBe(true);
  });

  test("128 means the profile was ignored", () => {
    expect(classifyIccReading([128, 128, 128])).toBe(false);
    expect(classifyIccReading([127, 129, 130])).toBe(false);
  });

  test("anything else says nothing about color management", () => {
    // e.g. the noise a browser returns to resist canvas fingerprinting
    expect(classifyIccReading([255, 255, 255])).toBeNull();
    expect(classifyIccReading([188, 128, 188])).toBeNull();
    expect(classifyIccReading([160, 160, 160])).toBeNull();
    expect(classifyIccReading(null)).toBeNull();
    expect(classifyIccReading([188])).toBeNull();
  });

  const cacheWith = (icc: boolean | null) => ({
    _eeScreenColorCapabilities: {
      displayP3Gamut: false,
      canvasP3Supported: false,
      float16Supported: false,
      iccProfileHonoredBool: icc,
      canvasColorConvertedBool: false,
    },
  });

  test("prepare fills in the ICC result on the session's capabilities", async () => {
    const cache = cacheWith(null);
    const capabilities = await prepareScreenColorCapabilities(
      cache,
      async () => true,
    );
    expect(capabilities).toBe(cache._eeScreenColorCapabilities);
    expect(cache._eeScreenColorCapabilities.iccProfileHonoredBool).toBe(true);
  });

  test("prepare does not test again once the answer is known", async () => {
    const probe = jest.fn(async () => true);
    const cache = cacheWith(false);
    await prepareScreenColorCapabilities(cache, probe);
    expect(probe).not.toHaveBeenCalled();
    expect(cache._eeScreenColorCapabilities.iccProfileHonoredBool).toBe(false);
  });

  test("prepare never rejects: a failed test leaves the answer unknown", async () => {
    const cache = cacheWith(null);
    await expect(
      prepareScreenColorCapabilities(cache, async () => {
        throw new Error("decode failed");
      }),
    ).resolves.toBeDefined();
    expect(cache._eeScreenColorCapabilities.iccProfileHonoredBool).toBeNull();
  });
});
