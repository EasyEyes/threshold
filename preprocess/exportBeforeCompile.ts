/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Export a study BEFORE (or without) compiling it.
 *
 * The regular export (downloadCommonResources in gitlabUtils.ts) packages a
 * successfully compiled experiment from its Pavlovia project. That is useless
 * when the reason for exporting is that compilation fails. This module builds
 * a {name}.raw.source.zip archive directly from the spreadsheet the scientist
 * selects, plus whatever resources it can find, so a study with compiler
 * errors can still be shared, e.g. to file a bug report.
 *
 * The ".raw" marker distinguishes this uncompiled archive from the
 * rigorous {name}.source.zip produced after a successful compile. It needs no
 * special file handling: the compiler recognizes archives by the *.source.zip
 * or older *.export.zip suffix, which a raw archive still matches, so it
 * compiles like any source archive.
 *
 * Exporting must be very tolerant. It never validates: it tolerantly scans
 * every cell of the spreadsheet for values that name a file in the scientist's
 * EasyEyesResources repository, and bundles the matches. Anything it cannot
 * read or fetch is simply skipped — the export is a courier, not a compiler.
 * Whatever is wrong with the study will be caught later, when the export is
 * eventually compiled.
 */

import JSZip from "jszip";
import { saveAs } from "file-saver";
import Papa from "papaparse";
import { read, utils } from "xlsx";
import Swal from "sweetalert2";
import * as sentry from "../components/sentry";

import type { Alert } from "./alerts";
import { resourcesFileTypes, resourcesRepoName } from "./constants";
import {
  getBase64FileDataFromGitLab,
  getTextFileDataFromGitLab,
} from "./fileUtils";
import { getCommonResourcesNames } from "./gitlabUtils";
import { repoBaseNameFromSpreadsheetFileName } from "./repoName";
import {
  isPhraseSpreadsheetFileName,
  isSoundResourceSpreadsheet,
  isSpreadsheetFileName,
  spreadsheetFormatOf,
  spreadsheetFormats,
} from "./spreadsheet/validators";
import { isRtf, readRtf } from "./spreadsheet/rtf";
import type { ResourceListings } from "./resourceCatalog";
import { searchProjectByName } from "./gitlabSearch";
import { GitLabOAuthClient } from "./auth/gitlabOAuthClient";
import { getAuthConfig } from "./auth/config";
import { ensureValidToken } from "./auth/ensureValidToken";
import { redirectToOauth2 } from "./user";
import { parsePhraseFile, type PhraseTable } from "./parsePhraseFile";
import { soundBackgroundResourceRequest } from "../components/soundBackgroundRef";
import { alertValue, alertValues, escapeAlertHtml } from "./alertHtml";

/* -------------------------------- Errors --------------------------------- */
// Download source errors reuse the compiler's Alert shape so Table.js can show
// them in the same list as compiler errors. context === "export" marks their
// provenance for any consumer that needs to distinguish them.

export const NO_SPREADSHEET_TO_EXPORT = (fileNames: string[]): Alert => ({
  name: "No spreadsheet selected",
  message: `Download source packages your experiment spreadsheet, together with every resource it mentions (fonts, forms, texts, sounds, images, code), into one raw.source.zip file that is easy to share. ${
    fileNames.length
      ? `None of the selected files (${alertValues(
          fileNames,
        )}) is an experiment spreadsheet.`
      : "No file was selected."
  }`,
  hint: `Click Select file to download raw source and choose your experiment spreadsheet. Supported formats: ${alertValues(
    spreadsheetFormats.map((format) => `.${format}`),
  )}.`,
  context: "export",
  kind: "error",
  parameters: [],
});

export const UNREADABLE_SPREADSHEET_FOR_EXPORT = (
  fileName: string,
  details: string,
): Alert => ({
  name: "Cannot read spreadsheet",
  message: `EasyEyes cannot read ${alertValue(
    fileName,
  )} as a spreadsheet, so it cannot work out which resources your experiment uses.`,
  hint: `${
    details ? escapeAlertHtml(details) + "<br/>" : ""
  }Try re-saving the file as ${alertValue(".xlsx")} or ${alertValue(
    ".csv",
  )}, then download the source again.`,
  context: "export",
  kind: "error",
  parameters: [],
});

export const EXPORT_FAILED = (fileName: string, details: string): Alert => ({
  name: "Download source failed",
  message: `Something went wrong while downloading the source for ${alertValue(
    fileName,
  )}.${details ? ` ${escapeAlertHtml(details)}` : ""}`,
  hint: "Please try again. If the problem persists, refresh the page, log in again, and retry.",
  context: "export",
  kind: "error",
  parameters: [],
});

/* --------------------------- File classification -------------------------- */

// Spreadsheets whose filename marks them as a resource (mirrors dropzone.ts),
// so that e.g. a dropped "x.gainVTime.xlsx" is bundled as a resource rather
// than mistaken for the experiment table.
const isResourceSpreadsheet = (name: string): boolean =>
  isSoundResourceSpreadsheet(name) || isPhraseSpreadsheetFileName(name);

const isExperimentSpreadsheet = (file: File): boolean =>
  isSpreadsheetFileName(file.name) && !isResourceSpreadsheet(file.name);

/* ------------------------- Tolerant spreadsheet scan ---------------------- */

export const parseSpreadsheetRows = async (file: File): Promise<string[][]> => {
  const papaParse = (input: any): Promise<string[][]> =>
    new Promise((resolve, reject) => {
      Papa.parse(input, {
        skipEmptyLines: true,
        encoding: "UTF-8",
        complete: (results: Papa.ParseResult<any>) =>
          resolve(results.data as string[][]),
        error: (error: any) => reject(error),
      } as any);
    });

  const format = spreadsheetFormatOf(file.name);
  if (format === "xlsx" || format === "numbers" || format === "ods") {
    const data = await file.arrayBuffer();
    const book = read(new Uint8Array(data), { type: "array" });
    const firstSheetName = book.SheetNames[0];
    if (!firstSheetName) throw new Error("The workbook contains no sheets.");
    // Raw export can bundle a study with extra tables for diagnosis.
    // Scan the first table; compilation enforces the single-table rule.
    return papaParse(utils.sheet_to_csv(book.Sheets[firstSheetName]));
  }
  if (format === "rtf") {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!isRtf(bytes)) throw new Error("The file is not an RTF document.");
    const [firstTable] = readRtf(bytes).tables;
    if (!firstTable) throw new Error("The document contains no table.");
    return firstTable;
  }
  return papaParse(file);
};

/**
 * Collect every cell value that might name a resource. No knowledge of
 * parameters is used (the glossary may be exactly what's broken), so commented
 * rows and disabled conditions are included too: over-inclusion only makes the
 * export more complete, never invalid.
 */
/** Add a value (and its comma-separated parts, when it is a list) as tokens. */
const addTokensFor = (tokens: Set<string>, value: string): void => {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return;
  tokens.add(trimmed);
  // Derive the archive from the whole value before splitting: commas are
  // legal within a single filename as well as between list entries.
  const wholeReference = soundBackgroundResourceRequest(trimmed);
  if (wholeReference.archiveFolder)
    tokens.add(wholeReference.archiveFolder.toLowerCase());
  // Some parameters hold comma-separated lists of file names.
  for (const part of trimmed.split(",")) {
    const piece = part.trim();
    if (!piece) continue;
    tokens.add(piece);
    // Explicit archive references also produce a folder token. A bare audio
    // filename names only a loose sound; no same-stem ZIP is inferred.
    const { archiveFolder } = soundBackgroundResourceRequest(piece);
    if (archiveFolder) tokens.add(archiveFolder.toLowerCase());
  }
};

export const collectResourceTokens = (rows: string[][]): Set<string> => {
  const tokens = new Set<string>();
  for (const row of rows) {
    // Skip column A (parameter names); resources are named in value cells.
    for (const cell of row.slice(1)) {
      if (typeof cell !== "string") continue;
      addTokensFor(tokens, cell);
    }
  }
  return tokens;
};

export const isResourceReferenced = (
  tokens: Set<string>,
  resourceFileName: string,
): boolean => {
  const name = resourceFileName.toLowerCase();
  if (tokens.has(name)) return true;
  // Sound and image folders are stored zipped ("noise.zip") but referenced
  // without the extension ("noise") by parameters like maskerSoundFolder.
  return name.endsWith(".zip") && tokens.has(name.slice(0, -".zip".length));
};

/**
 * Tilde values (~key) name no file directly; the phrases spreadsheet maps
 * the key to a per-language filename. Over-include every language's value so
 * the archive is complete whichever language the receiving compile uses.
 */
export const expandTildeTokens = (
  tokens: Set<string>,
  phraseTable: PhraseTable,
  prefix = "~",
): void => {
  for (const token of [...tokens]) {
    if (!token.startsWith(prefix.toLowerCase())) continue;
    const langMap = phraseTable.get(token);
    if (!langMap) continue;
    for (const value of langMap.values()) addTokensFor(tokens, value);
  }
};

/**
 * Tokens the source export matches resources against: raw cell values, plus
 * every language's resolution of each tilde value when a phrase table is
 * available.
 */
export const buildSourceArchiveTokens = (
  rows: string[][],
  phraseTable?: PhraseTable,
): Set<string> => {
  const tokens = collectResourceTokens(rows);
  if (phraseTable) {
    expandTildeTokens(tokens, phraseTable);
    expandTildeTokens(tokens, phraseTable, "Ⓛ");
  }
  return tokens;
};

/** The _languagePhrasesSpreadsheet value (column B), if the table sets one. */
export const findPhrasesSpreadsheetName = (
  rows: string[][],
): string | undefined => {
  for (const row of rows) {
    if ((row[0] ?? "").trim() !== "_languagePhrasesSpreadsheet") continue;
    const name = (row[1] ?? "").trim();
    if (name) return name;
  }
  return undefined;
};

/* --------------------------------- Export --------------------------------- */

/**
 * Build and download {spreadsheetName}.raw.source.zip from the selected files.
 * Returns [] on success, or the export errors to display (never throws).
 */
export const exportStudyBeforeCompiling = async (
  user: any,
  droppedFiles: File[],
): Promise<Alert[]> => {
  // Redirects to OAuth when the session cannot be recovered, like compiling.
  if (!(await ensureValidToken(redirectToOauth2))) return [];

  const files = droppedFiles ?? [];
  const experimentFile = files.find(isExperimentSpreadsheet);
  if (!experimentFile)
    return [NO_SPREADSHEET_TO_EXPORT(files.map((file) => file.name))];

  Swal.fire({
    title: "Downloading ...",
    allowOutsideClick: false,
    allowEscapeKey: false,
    showConfirmButton: false,
    didOpen: () => {
      Swal.showLoading();
    },
  });

  try {
    let rows: string[][];
    try {
      rows = await parseSpreadsheetRows(experimentFile);
    } catch (error: any) {
      return [
        UNREADABLE_SPREADSHEET_FOR_EXPORT(
          experimentFile.name,
          error?.message || String(error),
        ),
      ];
    }
    let tokens: Set<string> = collectResourceTokens(rows);

    const zip = new JSZip();

    // Bundle referenced resources whose listings loaded. Failed listings stay
    // unavailable; they are not treated as authoritative empty folders.
    let resourceNamesByType: ResourceListings | null = null;
    try {
      resourceNamesByType = await getCommonResourcesNames(user);
    } catch (error) {
      console.warn("Download source: could not list EasyEyesResources:", error);
    }

    const client = GitLabOAuthClient.loadFromStorage(
      getAuthConfig().clientId,
      getAuthConfig().redirectUri,
    );
    let resourcesRepoId: number | null = null;
    if (client) {
      try {
        const resourcesRepo = await searchProjectByName(
          user,
          resourcesRepoName,
        );
        if (resourcesRepo) resourcesRepoId = parseInt(resourcesRepo.id);
      } catch (error) {
        console.warn(
          "Download source: could not find EasyEyesResources repo:",
          error,
        );
      }
    }

    if (client && resourcesRepoId !== null) {
      const repoId = resourcesRepoId;

      // Tilde values (~key) resolve to per-language filenames through the
      // phrases spreadsheet. Fetch and parse it so those filenames become
      // tokens too; otherwise the archive would omit the resources they name.
      const phrasesSpreadsheetName = findPhrasesSpreadsheetName(rows);
      if (
        phrasesSpreadsheetName &&
        [...tokens].some((token) => token.startsWith("~"))
      ) {
        try {
          let phraseFile = files.find(
            (file) =>
              file.name.toLowerCase() === phrasesSpreadsheetName.toLowerCase(),
          );
          if (!phraseFile) {
            const base64 = await getBase64FileDataFromGitLab(
              repoId,
              `phrases/${phrasesSpreadsheetName}`,
              client,
            );
            if (
              base64 &&
              base64.trim().indexOf(`{"message":"404 File Not Found"}`) === -1
            )
              phraseFile = new File(
                [Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))],
                phrasesSpreadsheetName,
              );
          }
          if (phraseFile) {
            const { phraseTable } = await parsePhraseFile(phraseFile);
            tokens = buildSourceArchiveTokens(rows, phraseTable);
          }
        } catch (error) {
          console.warn(
            "Download source: could not resolve tilde values via the phrases spreadsheet:",
            error,
          );
        }
      }

      const namedSpreadsheetName = rows
        .find((row) => (row[0] ?? "").trim() === "_phrasesSpreadsheet")?.[1]
        ?.trim();
      if (
        namedSpreadsheetName &&
        [...tokens].some((token) => token.startsWith("ⓝ"))
      ) {
        try {
          let namedFile = files.find(
            (file) =>
              file.name.toLowerCase() === namedSpreadsheetName.toLowerCase(),
          );
          if (!namedFile) {
            const base64 = await getBase64FileDataFromGitLab(
              repoId,
              `phrases/${namedSpreadsheetName}`,
              client,
            );
            if (base64 && !base64.includes(`{"message":"404 File Not Found"}`))
              namedFile = new File(
                [Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))],
                namedSpreadsheetName,
              );
          }
          if (namedFile) {
            const { phraseTable } = await parsePhraseFile(namedFile, "name");
            expandTildeTokens(tokens, phraseTable, "Ⓝ");
            const languageName = findPhrasesSpreadsheetName(rows);
            if (languageName) {
              let languageFile = files.find(
                (file) =>
                  file.name.toLowerCase() === languageName.toLowerCase(),
              );
              if (!languageFile) {
                const base64 = await getBase64FileDataFromGitLab(
                  repoId,
                  `phrases/${languageName}`,
                  client,
                );
                if (
                  base64 &&
                  !base64.includes(`{"message":"404 File Not Found"}`)
                )
                  languageFile = new File(
                    [Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))],
                    languageName,
                  );
              }
              if (languageFile)
                expandTildeTokens(
                  tokens,
                  (await parsePhraseFile(languageFile)).phraseTable,
                  "Ⓛ",
                );
            }
          }
        } catch (error) {
          console.warn(
            "Download source: could not expand named phrases:",
            error,
          );
        }
      }

      await Promise.all(
        resourcesFileTypes.map(async (type) => {
          const listing = resourceNamesByType?.[type];
          const names = listing?.kind === "ready" ? listing.names : [];
          await Promise.all(
            names
              .filter((name) => isResourceReferenced(tokens, name))
              .map(async (name) => {
                try {
                  const path = `${type}/${name}`;
                  const content =
                    type === "texts"
                      ? await getTextFileDataFromGitLab(repoId, path, client)
                      : await getBase64FileDataFromGitLab(repoId, path, client);
                  if (!content) return;
                  if (
                    content
                      .trim()
                      .indexOf(`{"message":"404 File Not Found"}`) !== -1
                  )
                    return;
                  zip.file(name, content, { base64: type !== "texts" });
                } catch (error) {
                  console.warn(
                    `Download source: failed to fetch ${type}/${name}:`,
                    error,
                  );
                }
              }),
          );
        }),
      );
    }

    // The spreadsheet itself, byte-for-byte as selected. Files selected
    // alongside it are bundled verbatim too, and (being added later) win over
    // any same-named copy fetched from the repository.
    zip.file(experimentFile.name, experimentFile);
    for (const extraFile of files)
      if (extraFile !== experimentFile) zip.file(extraFile.name, extraFile);

    const baseName = repoBaseNameFromSpreadsheetFileName(experimentFile.name);
    const zipBlob = await zip.generateAsync({ type: "blob" });
    saveAs(zipBlob, `${baseName}.raw.source.zip`);
    return [];
  } catch (error: any) {
    sentry.captureError(error, "Download source before compiling failed");
    return [
      EXPORT_FAILED(experimentFile.name, error?.message || String(error)),
    ];
  } finally {
    Swal.close();
  }
};
