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

  test("float16 support is required only when the table requests it", () => {
    getContext.mockReturnValue({
      drawingBufferStorage: jest.fn(),
      RGBA16F: 1,
      getExtension: () => null,
    });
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
