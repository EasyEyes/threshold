/**
 * Download raw source for an RTF study: the export must find the resources
 * named in the document's first table, keep the .rtf byte for byte, and
 * produce an archive that compiles.
 *
 * @jest-environment node
 */
jest.mock("sweetalert2", () => ({
  __esModule: true,
  default: { fire: jest.fn(), showLoading: jest.fn(), close: jest.fn() },
}));
jest.mock("file-saver", () => ({ saveAs: jest.fn() }));
jest.mock("../preprocess/auth/ensureValidToken", () => ({
  ensureValidToken: jest.fn().mockResolvedValue(true),
}));
jest.mock("../preprocess/gitlabUtils", () => ({
  ...jest.requireActual("../preprocess/gitlabUtils"),
  getCommonResourcesNames: jest.fn(),
}));
jest.mock("../preprocess/gitlabSearch", () => ({
  ...jest.requireActual("../preprocess/gitlabSearch"),
  searchProjectByName: jest.fn(),
}));
jest.mock("../preprocess/fileUtils", () => ({
  ...jest.requireActual("../preprocess/fileUtils"),
  getBase64FileDataFromGitLab: jest.fn(),
  getTextFileDataFromGitLab: jest.fn(),
}));

import * as fs from "fs";
import * as path from "path";
import JSZip from "jszip";
import { saveAs } from "file-saver";

import { exportStudyBeforeCompiling } from "../preprocess/exportBeforeCompile";
import { getCommonResourcesNames } from "../preprocess/gitlabUtils";
import { searchProjectByName } from "../preprocess/gitlabSearch";
import { getBase64FileDataFromGitLab } from "../preprocess/fileUtils";
import { GitLabOAuthClient } from "../preprocess/auth/gitlabOAuthClient";
import { parseSpreadsheetBytes } from "../preprocess/spreadsheet/spreadsheet";
import { MULTIPLE_TABLES_MESSAGE } from "../preprocess/spreadsheet/validators";
import { compileFromArchive } from "./helpers/sourceArchive";
import { loadGlossaryForTests } from "./helpers/glossary";
import { loadPhrasesForTests } from "./helpers/phrases";

const STUDY = "myStudy.rtf";
const FONT = "FiraSans.ttf";
const fontBytes = fs.readFileSync(
  path.resolve(__dirname, "../examples/fonts", FONT),
);

const studyRows = [
  ["_about", "raw source export of an RTF study", ""],
  ["block", "", "1"],
  ["calibrateDistanceBool", "", "FALSE"],
  ["conditionName", "", "A"],
  ["conditionTrials", "", "1"],
  ["font", "", FONT],
  ["fontCharacterSet", "", "abc"],
  ["fontSource", "", "file"],
  ["targetDurationSec", "", "0.3"],
  ["targetEccentricityXDeg", "", "-10"],
  ["targetEccentricityYDeg", "", "0"],
  ["targetKind", "", "letter"],
  ["targetTask", "", "identify"],
  ["thresholdParameter", "", "spacingDeg"],
];

/** An RTF document holding the tables, separated by a paragraph. */
const rtfOf = (tables: string[][][]): Uint8Array => {
  const row = (cells: string[]) =>
    "\\trowd" +
    cells.map((_, index) => `\\cellx${(index + 1) * 2000}`).join("") +
    cells.map((cell) => `\\pard\\intbl ${cell}\\cell`).join("") +
    "\\row\n";
  const body = tables
    .map((table) => table.map(row).join(""))
    .join("\\pard\\par\n");
  return new TextEncoder().encode(`{\\rtf1\\ansi\n${body}\\pard\\par}`);
};

// Node has Blob and File but not the FileReader JSZip reads a File with.
class NodeFileReader {
  result: ArrayBuffer | null = null;
  error: unknown = null;
  onload: (event: { target: NodeFileReader }) => void = () => {};
  onerror: (event: { target: NodeFileReader }) => void = () => {};
  readAsArrayBuffer(blob: Blob) {
    blob.arrayBuffer().then(
      (result) => {
        this.result = result;
        this.onload({ target: this });
      },
      (error) => {
        this.error = error;
        this.onerror({ target: this });
      },
    );
  }
}

const exportStudy = async (study: Uint8Array) => {
  const errors = await exportStudyBeforeCompiling({ id: 1 }, [
    new File([study], STUDY),
  ]);
  expect(errors).toEqual([]);
  expect(saveAs).toHaveBeenCalledTimes(1);
  const [blob, name] = (saveAs as unknown as jest.Mock).mock.calls[0];
  const zipBuffer = Buffer.from(await (blob as Blob).arrayBuffer());
  return { name, zipBuffer, zip: await JSZip.loadAsync(zipBuffer) };
};

beforeAll(async () => {
  (globalThis as any).FileReader ??= NodeFileReader;
  await loadGlossaryForTests();
  await loadPhrasesForTests();
});

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .spyOn(GitLabOAuthClient, "loadFromStorage")
    .mockReturnValue({} as unknown as GitLabOAuthClient);
  (searchProjectByName as jest.Mock).mockResolvedValue({ id: "7" });
  (getCommonResourcesNames as jest.Mock).mockResolvedValue({
    fonts: { kind: "ready", names: [FONT, "Unused.woff2"] },
  });
  (getBase64FileDataFromGitLab as jest.Mock).mockImplementation(
    async (_repoId: number, filePath: string) =>
      filePath === `fonts/${FONT}` ? fontBytes.toString("base64") : "",
  );
});

it("bundles the font named in an RTF study, keeps the .rtf unchanged, and recompiles", async () => {
  const study = rtfOf([studyRows]);

  const { name, zip, zipBuffer } = await exportStudy(study);

  expect(name).toBe("myStudy.raw.source.zip");
  expect(Object.keys(zip.files).sort()).toEqual([FONT, STUDY]);
  expect(await zip.file(FONT)!.async("nodebuffer")).toEqual(fontBytes);
  expect(
    Buffer.from(study).equals(await zip.file(STUDY)!.async("nodebuffer")),
  ).toBe(true);

  const recompiled = await compileFromArchive(zipBuffer, STUDY);
  expect(recompiled.blockingErrors).toEqual([]);
  expect(recompiled.blockFileCount).toBeGreaterThan(0);
});

it("still exports a two-table RTF study for diagnosis, scanning its first table", async () => {
  const study = rtfOf([studyRows, [["a second table"]]]);

  const { zip } = await exportStudy(study);

  expect(Object.keys(zip.files).sort()).toEqual([FONT, STUDY]);
  const archived = await zip.file(STUDY)!.async("nodebuffer");
  expect(Buffer.from(study).equals(archived)).toBe(true);
  // Compiling the archived study still enforces the single-table rule.
  expect(() => parseSpreadsheetBytes(STUDY, archived)).toThrow(
    MULTIPLE_TABLES_MESSAGE,
  );
});
