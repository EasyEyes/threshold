/**
 * The color needs under their _need* names.
 *
 * Every device-compatibility need is named _need*, so _screenColorSpace is
 * now _needColorSpace and _screenFloat16Bool is now _needColorFloat16Bool,
 * and there is a new need, _needColorManagementBool. An experiment is
 * compiled against the Glossary of its day, which may know only the old
 * names, only the new ones, or both. So everywhere a color need is read, a
 * request under either name counts, and it is reported under the name the
 * experiment used. See NAMES in components/screenColorRequirements.ts.
 *
 * @jest-environment jsdom
 */
import { loadGlossaryForTests } from "./helpers/glossary";
import { loadPhrasesForTests } from "./helpers/phrases";
import { getGlossary } from "../parameters/glossaryRegistry";
import { ExperimentTable } from "../preprocess/experimentTable";
import { TABLE_CHECKS } from "../preprocess/validateExperimentTable";
import {
  COLOR_MANAGEMENT_NAME,
  COLOR_SPACE_NAMES,
  FLOAT16_NAMES,
  readScreenColorNeeds,
} from "../components/screenColorRequirements";
import {
  colorManagementMessage,
  getCompatibilityInfoForScientistPage,
  getScientistCompatibilityRequirements,
} from "../components/compatibilityCheck";
import { summarizeKnownDeviceFacts } from "../components/compatibilityUI";
import { evaluateDeviceRequirements } from "../components/deviceEvaluation";
import {
  DETECTED_COLOR_COLUMNS,
  configureScreenColorPipeline,
  logScreenColorPipelineReport,
} from "../components/screenColorPipeline.js";
import { getColorPipelineConfig } from "../psychojs/src/util/ColorPipeline.js";

const NEW_ENTRIES: Record<string, any> = {
  _needColorSpace: {
    name: "_needColorSpace",
    type: "categorical",
    default: "srgb",
    categories: ["srgb", "display-p3"],
  },
  _needColorFloat16Bool: {
    name: "_needColorFloat16Bool",
    type: "boolean",
    default: "FALSE",
  },
  // On by default, as in the Glossary: every study gets this check.
  _needColorManagementBool: {
    name: "_needColorManagementBool",
    type: "boolean",
    default: "TRUE",
  },
};

/** Run `body` with a Glossary that also knows the new names. */
const withNewNames = (body: () => void) => {
  const glossary = getGlossary() as Record<string, any>;
  const added = Object.keys(NEW_ENTRIES).filter((name) => !(name in glossary));
  for (const name of added) glossary[name] = NEW_ENTRIES[name];
  try {
    body();
  } finally {
    for (const name of added) delete glossary[name];
  }
};

beforeAll(async () => {
  await loadGlossaryForTests();
  await loadPhrasesForTests();
});

describe("the names", () => {
  test("the new name comes first, the old name is still accepted", () => {
    expect(COLOR_SPACE_NAMES).toEqual(["_needColorSpace", "_screenColorSpace"]);
    expect(FLOAT16_NAMES).toEqual([
      "_needColorFloat16Bool",
      "_screenFloat16Bool",
    ]);
    expect(COLOR_MANAGEMENT_NAME).toBe("_needColorManagementBool");
  });
});

describe("readScreenColorNeeds", () => {
  // Like paramReader, throw for a name the Glossary does not know.
  const reader = (rows: Record<string, unknown>) => ({
    read: (name: string) => {
      if (!(name in rows)) throw new Error(`unknown parameter ${name}`);
      return rows[name];
    },
  });

  test("nothing asked: nothing needed, and names default to the new ones", () => {
    expect(readScreenColorNeeds(reader({}))).toEqual({
      needsWideGamut: false,
      needsFloat16: false,
      needsColorManagement: false,
      colorSpaceName: "_needColorSpace",
      float16Name: "_needColorFloat16Bool",
    });
  });

  test("a Glossary that knows only the old names", () => {
    const needs = readScreenColorNeeds(
      reader({
        _screenColorSpace: ["display-p3"],
        _screenFloat16Bool: ["TRUE"],
      }),
    );
    expect(needs.needsWideGamut).toBe(true);
    expect(needs.needsFloat16).toBe(true);
    expect(needs.colorSpaceName).toBe("_screenColorSpace");
    expect(needs.float16Name).toBe("_screenFloat16Bool");
    expect(needs.needsColorManagement).toBe(false);
  });

  test("a Glossary that knows only the new names", () => {
    const needs = readScreenColorNeeds(
      reader({
        _needColorSpace: ["display-p3"],
        _needColorFloat16Bool: [true],
        _needColorManagementBool: ["TRUE"],
      }),
    );
    expect(needs).toEqual({
      needsWideGamut: true,
      needsFloat16: true,
      needsColorManagement: true,
      colorSpaceName: "_needColorSpace",
      float16Name: "_needColorFloat16Bool",
    });
  });

  test("both known: the default of one does not cancel a request under the other", () => {
    const needs = readScreenColorNeeds(
      reader({
        _needColorSpace: ["srgb"],
        _screenColorSpace: ["display-p3"],
        _needColorFloat16Bool: ["FALSE"],
        _screenFloat16Bool: ["TRUE"],
      }),
    );
    expect(needs.needsWideGamut).toBe(true);
    expect(needs.needsFloat16).toBe(true);
    expect(needs.colorSpaceName).toBe("_screenColorSpace");
    expect(needs.float16Name).toBe("_screenFloat16Bool");
  });
});

describe("the compiler's float16 checks", () => {
  const check = (name: string) => TABLE_CHECKS.find((c) => c.name === name)!;
  const dither = (rows: string[][]) =>
    check("checkScreenDitherRequiresFloat16")(
      new ExperimentTable([
        ["_screenDitherBool", "TRUE"],
        ...rows,
        ["block", "", "1"],
        ["conditionName", "", "A"],
      ]),
    );
  const precision = (rows: string[][]) =>
    check("checkScreenMeasurePrecisionRequiresFloat16")(
      new ExperimentTable([
        ["_screenMeasurePrecision", "test1Digit"],
        ...rows,
        ["block", "", "1"],
        ["conditionName", "", "A"],
      ]),
    );

  test("the new name satisfies both checks", () => {
    withNewNames(() => {
      expect(dither([["_needColorFloat16Bool", "TRUE"]])).toEqual([]);
      expect(precision([["_needColorFloat16Bool", "TRUE"]])).toEqual([]);
    });
  });

  test("the old name still satisfies both checks, while the Glossary has it", () => {
    // The compiler follows the Glossary: once the old name is deleted
    // there, a table that uses it is refused as unrecognized.
    if (!("_screenFloat16Bool" in getGlossary())) return;
    withNewNames(() => {
      expect(dither([["_screenFloat16Bool", "TRUE"]])).toEqual([]);
      expect(precision([["_screenFloat16Bool", "TRUE"]])).toEqual([]);
    });
  });

  test("the error names the new parameter when the Glossary knows it", () => {
    withNewNames(() => {
      const [error] = dither([]);
      expect(error.name).toBe(
        "_screenDitherBool=TRUE requires _needColorFloat16Bool=TRUE",
      );
      expect(error.parameters).toEqual([
        "_screenDitherBool",
        "_needColorFloat16Bool",
      ]);
      expect(error.hint).toMatch(/_needColorFloat16Bool/);
      expect(precision([])[0].name).toBe(
        "_screenMeasurePrecision test requires _needColorFloat16Bool=TRUE",
      );
    });
  });

  test("the error names the old parameter when that is all the Glossary knows", () => {
    // Only meaningful while the Glossary under test lacks the new name.
    if ("_needColorFloat16Bool" in getGlossary()) return;
    expect(dither([])[0].name).toBe(
      "_screenDitherBool=TRUE requires _screenFloat16Bool=TRUE",
    );
  });
});

describe("the scientist-page statement", () => {
  const parsed = (rows: string[][]) => ({ data: rows });
  const statement = (rows: string[][]) =>
    getScientistCompatibilityRequirements(
      "en",
      getCompatibilityInfoForScientistPage(parsed(rows)),
    ).compatibilityRequirements[0];

  test("declares the needs under their new names", () => {
    const text = statement([
      ["_needColorSpace", "display-p3"],
      ["_needColorFloat16Bool", "TRUE"],
      ["_needColorManagementBool", "TRUE"],
    ]);
    expect(text).toContain("wide-gamut (Display-P3) display");
    expect(text).toContain("high-precision (float16) color");
    expect(text).toContain("a browser with color management");
  });

  test("still declares the needs under their old names", () => {
    const text = statement([
      ["_needColorManagementBool", "FALSE"],
      ["_screenColorSpace", "display-p3"],
      ["_screenFloat16Bool", "TRUE"],
    ]);
    expect(text).toContain("wide-gamut (Display-P3) display");
    expect(text).toContain("high-precision (float16) color");
    expect(text).not.toContain("color management");
  });

  test("a later default row does not cancel an earlier request", () => {
    const text = statement([
      ["_screenColorSpace", "display-p3"],
      ["_needColorSpace", "srgb"],
      ["_screenFloat16Bool", "TRUE"],
      ["_needColorFloat16Bool", "FALSE"],
    ]);
    expect(text).toContain("wide-gamut (Display-P3) display");
    expect(text).toContain("high-precision (float16) color");
  });

  test("declares color management by default once the Glossary has it", () => {
    // Prolific wants every Device Compatibility check announced in the
    // study's description, and this one is on by default.
    withNewNames(() => {
      expect(statement([])).toContain("a browser with color management");
      expect(statement([["_needColorManagementBool", "FALSE"]])).not.toContain(
        "color management",
      );
    });
  });

  test("says nothing about color when no color need is set", () => {
    // (Color management is on by default, so it is turned off here.)
    const text = statement([["_needColorManagementBool", "FALSE"]]);
    expect(text).not.toMatch(/Display-P3|float16|color management/);
  });
});

describe("the running experiment's pipeline settings", () => {
  const paramReader = (rows: Record<string, string>) => ({
    read: (name: string) => [rows[name] ?? getGlossary()[name]?.default ?? ""],
  });
  const configured = (rows: Record<string, string>) => {
    configureScreenColorPipeline(paramReader(rows));
    const { colorSpace, float16Bool } = getColorPipelineConfig();
    return { colorSpace, float16Bool };
  };

  test("the new names switch the pipeline on", () => {
    withNewNames(() => {
      expect(
        configured({
          _needColorSpace: "display-p3",
          _needColorFloat16Bool: "TRUE",
        }),
      ).toEqual({ colorSpace: "display-p3", float16Bool: true });
    });
  });

  test("the old names still switch it on, beside the new names' defaults", () => {
    withNewNames(() => {
      expect(
        configured({
          _screenColorSpace: "display-p3",
          _screenFloat16Bool: "TRUE",
        }),
      ).toEqual({ colorSpace: "display-p3", float16Bool: true });
    });
  });

  test("the old names work with a Glossary that lacks the new ones", () => {
    if ("_needColorFloat16Bool" in getGlossary()) return;
    expect(
      configured({
        _screenColorSpace: "display-p3",
        _screenFloat16Bool: "TRUE",
      }),
    ).toEqual({ colorSpace: "display-p3", float16Bool: true });
  });

  test("off by default", () => {
    withNewNames(() => {
      expect(configured({})).toEqual({
        colorSpace: "srgb",
        float16Bool: false,
      });
    });
  });
});

describe("what each computer can do, as results columns", () => {
  // The scientist reads the Sessions table, one column per fact; a JSON
  // report in one cell does not show there.
  const capabilities = {
    displayP3Gamut: false,
    canvasP3Supported: true,
    float16Supported: true,
    iccProfileHonoredBool: true,
    canvasColorConvertedBool: false,
  };
  const record = (cached: unknown) => {
    const addData = jest.fn();
    logScreenColorPipelineReport({ experiment: { addData } }, {
      _eeScreenColorCapabilities: cached,
    } as any);
    return Object.fromEntries(addData.mock.calls);
  };

  test("three TRUE/FALSE columns, under the names Denis specified", () => {
    const row = record(capabilities);
    // The ICC test, which _needColorManagementBool requires.
    expect(row.supportsICCInputBool).toBe(true);
    expect(row.supportsFloat16RenderingBool).toBe(true);
    // The browser accepts a P3 canvas, but the screen cannot show P3.
    expect(row.supportsP3Bool).toBe(false);
    expect(Object.keys(DETECTED_COLOR_COLUMNS)).toEqual([
      "supportsICCInputBool",
      "supportsFloat16RenderingBool",
      "supportsP3Bool",
    ]);
  });

  test("supportsP3Bool is TRUE only when both the screen and the browser do P3", () => {
    const p3 = (displayP3Gamut: boolean, canvasP3Supported: boolean) =>
      record({ ...capabilities, displayP3Gamut, canvasP3Supported })
        .supportsP3Bool;
    expect(p3(true, true)).toBe(true);
    expect(p3(true, false)).toBe(false);
    expect(p3(false, true)).toBe(false);
    expect(p3(false, false)).toBe(false);
  });

  test("the finer detail stays in the JSON report", () => {
    const row = record(capabilities);
    expect(JSON.parse(row.screenColorPipeline).detected).toEqual(capabilities);
    // No column of its own for the halves of P3 or the canvas conversion.
    expect(
      Object.keys(row).filter((name) => /^screenColor.+Bool$/.test(name)),
    ).toEqual([]);
  });

  test("no color-management value when the test could not tell", () => {
    const row = record({ ...capabilities, iccProfileHonoredBool: null });
    expect("supportsICCInputBool" in row).toBe(false);
    expect(row.supportsFloat16RenderingBool).toBe(true);
  });
});

describe("what the participant sees for _needColorManagementBool", () => {
  const webgl = () => ({
    supported: true,
    version: 2,
    textureSize: 16384,
    portSize: 32767,
    webgpuAPI: false,
  });
  const reader = (rows: Record<string, unknown[]>): any => ({
    _blockCount: 1,
    read: (name: string) => rows[name] ?? [""],
  });
  // A fresh session each time: the capabilities are cached on it.
  const mkRc = (): any => ({
    language: { value: "en" },
    browser: { value: "Firefox" },
    browserVersion: { value: "137.0" },
    systemFamily: { value: "Mac" },
    concurrency: { value: 8 },
  });
  const facts = (icc: boolean | null, rows: Record<string, unknown[]> = {}) => {
    const evaluation = evaluateDeviceRequirements(
      reader({ _needColorManagementBool: ["TRUE"], ...rows }),
      mkRc(),
      {
        getScreenColorCapabilities: () => ({
          displayP3Gamut: false,
          canvasP3Supported: false,
          float16Supported: false,
          iccProfileHonoredBool: icc,
          canvasColorConvertedBool: false,
        }),
        getWebGLCapabilities: webgl,
      },
    );
    return {
      evaluation,
      row: (summarizeKnownDeviceFacts(evaluation, "en") as any[]).find(
        (fact) => fact.labelKey === "EE_screenColorManagement",
      ),
    };
  };

  test("a ✓ row when the browser honors ICC profiles", () => {
    const { row, evaluation } = facts(true);
    expect(row.ok).toBe(true);
    expect(evaluation.unmetNeeds).not.toContain("_needColorManagementBool");
  });

  test("a ✗ row, and rejection, when it ignores them", () => {
    const { row, evaluation } = facts(false);
    expect(row.ok).toBe(false);
    expect(evaluation.unmetNeeds).toContain("_needColorManagementBool");
  });

  test("no row when the test could not tell", () => {
    const { row, evaluation } = facts(null);
    expect(row).toBeUndefined();
    expect(evaluation.unmetNeeds).not.toContain("_needColorManagementBool");
  });

  test("no row when the scientist turns the need off", () => {
    expect(
      facts(false, { _needColorManagementBool: ["FALSE"] }).row,
    ).toBeUndefined();
  });

  test("the rejection message names the browser, its integer version, and the OS", () => {
    const phrase =
      "Unavailable in your browser ([[BB]] [[VV]] on [[OS]]). Try **Google Chrome**.";
    expect(
      colorManagementMessage(
        phrase,
        { rawName: "Firefox", rawVersion: "137.0", majorVersion: 137 },
        "Mac",
      ),
    ).toBe(
      "Unavailable in your browser (Firefox 137 on macOS). Try **Google Chrome**.",
    );
    expect(
      colorManagementMessage(
        phrase,
        { rawName: "Edge", majorVersion: 140 },
        "Windows",
      ),
    ).toContain("(Edge 140 on Windows)");
    // The detector's other name for a Mac, as real Chrome reports it.
    expect(
      colorManagementMessage(
        phrase,
        { rawName: "Chrome", majorVersion: 158 },
        "OS X",
      ),
    ).toContain("(Chrome 158 on macOS)");
  });

  test("the message leaves no placeholder behind, even with nothing known", () => {
    expect(colorManagementMessage(null, undefined, undefined)).not.toMatch(
      /\[\[/,
    );
    expect(
      colorManagementMessage(
        null,
        { rawName: "Chrome", majorVersion: 158 },
        "Mac",
      ),
    ).toContain("(Chrome 158 on macOS)");
  });
});
