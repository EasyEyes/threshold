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

const mkReader = (rows: Record<string, string[]>): any => ({
  _blockCount: 1,
  read: (name: string) => rows[name] ?? [""],
});

const webglReader = () => mkReader({ _needWebGL: ["2,8192,16384"] });
const p3Reader = () => mkReader({ _screenColorSpace: ["display-p3"] });
const bothReader = () =>
  mkReader({ _needWebGL: ["2,8192,16384"], _screenColorSpace: ["display-p3"] });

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
    getScreenColorPipelineNeeds(bothReader(), rc);
    getWebGLRequirements(bothReader(), rc);
    const afterGate = getContext.mock.calls.length;
    expect(afterGate).toBeGreaterThan(0);

    summarizeKnownDeviceFacts(bothReader(), rc);

    expect(getContext.mock.calls.length).toBe(afterGate);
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
