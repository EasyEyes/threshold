/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Local (Node) experiment-table compiler, faithful to the web compiler
 * (easyeyes.app/compiler). Parses the table exactly like the web entry point
 * (`preprocessExperimentFile` in preprocess/main.ts) and runs the SAME
 * validation checks, sourcing resources from local subfolders of
 * `resourcesRoot` (fonts/, forms/, texts/, folders/, images/, code/,
 * impulseResponses/, frequencyResponses/, targetSoundLists/, phrases/)
 * instead of the experimenter's EasyEyesResources GitLab repo.
 *
 * Used by `npm run examples` (buildExamples.ts) and by
 * tests/localCompileFidelity.test.ts.
 *
 * Checks that are impossible locally (they depend on the experimenter's
 * account, not on the table) are skipped and reported in
 * `result.skippedChecks`.
 */

import Papa from "papaparse";
import { basename, resolve } from "path";
import { existsSync, readdirSync, readFileSync } from "fs";

import { prepareExperimentFileForThreshold } from "../preprocess/main";
import { SPREADSHEET_REJECTED } from "../preprocess/alerts";
import type { Alert } from "../preprocess/alerts";
import { parseSpreadsheetBytes } from "../preprocess/spreadsheet/spreadsheet";
import { SpreadsheetError } from "../preprocess/spreadsheet/validators";
import type { PhraseSourceIndex } from "../preprocess/phrasePathAnalysis";

import type { GlossaryCompilerAudit } from "../preprocess/glossaryAudit";
import { loadLocalAnalysisIndex } from "./localAnalysisIndex";

export interface LocalCompileOptions {
  /** Optional saved completed audit; validated exactly like the API response. */
  glossaryAudit?: GlossaryCompilerAudit;
  /** Use a build-generated source index for the same validation without browser APIs. */
  phraseAnalysisIndex?: PhraseSourceIndex;
  /** Root holding fonts/, forms/, texts/, … Defaults to this file's dir (examples/). */
  resourcesRoot?: string;
  /** Hook to mutate parsed rows before compiling (e.g. --simulate injection). */
  transformParsedData?: (data: any[]) => any[];
}

export interface LocalCompileResult {
  user: any;
  requestedForms: any;
  requestedFontList: string[];
  requestedTextList: string[];
  requestedFolderList: string[];
  requestedImageList: string[];
  requestedCodeList: string[];
  fileStringList: string[][];
  /** Errors sorted by parameter name, exactly like the web compiler page. */
  blockingErrors: Alert[];
  warnings: Alert[];
  glossaryAuditVersionMismatch: boolean;
  /** Descriptions of web-compiler checks that cannot run locally. */
  skippedChecks: string[];
  requestedImpulseResponseList: string[];
  requestedFrequencyResponseList: string[];
  requestedTargetSoundLists: string[];
  requestedPhraseFile: string;
  tableName: string;
}

/** List file names in a subfolder of resourcesRoot ([] when absent). */
const listDir = (resourcesRoot: string, sub: string): string[] => {
  const dir = resolve(resourcesRoot, sub);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name);
};

const readAsBase64 = (resourcesRoot: string, rel: string): string =>
  readFileSync(resolve(resourcesRoot, rel)).toString("base64");

/** Read all .txt corpus files, mirroring the web compiler's textContents. */
const readTextContents = (resourcesRoot: string): Record<string, string> => {
  const contents: Record<string, string> = {};
  for (const name of listDir(resourcesRoot, "texts")) {
    if (!name.toLowerCase().endsWith(".txt")) continue;
    try {
      contents[name] = readFileSync(resolve(resourcesRoot, "texts", name), {
        encoding: "utf-8",
      }) as string;
    } catch {
      // Unreadable file — same as web's silent skip.
    }
  }
  return contents;
};

/**
 * Local replacements for the web compiler's GitLab file fetchers. Return the
 * exact shapes the shared validators expect ({name, file: base64} etc.).
 */
const makeLocalFetchers = (resourcesRoot: string) => ({
  getImpulseResponseFiles: async (names: string[]) =>
    names.map((name) => ({
      name,
      file: readAsBase64(resourcesRoot, `impulseResponses/${name}`),
    })),

  getFrequencyResponseFiles: async (names: string[]) =>
    names.map((name) => ({
      name,
      file: readAsBase64(resourcesRoot, `frequencyResponses/${name}`),
    })),

  getTargetSoundListFiles: async (names: string[]) =>
    names.map((name) => ({
      name,
      file: readAsBase64(resourcesRoot, `targetSoundLists/${name}`),
    })),

  // Mirrors getRequestedFoldersForStructureCheck (folderStructureCheck.ts):
  // files carry name={name,targetKind}, base64 zip content, and parameter.
  getFolderStructureFiles: async (folderAndTargetKindObjectList: any[]) => {
    const seen = new Set<string>();
    const files: any[] = [];
    const push = (
      folderName: string,
      targetKind: string,
      parameter: string,
    ) => {
      if (!folderName) return;
      const key = `${parameter}:${folderName}:${targetKind}`;
      if (seen.has(key)) return;
      seen.add(key);
      try {
        files.push({
          name: { name: folderName, targetKind },
          file: readAsBase64(resourcesRoot, `folders/${folderName}.zip`),
          targetKind,
          parameter,
        });
      } catch {
        // Unreadable zip — presence check has already run; skip content check.
      }
    };
    for (const item of folderAndTargetKindObjectList) {
      if (item.maskerSoundFolder)
        push(item.maskerSoundFolder, item.targetKind, "maskerSoundFolder");
      push(item.targetSoundFolder, item.targetKind, "targetSoundFolder");
    }
    const { folderStructureCheck } = await import(
      "../preprocess/folderStructureCheck"
    );
    const errors = await folderStructureCheck(files);
    return { errors, files };
  },

  // Mirrors getImageFiles: attaches base64 zip content to each folder object.
  getImageFiles: async (folderNamesObjectList: any[]) =>
    folderNamesObjectList.map((folder: any) => {
      let file: string | undefined;
      try {
        file = readAsBase64(
          resourcesRoot,
          `folders/${folder.targetImageFolder}.zip`,
        );
      } catch {
        file = undefined;
      }
      return { ...folder, file };
    }),
});

/** A table the shared spreadsheet reader refused, reported like the web compiler. */
const rejectedTableResult = (
  tableName: string,
  error: SpreadsheetError,
  skippedChecks: string[],
): LocalCompileResult => ({
  user: {},
  requestedForms: {},
  requestedFontList: [],
  requestedTextList: [],
  requestedFolderList: [],
  requestedImageList: [],
  requestedCodeList: [],
  fileStringList: [],
  blockingErrors: [SPREADSHEET_REJECTED(tableName, error)],
  warnings: [],
  glossaryAuditVersionMismatch: false,
  skippedChecks,
  requestedImpulseResponseList: [],
  requestedFrequencyResponseList: [],
  requestedTargetSoundLists: [],
  requestedPhraseFile: "",
  tableName,
});

export const compileExperimentTableLocally = async (
  tablePath: string,
  options: LocalCompileOptions = {},
): Promise<LocalCompileResult> => {
  const resourcesRoot = options.resourcesRoot ?? __dirname;
  const tableName = basename(tablePath);

  const skippedChecks: string[] = [];
  const easyeyesResources: any = {
    glossaryAudit: options.glossaryAudit,
    phraseAnalysisIndex:
      options.phraseAnalysisIndex ?? loadLocalAnalysisIndex(),
    fonts: listDir(resourcesRoot, "fonts"),
    forms: listDir(resourcesRoot, "forms"),
    texts: listDir(resourcesRoot, "texts"),
    folders: listDir(resourcesRoot, "folders"),
    images: listDir(resourcesRoot, "images"),
    impulseResponses: listDir(resourcesRoot, "impulseResponses"),
    frequencyResponses: listDir(resourcesRoot, "frequencyResponses"),
    targetSoundLists: listDir(resourcesRoot, "targetSoundLists"),
    code: listDir(resourcesRoot, "code"),
    phrases: [] as File[],
    fetchPhraseFromRepo: async (name: string): Promise<File | null> => {
      const phrasePath = resolve(resourcesRoot, "phrases", name);
      if (!existsSync(phrasePath)) return null;
      const buffer = readFileSync(phrasePath);
      return new File([buffer], name);
    },
    textContents: readTextContents(resourcesRoot),
    localFetchers: makeLocalFetchers(resourcesRoot),
    fontDirectory: resolve(resourcesRoot, "fonts"),
    textDirectory: resolve(resourcesRoot, "texts"),
    skippedChecks,
  };

  // Same reader as the web compiler's preprocessExperimentFile.
  let rows: string[][];
  try {
    rows = parseSpreadsheetBytes(
      tableName,
      new Uint8Array(readFileSync(tablePath)),
    ).rows;
  } catch (error) {
    if (!(error instanceof SpreadsheetError)) throw error;
    return rejectedTableResult(tableName, error, skippedChecks);
  }
  const parsed: Papa.ParseResult<any> = {
    data: rows,
    errors: [],
    meta: {} as Papa.ParseMeta,
  };
  if (options.transformParsedData)
    parsed.data = options.transformParsedData(parsed.data);

  return new Promise((resolvePromise) => {
    prepareExperimentFileForThreshold(
      parsed,
      {},
      [],
      easyeyesResources,
      (
        user: any,
        requestedForms: any,
        requestedFontList: string[],
        requestedTextList: string[],
        requestedFolderList: string[],
        requestedImageList: string[],
        requestedCodeList: string[],
        fileStringList: string[][],
        errorList: Alert[],
        requestedImpulseResponseList: string[],
        requestedFrequencyResponseList: string[],
        requestedTargetSoundLists: string[],
        requestedPhraseFile: string,
        compileStatus: { glossaryAuditVersionMismatch: boolean },
      ) => {
        // Same split + sort as the web compiler page (source/Table.js):
        // warnings never block; blocking errors sorted by parameter list,
        // keeping the compiler's emission order among equal parameter lists.
        const blockingErrors = errorList.filter((e: any) => e.kind === "error");
        const warnings = errorList.filter((e: any) => e.kind === "warning");
        blockingErrors.sort((errA: any, errB: any) => {
          const a = (errA.parameters ?? []).join(",");
          const b = (errB.parameters ?? []).join(",");
          return a < b ? -1 : a > b ? 1 : 0;
        });
        resolvePromise({
          user,
          requestedForms,
          requestedFontList,
          requestedTextList,
          requestedFolderList,
          requestedImageList,
          requestedCodeList,
          fileStringList,
          blockingErrors,
          warnings,
          glossaryAuditVersionMismatch:
            compileStatus.glossaryAuditVersionMismatch,
          skippedChecks,
          requestedImpulseResponseList,
          requestedFrequencyResponseList,
          requestedTargetSoundLists,
          requestedPhraseFile,
          tableName,
        });
      },
      "node",
      false,
      tableName,
      true,
    );
  });
};
