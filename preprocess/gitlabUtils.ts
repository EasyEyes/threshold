/* eslint-disable @typescript-eslint/ban-ts-comment */

import { Buffer } from "buffer";
import JSZip from "jszip";
import { saveAs } from "file-saver";
import Swal from "sweetalert2";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import * as sentry from "../components/sentry";
import { isAuthenticationError } from "./auth/errorHandler";

import {
  acceptableExtensions,
  acceptableResourcesExtensionsOfTextDataType,
  resourcesFileTypes,
  resourcesRepoName,
  ThresholdRepoFiles,
  userRepoFiles,
} from "./constants";
import { _loadDir, _loadFiles } from "./files";
import {
  assetUsesBase64,
  encodeGitlabFilePath,
  getAssetFileContent,
  getAssetFileContentBase64,
  getBase64Data,
  getBase64FileDataFromGitLab,
  getFileExtension,
  getFileTextData,
  getTextFileDataFromGitLab,
  readXLSXFile,
} from "./fileUtils";
import { compatibilityRequirements, typekit } from "./global";
import { durations } from "./getDuration";
import {
  convertLanguageToLanguageCode,
  getCompatibilityRequirements,
} from "../components/compatibilityCheck";
import { getGlossary } from "../parameters/glossaryRegistry";
import { getAuthConfig } from "./auth/config";
import { GitLabOAuthClient } from "./auth/gitlabOAuthClient";
import { flattenZipEntries, FlattenedZipEntry } from "./zipUtils";
import {
  earliestSessionDate,
  parseSessionDate,
  sessionDateToZipDate,
} from "./sessionDate";
import { generateResultsZip } from "./resultsZip";
import { fetchAllPages } from "./fetchAllPages";
import {
  readyResourceListings,
  type ResourceListings,
  type ResourceType,
} from "./resourceCatalog";
import { wait, getRetryDelayMs } from "./retry";
import { markCompilePhase } from "./compileTiming";
import { optimizationOn } from "./compileMode";
import { stampExperimentIndexHtml } from "./experimentVersion";
import {
  fetchCompilerDeploy,
  gatherHostedRuntimeActions,
  resolveHostedRuntime,
} from "./hostedRuntime";
import { searchProjectByName, searchProjectsByName } from "./gitlabSearch";
import {
  IllegalRepoNameError,
  assertValidRepoBaseName,
  versionedRepoName,
} from "./repoName";
import { extractWorkbookFormatting, rebuildStyledWorkbook } from "./xlsxExport";
import {
  createProlificExperimentUrl,
  createProlificStudyConfig,
  PROLIFIC_STUDY_CONFIG_PATH,
} from "../../source/components/prolificStudyConfig";

const MAX_RETRIES = 10;
const SOURCE_FORMATTING_PATH = ".easyeyes/workbook-formatting.json";

// Upload phases go to Sentry as before, and onto the compile timing table.
const recordUploadPhase = (
  context: any,
  phase: string,
  details: Record<string, unknown> = {},
) => {
  const elapsedMs = markCompilePhase(phase);
  sentry.recordCompilerPhase(
    context,
    phase,
    elapsedMs === null ? details : { elapsedMs, ...details },
  );
};
/**
 * Rerun an async operation until a validation fn fulfills:
 * 1. Attempts the main operation
 * 2. Validates the result via test function
 * 3. If validation fails, retries up to maxRetries times
 * 4. Optionally adds delay between retries
 * @param attempt - The async function to retry, representing the main operation
 * @param test - A predicate function that validates the result of the attempt.
 *              e.g. checking an API response status
 * @param maxRetries - Maximum number of retry attempts before failing (default: 5)
 * @param withDelay - Whether to add a delay between retry attempts (default: true)
 * @returns The result of the successful attempt
 * @throws The last error encountered if all retries fail
 *
 * @example
 * // Retry creating a resource and verify it exists
 * await retryWithCondition(
 *   () => createResource(),
 *   async (result) => {
 *     const exists = await checkResourceExists(result.id);
 *     if (!exists) throw new Error('Resource not found');
 *   }
 * );
 */
/**
 * Deterministic upload failure: a resource the experiment needs is absent
 * from the source archive or the EasyEyesResources repository. Shown to the
 * scientist verbatim, and never retried (retrying cannot conjure the file).
 */
class MissingResourcesError extends Error {
  readonly userMessage: string;

  constructor(
    missing: string[],
    source: "archive" | "EasyEyesResources repository",
  ) {
    const one = missing.length === 1;
    super(
      `The ${source} is missing ${
        one
          ? "a resource the experiment needs"
          : "resources the experiment needs"
      }: ${missing.join(
        ", ",
      )}. Re-export the source archive from a complete set of resources, or add ${
        one ? "this file" : "these files"
      } and try again.`,
    );
    this.name = "MissingResourcesError";
    this.userMessage = this.message;
  }
}

const retryWithCondition = async (
  attempt: () => Promise<any>,
  test: (x: any) => Promise<any>,
  maxRetries = 5,
  withDelay = true,
) => {
  let lastError: any;
  for (let i = 0; i < maxRetries; i++) {
    try {
      const result = await attempt();
      await test(result);
      return result; // SUCCESS: return immediately, no delay
    } catch (error) {
      lastError = error;
      // Deterministic failures cannot succeed on retry — fail fast.
      if (error instanceof MissingResourcesError) throw error;
      if (i === maxRetries - 1) {
        throw error; // Final retry exhausted
      }
      // Wait before NEXT retry
      if (withDelay) await wait(getRetryDelayMs(i));
    }
  }
  throw lastError;
};

export const DEFAULT_EXPERIMENT_LANGUAGE = "en";

export type UserExperimentDefaults = {
  pavloviaPreferRunningModeBool: boolean;
  _pavloviaNewStudyBool: boolean;
  _stepperBool: boolean;
  _language: string;
};

export const EMPTY_USER_EXPERIMENT_DEFAULTS: UserExperimentDefaults = {
  pavloviaPreferRunningModeBool: true,
  _pavloviaNewStudyBool: true,
  _stepperBool: true,
  _language: DEFAULT_EXPERIMENT_LANGUAGE,
};

export class User {
  public username = "";
  public name = "";
  public id = "";
  public avatar_url = "";

  private _projectListLoaded = false;
  public projectList: Promise<any[]> = Promise.resolve([]);
  public totalProjectPages = 1;

  public currentExperiment: {
    participantRecruitmentServiceName: string;
    participantRecruitmentServiceUrl: string;
    participantRecruitmentServiceCode: string;
    experimentUrl: string;
    pavloviaOfferPilotingOptionBool: boolean;
    pavloviaPreferRunningModeBool: boolean;
    prolificWorkspaceModeBool: boolean;
    prolificWorkspaceProjectId: string;
    _pavloviaNewStudyBool: boolean;
    _stepperBool: boolean;
    _language: string;
    _phrasesColumnName?: string;
    languageDirection: string;
  };

  constructor(
    public accessToken: string,
    defaults: UserExperimentDefaults,
  ) {
    this.accessToken = accessToken;
    this.currentExperiment = {
      participantRecruitmentServiceName: "",
      participantRecruitmentServiceUrl: "",
      participantRecruitmentServiceCode: "",
      experimentUrl: "",
      pavloviaOfferPilotingOptionBool: false,
      pavloviaPreferRunningModeBool: defaults.pavloviaPreferRunningModeBool,
      prolificWorkspaceModeBool: false,
      prolificWorkspaceProjectId: "",
      _pavloviaNewStudyBool: defaults._pavloviaNewStudyBool,
      _stepperBool: defaults._stepperBool,
      _language: defaults._language,
      languageDirection: "ltr",
    };
  }

  async initUserDetails(): Promise<void> {
    const initClient = GitLabOAuthClient.loadFromStorage(
      getAuthConfig().clientId,
      getAuthConfig().redirectUri,
    );
    if (!initClient) throw new Error("Not authenticated");
    this.accessToken = initClient.getAccessToken();
    try {
      const response = await initClient.apiRequest("/user");
      const responseBody = await response.json();

      this.username = responseBody.username;
      this.name = responseBody.name;
      this.id = responseBody.id;
      this.avatar_url = responseBody.avatar_url;
    } catch (error) {
      console.error("Error loading user details:", error);
      throw error;
    }
  }

  async initProjectList(forceRefresh = false): Promise<void> {
    if (!this._projectListLoaded || forceRefresh) {
      this._projectListLoaded = true;
      const existingList: any[] = forceRefresh
        ? await this.projectList.catch(() => [])
        : [];
      this.projectList = getAllProjects(this, existingList);
    }
  }
}

export const createUser = (accessToken: string): User => {
  // The glossary is fetched lazily on file-select, so it isn't loaded yet at
  // login when createUser runs. These four defaults are platform-stable and
  // already match the glossary defaults, so we use the shared constant (as
  // copyUser does) rather than reading the not-yet-loaded glossary.
  return new User(accessToken, EMPTY_USER_EXPERIMENT_DEFAULTS);
};

export const copyUser = (user: User): User => {
  const newUser = new User(user.accessToken, EMPTY_USER_EXPERIMENT_DEFAULTS);
  newUser.username = user.username;
  newUser.name = user.name;
  newUser.id = user.id;
  newUser.avatar_url = user.avatar_url;
  newUser.projectList = user.projectList;
  newUser.totalProjectPages = user.totalProjectPages;
  newUser.currentExperiment = JSON.parse(
    JSON.stringify(user.currentExperiment),
  );
  return newUser;
};

// https://docs.gitlab.com/ee/api/commits.html#create-a-commit-with-multiple-files-and-actions
export interface ICommitAction {
  action: "create" | "delete" | "move" | "update" | "chmod";
  file_path: string;
  content?: string;
  previous_path?: string;
  encoding?: "text" | "base64";
  last_commit_id?: string;
  execute_filemode?: boolean;
}

/* -------------------------------------------------------------------------- */

/**
 * Fetch page 1 of the user's Pavlovia project list and store the total page
 * count on `user.totalProjectPages`. Remaining pages are loaded on demand by
 * the lazy-loading layer.
 *
 * Routes through GitLabOAuthClient.apiRequest so an expired token is refreshed
 * before the request and retried once on 401.
 */
export const getAllProjects = async (
  user: User,
  _oldProjectList: any[] = [],
) => {
  const config = getAuthConfig();
  const client = GitLabOAuthClient.loadFromStorage(
    config.clientId,
    config.redirectUri,
  );
  if (!client) {
    throw new Error("AUTH_TOKEN_INVALID");
  }

  const response = await client.apiRequest(
    `/users/${user.id}/projects?per_page=100`,
  );

  // Sync the (possibly refreshed) token back onto the User so other call
  // sites that still read user.accessToken directly get a fresh value.
  user.accessToken = client.getAccessToken();

  const pageCountHeader = response.headers.get("x-total-pages");
  user.totalProjectPages = pageCountHeader ? parseInt(pageCountHeader) : 1;

  const projects = await response.json();
  return projects.filter((p: any) => p && p.hasOwnProperty("id"));
};

/**
 * Fetch a specific page of the user's Pavlovia project list on demand.
 * Used by the lazy-loading layer after page 1 is already shown.
 */
export const getProjectsPage = async (
  user: User,
  page: number,
): Promise<any[]> => {
  const config = getAuthConfig();
  const client = GitLabOAuthClient.loadFromStorage(
    config.clientId,
    config.redirectUri,
  );
  if (!client) {
    throw new Error("AUTH_TOKEN_INVALID");
  }

  const response = await client.apiRequest(
    `/users/${user.id}/projects?per_page=100&page=${page}`,
  );

  user.accessToken = client.getAccessToken();

  const projects = await response.json();
  return projects.filter((p: any) => p && p.hasOwnProperty("id"));
};

/* -------------------------------------------------------------------------- */

/**
 * creates a new project with given project name on Gitlab
 * @param repoName new project or repository name
 * @param gitlabUser project will be created on behalf of this userFont
 * @returns API response
 */
export const createEmptyRepo = async (
  repoName: string,
  user: User,
): Promise<any> => {
  const createRepoClient = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (!createRepoClient) throw new Error("Not authenticated");
  user.accessToken = createRepoClient.getAccessToken();
  const response = await createRepoClient.apiRequest(`/projects`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: repoName, path: repoName }),
    expectedStatuses: [400],
  });

  if (response.status === 400) {
    const errorData = await response.json().catch(() => ({}));
    const asStringArray = (value: unknown): string[] =>
      Array.isArray(value)
        ? value.map(String)
        : value != null && value !== ""
        ? [String(value)]
        : [];
    const nameErrors = asStringArray(errorData?.message?.name);
    const pathErrors = asStringArray(errorData?.message?.path);
    if (
      nameErrors.some((e) => String(e).includes("already been taken")) ||
      pathErrors.some((e) => String(e).includes("already been taken"))
    ) {
      throw new NameConflictError(repoName);
    }
    const formatErrors = [...nameErrors, ...pathErrors]
      .map(String)
      .filter(Boolean);
    if (formatErrors.length) {
      throw new IllegalRepoNameError(repoName, formatErrors.join(" "));
    }
    throw new Error(
      `Failed to create repository: 400. ${JSON.stringify(errorData)}`,
    );
  }

  const newRepoData = await response.json();

  if (!newRepoData.id) {
    throw new Error("Repository created but no ID returned");
  }

  return newRepoData;
};

/**
 * The project search setRepoName needs for `name`. Read-only, so it may be
 * started early (e.g. while the spreadsheet is still being validated) and
 * handed to setRepoName. The name is used as given; it is not rewritten.
 */
export const searchRepoNameMatches = (
  user: User,
  name: string,
): Promise<any[]> => searchProjectsByName(user, name);

export const setRepoName = async (
  user: User,
  name: string,
  matchesPromise?: Promise<any[]>,
): Promise<string> => {
  const baseName = assertValidRepoBaseName(name);
  const matches = await (matchesPromise ??
    searchProjectsByName(user, baseName));
  return versionedRepoName(
    baseName,
    matches,
    !!user.currentExperiment._pavloviaNewStudyBool,
  );
};

/* -------------------------------------------------------------------------- */

export interface Repository {
  id: string;
}

/**
 * List the EasyEyesResources tree once and group direct files by repository
 * folder. A ready empty list is authoritative; any ordinary whole-tree or JSON
 * failure marks every type failed, never empty. Pagination is bounded-parallel.
 */
export const getCommonResourcesNames = async (
  user: User,
  options: { signal?: AbortSignal } = {},
): Promise<ResourceListings> => {
  const easyEyesResourcesRepo = await searchProjectByName(
    user,
    resourcesRepoName,
  );

  if (!easyEyesResourcesRepo) return readyResourceListings();

  const client = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (!client) throw new Error("AUTH_TOKEN_INVALID");

  try {
    const responses = await fetchAllPages(
      `/projects/${easyEyesResourcesRepo.id}/repository/tree/?recursive=true`,
      client,
      {
        parallel: true,
        maxConcurrent: 4,
        ...(options.signal ? { signal: options.signal } : {}),
      },
    );
    const allData = await Promise.all(
      responses.map((res: Response) => res.json()),
    );
    const namesByType: Partial<Record<ResourceType, string[]>> = {};
    for (const type of resourcesFileTypes) namesByType[type] = [];

    for (const entry of allData.flat()) {
      if (
        entry?.type !== "blob" ||
        typeof entry.name !== "string" ||
        typeof entry.path !== "string"
      )
        continue;
      const segments = entry.path.split("/");
      // The former per-type, non-recursive listings included direct children,
      // not directories or files nested below them.
      if (segments.length !== 2) continue;
      const type = segments[0] as ResourceType;
      if (resourcesFileTypes.includes(type))
        namesByType[type]!.push(entry.name);
    }
    return readyResourceListings(namesByType);
  } catch (error) {
    if (options.signal?.aborted) throw options.signal.reason ?? error;
    if (isAuthenticationError(error)) throw error;
    const apiError = error as {
      status?: number;
      responseMessage?: string;
    };
    if (
      apiError?.status === 404 &&
      apiError.responseMessage === "404 Tree Not Found"
    ) {
      return readyResourceListings();
    }
    sentry.captureError(
      error,
      "getCommonResourcesNames recursive tree fetch failed",
      {
        type: "recursive-tree",
        status: apiError?.status,
        responseMessage: apiError?.responseMessage,
      },
    );
    return Object.fromEntries(
      resourcesFileTypes.map((type) => [type, { kind: "failed", error }]),
    ) as ResourceListings;
  }
};

export const downloadCommonResources = async (
  user: User,
  projectRepoId: string,
  experimentFileName: string,
): Promise<void> => {
  const originalFileName = await getOriginalFileNameForProject(
    user,
    experimentFileName,
  );

  const zip = new JSZip();

  await Swal.fire({
    title: "Downloading ...",
    allowOutsideClick: false,
    allowEscapeKey: false,
    didOpen: async () => {
      Swal.showLoading();

      if (!originalFileName) {
        Swal.close();
        Swal.fire({
          icon: "error",
          title: `No data`,
          text: `The experiment file is not stored in pavlovia.`,
          confirmButtonColor: "#666",
        });
        return;
      }

      try {
        const dlInnerClient = GitLabOAuthClient.loadFromStorage(
          getAuthConfig().clientId,
          getAuthConfig().redirectUri,
        );
        if (dlInnerClient) {
          await dlInnerClient.ensureValidToken();
          user.accessToken = dlInnerClient.getAccessToken();
        }
        if (!dlInnerClient) throw new Error("Not authenticated");
        if (originalFileName.includes(".csv")) {
          const csvContent: string = await getBase64FileDataFromGitLab(
            parseInt(projectRepoId),
            originalFileName,
            dlInnerClient,
          );
          zip.file(originalFileName, csvContent, { base64: true });
        }

        if (originalFileName.includes(".xlsx")) {
          const xlsxContent = await getTextFileDataFromGitLab(
            parseInt(projectRepoId),
            originalFileName,
            dlInnerClient,
          );
          const sheetData = JSON.parse(xlsxContent);
          const worksheet = XLSX.utils.aoa_to_sheet(sheetData);
          let blob: string | undefined;

          try {
            const workbookFormatting = await getTextFileDataFromGitLab(
              parseInt(projectRepoId),
              encodeGitlabFilePath(SOURCE_FORMATTING_PATH),
              dlInnerClient,
            );
            if (workbookFormatting) {
              blob = await rebuildStyledWorkbook(
                xlsxContent,
                workbookFormatting,
              );
            }
          } catch (error) {
            // Projects compiled before source-workbook metadata was introduced
            // retain the previous data-only export behavior.
            console.warn(
              "Could not restore source XLSX formatting; downloading source with values only.",
              error,
            );
          }

          const exportBlob =
            blob ??
            XLSX.write(
              { Sheets: { Sheet1: worksheet }, SheetNames: ["Sheet1"] },
              { bookType: "xlsx", type: "base64" },
            );
          zip.file(originalFileName, exportBlob, { base64: true });
        }

        const dlClient = GitLabOAuthClient.loadFromStorage(
          getAuthConfig().clientId,
          getAuthConfig().redirectUri,
        );
        if (!dlClient) throw new Error("Not authenticated");

        // Phrase files are authoritative in EasyEyesResources (translations are
        // written there directly and may not have been re-compiled into the
        // experiment project yet). Look up the repo ID once here.
        let easyEyesResourcesRepoId: number | null = null;
        try {
          const resourcesRepo = await searchProjectByName(
            user,
            resourcesRepoName,
          );
          if (resourcesRepo)
            easyEyesResourcesRepoId = parseInt(resourcesRepo.id);
        } catch {
          // fall back to experiment project for phrase files if lookup fails
        }

        await Promise.all(
          resourcesFileTypes.map(async (type) => {
            // For phrase files prefer EasyEyesResources so the export always
            // contains the latest translated version, even without recompiling.
            const sourceRepoId =
              type === "phrases" && easyEyesResourcesRepoId !== null
                ? easyEyesResourcesRepoId
                : parseInt(projectRepoId);

            const encodedFolderPath = encodeURIComponent(`${type}/`);
            let responses: Response[];
            try {
              responses = await fetchAllPages(
                `/projects/${sourceRepoId}/repository/tree/?path=${encodedFolderPath}&ref=master`,
                dlClient,
              );
            } catch (error) {
              if ((error as { status?: number })?.status === 404) return;
              throw error;
            }
            const allData = await Promise.all(
              responses.map((res) => res.json()),
            );
            const files = allData.flat();

            await Promise.all(
              files.map(async (file) => {
                const fileName = file?.name;
                if (!fileName) return;

                const resourcesRepoFilePath = encodeGitlabFilePath(
                  `${type}/${fileName}`,
                );
                let content: string = "";
                try {
                  content =
                    type === "texts"
                      ? await getTextFileDataFromGitLab(
                          sourceRepoId,
                          resourcesRepoFilePath,
                          dlClient,
                        )
                      : await getBase64FileDataFromGitLab(
                          sourceRepoId,
                          resourcesRepoFilePath,
                          dlClient,
                        );
                } catch (error) {
                  console.warn(`Failed to fetch ${fileName}:`, error);
                }
                if (!content) return;
                if (
                  content
                    ?.trim()
                    .indexOf(`{"message":"404 File Not Found"}`) !== -1
                )
                  return;
                zip.file(fileName, content, { base64: type !== "texts" });
              }),
            );
          }),
        );

        try {
          const zipBlob = await zip.generateAsync({ type: "blob" });
          saveAs(zipBlob, `${experimentFileName}.source.zip`);
          Swal.close();
        } catch (error) {
          Swal.close();
          Swal.fire({
            icon: "error",
            title: "Download source failed",
            text: "Could not create the source download. Please refresh the page and try again.",
            confirmButtonColor: "#666",
          });
          sentry.captureError(
            error,
            "downloadCommonResources zip generation failed",
          );
        }
      } catch (error) {
        Swal.close();
        Swal.fire({
          icon: "error",
          title: "Download source failed",
          text: "Could not fetch resources from GitLab. This may be due to network issues or expired credentials. Please refresh the page and try again.",
          confirmButtonColor: "#666",
        });
        sentry.captureError(error, "downloadCommonResources fetch failed");
      }
    },
  });
};

export const getProlificToken = async (user: User): Promise<string> => {
  const easyEyesResourcesRepo = await searchProjectByName(
    user,
    resourcesRepoName,
  );

  if (!easyEyesResourcesRepo) {
    return "";
  }

  const prolificTokenClient = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (!prolificTokenClient) throw new Error("Not authenticated");

  const rawProlific = await prolificTokenClient
    .apiRequest(
      `/projects/${easyEyesResourcesRepo.id}/repository/files/PROLIFIC_TOKEN/raw?ref=master`,
      { expectedStatuses: [404] },
    )
    .catch((error: unknown) => {
      sentry.captureError(error);
      return null;
    });
  const response = rawProlific?.ok ? await rawProlific.text() : "";

  if (response.includes("404 File Not Found")) return "";
  else return response;
};

interface GitLabItemBase {
  id: string;
  name: string;
  path: string;
}
interface GitLabBlob extends GitLabItemBase {
  type: "blob";
}
interface GitLabTree extends GitLabItemBase {
  type: "tree";
}
type GitLabItem = GitLabBlob | GitLabTree;

class GitLabAPIError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "GitLabAPIError";
    this.status = status;
  }
}

export class NameConflictError extends Error {
  constructor(repoName: string) {
    super(`Repository name '${repoName}' is already taken on Pavlovia.`);
    this.name = "NameConflictError";
  }
}

/**
 * Get a (recursive, flat-by-default) tree of all files and folders
 * https://docs.gitlab.com/ee/api/repositories.html#list-repository-tree
 * @param user User
 * @param repoId string
 * @param extraPath string
 * @param ignorePath string
 * @returns Promise<Array<GitLabBlob>>
 */
async function getFilesFromRepo(
  user: User,
  repoId: string,
  extraPath: string = "",
  ignorePath: string = "data",
): Promise<Array<GitLabBlob>> {
  if (!user?.accessToken)
    throw new Error("Invalid user or missing access token");
  if (!repoId) throw new Error("Repository ID is required");

  const sanitizedIgnorePath = ignorePath.replace(/[^a-zA-Z0-9-_/]/g, "");

  const repoClient = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (!repoClient) throw new Error("Not authenticated");

  try {
    const apiUrl = new URL(
      `https://placeholder.invalid/projects/${encodeURIComponent(
        repoId,
      )}/repository/tree`,
    );
    if (extraPath) apiUrl.searchParams.append("path", extraPath);

    const responses = await fetchAllPages(
      apiUrl.pathname + apiUrl.search,
      repoClient,
    );

    const allData = await Promise.all(responses.map((resp) => resp.json()));
    const tree: GitLabItem[] = allData.flat();
    if (!Array.isArray(tree))
      throw new Error("Invalid response format from GitLab API");

    const filteredTree = tree.filter(
      (item) => item.path !== sanitizedIgnorePath,
    );
    const files: GitLabBlob[] = [];
    const directories: GitLabTree[] = [];

    filteredTree.forEach((item) => {
      if (item.type === "blob") files.push(item as GitLabBlob);
      else if (item.type === "tree") directories.push(item as GitLabTree);
    });

    const subDirectoryPromises = directories.map(async (directory) => {
      try {
        return await getFilesFromRepo(
          user,
          repoId,
          directory.path,
          sanitizedIgnorePath,
        );
      } catch (error) {
        console.warn(
          `Failed to process subdirectory ${directory.path}:`,
          error,
        );
        return [];
      }
    });

    const subDirectoryResults = await Promise.all(subDirectoryPromises);
    const results = [...files, ...subDirectoryResults.flat()];
    return results;
  } catch (error) {
    if (error instanceof GitLabAPIError) throw error;
    if (error instanceof TypeError && error.message.includes("network")) {
      throw new GitLabAPIError(
        `Network error while getting files from repository ${repoId}`,
      );
    }
    throw new Error(
      `Failed to retrieve repository files from ${repoId}: ${
        error instanceof Error ? error.message : "Unknown error"
      }`,
    );
  }
}

const deleteAllFilesInRepo = async (
  user: User,
  repo: Repository,
  ignorePath = "data",
) => {
  const attempt = async (): Promise<any> => {
    let files = await getFilesFromRepo(user, repo.id, "", ignorePath);
    const deleteResponse = await deleteFiles(files, user, repo);
    if (deleteResponse) return [];
    throw new Error(
      `In deleteAllFilesInRepo::attempt::Failed to delete files from repo ${repo.id}`,
    );
  };
  const test = async (files: Array<GitLabBlob>) => {
    if (files && files.length) throw files;
    const fetchedFiles = await getFilesFromRepo(user, repo.id, "", ignorePath);
    const unexcused = [
      ...fetchedFiles.filter((o) => !new RegExp("^" + ignorePath).test(o.path)),
    ];
    if (unexcused.length)
      throw new Error(
        `In deleteAllFilesInRepo::test::Failed to delete ${unexcused.length} files from repo ${repo.id}`,
      );
  };
  try {
    await retryWithCondition(attempt, test, MAX_RETRIES);
  } catch (e) {
    Swal.close();
    Swal.fire({
      icon: "error",
      title: `Failed to delete files from repo`,
      text: `Unable to delete files in ${repo.id} repo. Please try again.`,
      confirmButtonColor: "#666",
    });
    throw e;
  }
};

const deleteFiles = async (
  blobs: GitLabBlob[],
  user: User,
  repo: Repository,
): Promise<boolean> => {
  const actions: ICommitAction[] = [];
  for (const blob of blobs) {
    actions.push({
      action: "delete",
      file_path: blob.path,
    });
  }
  return pushCommits(
    user,
    repo,
    actions,
    `Delete files ${blobs.join("")}`,
    "master",
  );
};

export const getCompatibilityRequirementsForProject = async (
  user: User,
  repoName: string,
): Promise<string> => {
  const repo = await searchProjectByName(user, repoName);

  const compatClient = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (!compatClient) throw new Error("Not authenticated");

  const response = await compatClient
    .apiRequest(
      `/projects/${repo.id}/repository/files/CompatibilityRequirements.txt/raw?ref=master`,
      { expectedStatuses: [404] },
    )
    .then((response) => {
      if (!response?.ok) return "";
      return response.json();
    })
    .then((result) => {
      if (result !== "") {
        if (!result.language) return "";
        compatibilityRequirements.previousParsedInfo = result;
        compatibilityRequirements.previousL = convertLanguageToLanguageCode(
          result.language,
        );
        const text = getCompatibilityRequirements(
          null,
          compatibilityRequirements.previousL,
          true,
          null,
          compatibilityRequirements.previousParsedInfo,
        ).compatibilityRequirements[0];
        return text;
      }
      return "";
    })
    .catch((error) => {
      console.log(error);
      return "";
    });

  return response;
};

export const getDurationForProject = async (
  user: User,
  repoName: string,
): Promise<string | number> => {
  const repo = await searchProjectByName(user, repoName);

  const durationClient = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (!durationClient) throw new Error("Not authenticated");

  const response = await durationClient
    .apiRequest(
      `/projects/${repo.id}/repository/files/Duration.txt/raw?ref=master`,
      { expectedStatuses: [404] },
    )
    .then((response) => {
      if (!response?.ok) return "";
      return response.json();
    })
    .then((result) => {
      if (typeof result == "number") {
        // console.log("duration in secs: ", result);
        const durationInMin = Math.round(result / 60);
        if (durationInMin >= 1) {
          return durationInMin;
        } else {
          return "less than 1";
        }
      } else if (result != "") {
        const durationInMin = Math.round(result.currentDuration / 60);
        let durationline =
          "EasyEyes=" +
          durationInMin +
          ", " +
          "_online2Minutes=" +
          result._online2Minutes;
        return durationline;
      }
      return "";
    })
    .catch((error) => {
      console.log(error);
      return "";
    });
  return response;
};

export const parseExperimentLanguageFromSource = (source: string): string => {
  const match = source.match(/const experimentLanguage = "([^"]*)"/);
  const language = match?.[1]?.trim();
  return language || DEFAULT_EXPERIMENT_LANGUAGE;
};

/** _phrasesColumnName baked into experimentLanguage.js, or "" if absent. */
export const parseExperimentPhrasesColumnNameFromSource = (
  source: string,
): string => {
  const match = source.match(/const experimentPhrasesColumnName = "([^"]*)"/);
  return match?.[1]?.trim() ?? "";
};

export type ExperimentLanguageInfo = {
  language: string;
  phrasesColumnName: string;
};

const DEFAULT_EXPERIMENT_LANGUAGE_INFO: ExperimentLanguageInfo = {
  language: DEFAULT_EXPERIMENT_LANGUAGE,
  phrasesColumnName: "",
};

/**
 * Read js/experimentLanguage.js from a previously compiled study and return
 * both the _language and the _phrasesColumnName it was compiled with.
 */
export const getLanguageInfoForProject = async (
  user: User,
  repoName: string,
): Promise<ExperimentLanguageInfo> => {
  const repo = await searchProjectByName(user, repoName);
  if (!repo) return { ...DEFAULT_EXPERIMENT_LANGUAGE_INFO };

  const languageClient = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (!languageClient) throw new Error("Not authenticated");

  try {
    const encodedPath = encodeGitlabFilePath("js/experimentLanguage.js");
    const response = await languageClient.apiRequest(
      `/projects/${repo.id}/repository/files/${encodedPath}/raw?ref=master`,
      { expectedStatuses: [404] },
    );
    if (!response?.ok) return { ...DEFAULT_EXPERIMENT_LANGUAGE_INFO };
    const source = await response.text();
    return {
      language: parseExperimentLanguageFromSource(source),
      phrasesColumnName: parseExperimentPhrasesColumnNameFromSource(source),
    };
  } catch (error) {
    console.log(error);
    return { ...DEFAULT_EXPERIMENT_LANGUAGE_INFO };
  }
};

export const getLanguageForProject = async (
  user: User,
  repoName: string,
): Promise<string> =>
  (await getLanguageInfoForProject(user, repoName)).language;

export const getOriginalFileNameForProject = async (
  user: User,
  repoName: string,
  operationContext?: any,
): Promise<string> => {
  const repo = await searchProjectByName(user, repoName);

  const origFileClient = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (!origFileClient) throw new Error("Not authenticated");

  try {
    if (operationContext) {
      sentry.recordCompilerPhase(
        operationContext,
        "repository-tree-requested",
        {
          projectId: repo.id,
        },
      );
    }
    const responses = await fetchAllPages(
      `/projects/${repo.id}/repository/tree/?path=%2E`,
      origFileClient,
    );

    const allData = await Promise.all(responses.map((res) => res.json()));
    const fileList = allData.flat();

    const originalFile = fileList.find(
      (i: any) =>
        (i.name.includes(".csv") || i.name.includes(".xlsx")) &&
        i.name !== "recruitmentServiceConfig.csv",
    );

    return originalFile?.name;
  } catch (error) {
    if (operationContext) {
      sentry.captureCompilerFailure(
        error,
        operationContext,
        "repository-tree-requested",
        {
          projectId: repo.id,
          repoName,
          ...sentry.getHttpErrorDetails(error),
        },
        "compiler-defect",
      );
      return "";
    }
    sentry.captureError(error, "Error fetching original file name:");
    return "";
  }
};

interface RecruitmentServiceInformation {
  recruitmentServiceName: string | null;
  recruitmentServiceCompletionCode: string | null;
  recruitmentServiceURL: string | null;
  recruitmentProlificWorkspace: boolean | null;
}

export const getPastProlificIdFromExperimentTables = async (
  user: User,
  repoName: string,
  fileName: string,
): Promise<any> => {
  const repo = await searchProjectByName(user, repoName);

  if (!repo) {
    return null;
  }

  const pastProlificClient = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (!pastProlificClient) throw new Error("Not authenticated");

  const response = await pastProlificClient
    .apiRequest(
      `/projects/${repo.id}/repository/files/${fileName}?ref=master`,
      { expectedStatuses: [404] },
    )
    .then((response) => {
      return response.body;
    })
    .then((stream) => {
      return new Response(stream, { headers: { "Content-Type": "text/csv" } });
    })
    .then((response) => {
      return response.text();
    })
    .catch((error) => {
      sentry.captureError(error);
    });

  if (!response) return null;

  const result = JSON.parse(response);
  const fields = Buffer.from(result.content, "base64").toString().split("\n");
  let prolificProjectId = "";
  for (const field of fields) {
    const fieldDetail = field.split(",");
    if (
      fieldDetail[0] === "_online2ProlificProjectID" ||
      fieldDetail[0] === "_prolific1ProjectID"
    ) {
      prolificProjectId = fieldDetail[1];
    }
  }
  return prolificProjectId;
};

export const getRecruitmentServiceConfig = async (
  user: User,
  repoName: string,
): Promise<any> => {
  const repo = await searchProjectByName(user, repoName);

  const recruitmentClient = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (!recruitmentClient) throw new Error("Not authenticated");

  let result;
  try {
    const response = await recruitmentClient.apiRequest(
      `/projects/${repo.id}/repository/files/recruitmentServiceConfig%2Ecsv?ref=master`,
      { expectedStatuses: [404] },
    );

    if (!response.ok) return null;
    result = await response.json();
    if (typeof result?.content !== "string") {
      throw new Error(
        "Recruitment service config response is missing file content",
      );
    }
  } catch (error) {
    sentry.captureError(error);
    return null;
  }

  const fields = Buffer.from(result.content, "base64").toString().split("\n");

  const serviceInformation: RecruitmentServiceInformation = {
    recruitmentServiceName: null,
    recruitmentServiceCompletionCode: null,
    recruitmentServiceURL: null,
    recruitmentProlificWorkspace: true, // ! dangerously set to true by default
  };

  if (fields.length === 1) return serviceInformation;

  for (const field of fields) {
    const fieldDetail = field.split(",");
    switch (fieldDetail[0]) {
      case "name":
        serviceInformation.recruitmentServiceName = fieldDetail[1];
        break;
      case "code":
        serviceInformation.recruitmentServiceCompletionCode = fieldDetail[1];
        break;
      case "url":
        serviceInformation.recruitmentServiceURL = fieldDetail[1];
        break;
      case "prolificWorkspace":
        serviceInformation.recruitmentProlificWorkspace = JSON.parse(
          fieldDetail[1],
        ) as boolean;
        break;
      default:
        break;
    }
  }

  return serviceInformation;
};

async function splitCSVAndZip(
  blob: Blob,
  fileName: string,
  projectName: string,
  prolificStudyId: string,
  prolificToken: string,
  downloadDemographicData: (
    arg0: string,
    arg1: string,
    arg2: string,
    arg3: any,
  ) => any,
) {
  const zip = await JSZip.loadAsync(blob);
  const dbFolder = zip.folder("db");
  if (!dbFolder) {
    return;
  }
  const groupedData: Record<string, string[]> = {};

  const parsePromises = Object.values(dbFolder.files).map((file) =>
    file
      .async("string")
      .then((csvContent) => {
        const records: any[] = Papa.parse(csvContent, { header: true }).data;
        records.forEach((record) => {
          const sessionId = record["PavloviaSessionID"];
          if (sessionId) {
            groupedData[sessionId] = groupedData[sessionId] || [];
            groupedData[sessionId].push(record);
          }
        });
      })
      .catch((error) => {
        sentry.captureError(error, "Error parsing CSV content:");
      }),
  );
  await Promise.all(parsePromises);

  try {
    const newZip = new JSZip();
    const sessionDates = new Map<string, Date>();
    for (const sessionId in groupedData) {
      const csvData = Papa.unparse({
        fields: Object.keys(groupedData[sessionId][0]),
        data: groupedData[sessionId],
      });
      const sessionDate = earliestSessionDate(
        groupedData[sessionId].map((record: any) => record["date"]),
      );
      const name = `${sessionId}-${projectName}.csv`;
      newZip.file(
        name,
        csvData,
        sessionDate ? { date: sessionDateToZipDate(sessionDate) } : {},
      );
      if (sessionDate?.offsetMinutes !== undefined)
        sessionDates.set(name, sessionDate.date);
    }
    if (prolificStudyId) {
      await downloadDemographicData(
        prolificToken,
        prolificStudyId,
        projectName,
        newZip,
      );
    }

    // Only save if the download modal is still visible (not cancelled)
    if (Swal.isVisible()) {
      generateResultsZip(newZip, sessionDates).then((content) => {
        saveAs(content, fileName);
      });
    }
  } catch (error) {
    sentry.captureError(error, "Error splitting CSV and zipping:");
  }
}

/**
 * Download data folder as a ZIP file from GitLab repository
 */
export const downloadDataFolder = async (
  user: User,
  project: any,
  prolificStudyId: string,
  prolificToken: string,
  downloadDemographicData: (
    arg0: string,
    arg1: string,
    arg2: string,
    arg3: any,
  ) => any,
) => {
  const downloadDataClient = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (!downloadDataClient) throw new Error("Not authenticated");
  user.accessToken = downloadDataClient.getAccessToken();
  const perPage = 100;
  const pavloviaHeaders = new Headers();
  pavloviaHeaders.append("Oauthtoken", user.accessToken);
  const pavloviaRequestOptions: any = {
    method: "GET",
    headers: pavloviaHeaders,
    redirect: "follow",
  };

  const result = await Swal.fire({
    title: `Downloading data from\n${project.name}`,
    width: "800px",
    allowOutsideClick: false,
    allowEscapeKey: false,
    showConfirmButton: true,
    confirmButtonText: "Cancel",
    confirmButtonColor: "#d33",
    showCancelButton: false,
    didOpen: async () => {
      Swal.showLoading();

      let currentPage = 1;
      let allData: any[] = [];
      let downloadCancelled = false;

      const pavloviaExperimentInfoAPI = `https://pavlovia.org/api/v2/experiments/${project.id}`;

      const pavloviaInfo = await fetch(
        pavloviaExperimentInfoAPI,
        pavloviaRequestOptions,
      )
        .then((response) => response.json())
        .catch((error) => {
          sentry.captureError(error, "Error fetching data:");
          return null;
        });

      if (pavloviaInfo && pavloviaInfo?.experiment?.saveFormat === "DATABASE") {
        // Check if user cancelled download
        if (!Swal.isVisible()) {
          return; // Exit download process
        }

        try {
          let downloadURL = pavloviaInfo?.experiment?.download?.downloadUrl;

          if (!downloadURL) {
            const pavloviaResultsAPI = `https://pavlovia.org/api/v2/experiments/${project.id}/results`;
            const result = await fetch(
              pavloviaResultsAPI,
              pavloviaRequestOptions,
            )
              .then((response) => response.json())
              .then((result) => result)
              .catch((error) => {
                sentry.captureError(error, "Error fetching data:");
                return null;
              });
            if (!result) {
              Swal.close();

              // Start download immediately with cancel option
              Swal.fire({
                title: `No data yet for\n${project.name}.\nCreating an empty *.results.zip archive.`,
                width: "800px",
                html: `<p>Creating empty archive...</p>
                       <progress id="progress-bar" max="100" value="0"></progress>`,
                showConfirmButton: true,
                confirmButtonText: "Cancel",
                confirmButtonColor: "#666",
                showCancelButton: false,
                allowOutsideClick: false,
                allowEscapeKey: false,
                didOpen: () => {
                  const progressBar = document.getElementById(
                    "progress-bar",
                  ) as HTMLProgressElement;
                  const emptyZip = new JSZip();
                  const zipFileName = `${project.name}.results.zip`;

                  setTimeout(() => {
                    if (Swal.isVisible() && progressBar) {
                      progressBar.value = 50;
                    }
                  }, 500);

                  setTimeout(() => {
                    if (Swal.isVisible() && progressBar) {
                      progressBar.value = 100;
                      setTimeout(() => {
                        if (Swal.isVisible()) {
                          emptyZip
                            .generateAsync({ type: "blob" })
                            .then((content) => {
                              saveAs(content, zipFileName);
                              Swal.close();
                            });
                        }
                      }, 200);
                    }
                  }, 1000);
                },
              });
              return;
            }
            const downloadToken = result.downloadToken;
            const pavloviaDownloadAPI = `https://pavlovia.org/api/v2/experiments/${project.id}/results/${downloadToken}/status`;
            downloadURL = await fetch(pavloviaDownloadAPI)
              .then((response) => response.json())
              .then((result) => result.downloadUrl);
          }
          const fileContent = await fetch(downloadURL).then((response) =>
            response.blob(),
          );
          if (fileContent && Swal.isVisible()) {
            const zipFileName = `${project.name}.results.zip`;
            await splitCSVAndZip(
              fileContent,
              zipFileName,
              project.name,
              prolificStudyId,
              prolificToken,
              downloadDemographicData,
            );
          }
        } catch (error) {
          sentry.captureError(error, "Error downloading or processing file:");
        }

        Swal.close();
      } else {
        let pageSafety = 0;
        const maxPages = 1000;
        while (true) {
          // Check if user cancelled download
          if (!Swal.isVisible()) {
            return; // Exit download process
          }

          const dataFolder = await downloadDataClient
            .apiRequest(
              `/projects/${project.id}/repository/tree/?path=data&per_page=${perPage}&page=${currentPage}`,
            )
            .then((response) => response.json())
            .catch((error) => {
              sentry.captureError(
                error,
                "downloadDataFolder::didOpen Error fetching data:",
              );
              return null;
            });

          if (!dataFolder || dataFolder.length === 0) {
            break;
          }

          allData = allData.concat(dataFolder);
          currentPage += 1;
          pageSafety += 1;
          if (pageSafety >= maxPages) break;
        }

        if (allData.length === 0) {
          Swal.close();

          Swal.fire({
            title: `No data yet for\n${project.name}.\nCreating an empty *.results.zip archive.`,
            width: "800px",
            html: `<p>Creating empty archive...</p>
                   <progress id="progress-bar" max="100" value="0"></progress>`,
            showConfirmButton: true,
            confirmButtonText: "Cancel",
            confirmButtonColor: "#666",
            showCancelButton: false,
            allowOutsideClick: false,
            allowEscapeKey: false,
            didOpen: () => {
              const progressBar = document.getElementById(
                "progress-bar",
              ) as HTMLProgressElement;
              const emptyZip = new JSZip();
              const zipFileName = `${project.name}.results.zip`;

              setTimeout(() => {
                if (Swal.isVisible() && progressBar) {
                  progressBar.value = 50;
                }
              }, 500);

              setTimeout(() => {
                if (Swal.isVisible() && progressBar) {
                  progressBar.value = 100;

                  setTimeout(() => {
                    if (Swal.isVisible()) {
                      emptyZip
                        .generateAsync({ type: "blob" })
                        .then((content) => {
                          saveAs(content, zipFileName);
                          Swal.close();
                        });
                    }
                  }, 200);
                }
              }, 1000);
            },
          });
          return;
        }

        const zip = new JSZip();
        const sessionDates = new Map<string, Date>();
        let currentIndex = 0;
        const skippedFiles: string[] = [];

        for (const file of allData) {
          // Check if user cancelled download
          if (!Swal.isVisible()) {
            return; // Exit download process
          }

          const fileName = file.name;
          if (fileName.endsWith(".gz")) continue;
          const sessionDate = parseSessionDate(fileName);

          let fileContent;
          try {
            const response = await downloadDataClient.apiRequest(
              `/projects/${project.id}/repository/blobs/${file.id}`,
            );
            const result = await response.json();
            fileContent = Buffer.from(result.content, "base64");
          } catch (error) {
            console.warn(`Failed to fetch ${fileName}:`, error);
            skippedFiles.push(fileName);
            continue;
          }
          if (!fileContent) {
            console.warn(`Skipping ${fileName}: no content`);
            skippedFiles.push(fileName);
            continue;
          }

          zip.file(
            fileName,
            fileContent,
            sessionDate ? { date: sessionDateToZipDate(sessionDate) } : {},
          );
          if (sessionDate?.offsetMinutes !== undefined)
            sessionDates.set(fileName, sessionDate.date);
          currentIndex += 1;
          if (Swal.isVisible()) {
            Swal.hideLoading();
            const progressValue = (currentIndex / allData.length) * 100;
            Swal.update({
              html: `<p>Downloading <span id="file-counter">${currentIndex}/${allData.length} files</span></p>
                     <progress id="progress-bar" max="100" value="${progressValue}"></progress>`,
            });
          } else {
            break;
          }
        }

        const zipFileName = `${project.name}.results.zip`;

        if (prolificStudyId) {
          await downloadDemographicData(
            prolificToken,
            prolificStudyId,
            project.name,
            zip,
          );
        }

        if (Swal.isVisible()) {
          generateResultsZip(zip, sessionDates).then((content) => {
            saveAs(content, zipFileName);
            Swal.close();

            // Show warning if some files were skipped
            if (skippedFiles.length > 0) {
              Swal.fire({
                icon: "warning",
                title: "Download Incomplete",
                html: `Downloaded with ${
                  skippedFiles.length
                } file(s) skipped due to network errors.<br><br>Skipped: ${skippedFiles
                  .slice(0, 5)
                  .join(", ")}${skippedFiles.length > 5 ? "..." : ""}`,
                confirmButtonColor: "#666",
              });
            }
          });
        }
      }
    },
  });
};

const preprocessDataframe = (df: any) => {
  if (!df.listColumns().includes("error")) {
    df = df.withColumn("error", () => "");
  }
  if (
    df.listColumns().includes("screenHeightPx") &&
    df.listColumns().includes("screenWidthPx") &&
    df.select("screenWidthPx").toArray()[0][0].toString() != ""
  ) {
    const resolution =
      df.select("screenWidthPx").toArray()[0][0].toString() +
      "x" +
      df.select("screenHeightPx").toArray()[0][0].toString();
    df = df.withColumn("resolution", () => resolution);
  } else if (df.listColumns().includes("psychojsWindowDimensions")) {
    df = df.withColumn("resolution", (row: any) =>
      row.get("psychojsWindowDimensions"),
    );
  } else {
    df.withColumn("resolution", () => "NaN x NaN");
  }
  const error = df.filter((row: any) => row.get("error") !== "");
  if (error.count() > 0) {
    console.log("found error");
    return error;
  }
  return df.head(1);
};
// read experiment data folder and return a list of dataframes

// fetch data folder
export const getdataFolder = async (user: User, project: any) => {
  const dataFolderClient = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (!dataFolderClient) throw new Error("Not authenticated");
  user.accessToken = dataFolderClient.getAccessToken();

  const responses = await fetchAllPages(
    `/projects/${project.id}/repository/tree/?path=data`,
    dataFolderClient,
  ).catch((error: unknown) => {
    sentry.captureError(error, "Error fetching data:");
    return [] as Response[];
  });

  const pages = await Promise.all(responses.map((r) => r.json()));
  const allData = pages.flat();
  console.log(allData);

  return allData;
};

export const getDataFolderCsvLength = async (user: User, project: any) => {
  let dataFolder = await getdataFolder(user, project);
  // Use project.last_activity_at as the last date
  let latestDate: Date | false = false;
  if (project.last_activity_at) {
    latestDate = new Date(project.last_activity_at);
  }

  // --- Old filename date parsing logic (commented out) ---
  /*
  let latestDate: Date | false = false;
  for (const file of dataFolder) {
    const fileName = file.name;
    const fileNameParts = fileName.split("_");
    let datePart = "";
    let timePart = "";
    const dateIndex = fileNameParts.findIndex((part: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(part),
    );
    if (dateIndex !== -1 && dateIndex < fileNameParts.length - 1) {
      datePart = fileNameParts[dateIndex];
      const nextPart = fileNameParts[dateIndex + 1];
      if (/^\d+h/.test(nextPart)) {
        timePart = nextPart.split(".")[0].replace("h", ":");
      }
    }
    if (!datePart || !timePart) {
      console.warn(`Could not parse date/time from filename: ${fileName}`);
      continue;
    }
    const dateString = `${datePart} ${timePart}`;
    const currentDate = new Date(dateString);
    if (isNaN(currentDate.getTime())) {
      console.warn(
        `Invalid date parsed from filename: ${fileName}, dateString: ${dateString}`,
      );
      continue;
    }
    if (!latestDate || currentDate > latestDate) {
      latestDate = currentDate;
    }
  }
  */

  // Format the latest date for display, or return false if no valid date found
  // const userTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let formattedLatestDate = latestDate
    ? latestDate.toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
        // timeZone: userTimeZone,
        timeZoneName: "longOffset",
        hour: "numeric",
        minute: "numeric",
      })
    : false;
  if (formattedLatestDate && typeof formattedLatestDate === "string") {
    formattedLatestDate = formattedLatestDate.replace(
      /GMT([+-]\d{2}:\d{2})/,
      "UTC$1",
    );
  }

  dataFolder = dataFolder.filter((file: { name: string }) =>
    file.name.includes("csv"),
  );
  return dataFolder ? [dataFolder.length, formattedLatestDate] : [0, false];
};

export const createResourcesRepo = async (user: User): Promise<Repository> => {
  const existing = await searchProjectByName(user, resourcesRepoName);
  if (existing) return existing;
  const newRepo = await createEmptyRepo(resourcesRepoName, user);
  if (!newRepo)
    throw new Error(
      `Failed to create common resources repo, createResourcesRepo (1).`,
    );
  return newRepo;
};

/**
 * creates or overrides resources in EasyEyesResources repository
 * @param user target user
 * @param resourceFileList list of all resources to be uploaded
 */
export const createOrUpdateCommonResources = async (
  user: User,
  resourceFileList: File[],
): Promise<void> => {
  let easyEyesResourcesRepo: any = await searchProjectByName(
    user,
    resourcesRepoName,
  );
  if (!easyEyesResourcesRepo) {
    easyEyesResourcesRepo = await createResourcesRepo(user);
  }

  const commonResourcesRepo: Repository = { id: easyEyesResourcesRepo.id };

  const prevResourcesList = await getCommonResourcesNames(user);
  const jsonFiles: ICommitAction[] = [];
  let existenceClient: GitLabOAuthClient | null = null;

  // A failed folder listing says nothing about an individual file. Only on
  // that path, ask GitLab about the exact file instead of guessing "create"
  // from an unavailable (and therefore not empty) folder.
  const resourceFileExists = async (type: string, filename: string) => {
    if (!existenceClient) {
      existenceClient = GitLabOAuthClient.loadFromStorage(
        getAuthConfig().clientId,
        getAuthConfig().redirectUri,
      );
      if (!existenceClient) throw new Error("AUTH_TOKEN_INVALID");
    }
    const path = encodeGitlabFilePath(`${type}/${filename}`);
    const response = await existenceClient.apiRequest(
      `/projects/${commonResourcesRepo.id}/repository/files/${path}?ref=${defaultBranch}`,
      { expectedStatuses: [404] },
    );
    return response.status !== 404;
  };

  // Helper functions to identify specific file types by their filename patterns
  const isImpulseResponseFile = (file: File): boolean => {
    return file.name.match(/\.gainVTime\.(xlsx|csv)$/i) !== null;
  };

  const isFrequencyResponseFile = (file: File): boolean => {
    return file.name.match(/\.gainVFreq\.(xlsx|csv)$/i) !== null;
  };

  const isTargetSoundListFile = (file: File): boolean => {
    return file.name.match(/\.targetSoundList\.(xlsx|csv)$/i) !== null;
  };

  // Update each type of resources one by one
  for (const type of resourcesFileTypes) {
    let filesOfType: File[] = [];

    // Special handling for impulse and frequency response files
    if (type === "impulseResponses") {
      filesOfType = resourceFileList.filter(
        (file) =>
          isImpulseResponseFile(file) &&
          acceptableExtensions[type].includes(getFileExtension(file)),
      );
    } else if (type === "frequencyResponses") {
      filesOfType = resourceFileList.filter(
        (file) =>
          isFrequencyResponseFile(file) &&
          acceptableExtensions[type].includes(getFileExtension(file)),
      );
    } else if (type === "targetSoundLists") {
      filesOfType = resourceFileList.filter(
        (file) =>
          isTargetSoundListFile(file) &&
          acceptableExtensions[type].includes(getFileExtension(file)),
      );
    } else {
      // Standard extension-based filtering for other file types
      filesOfType = resourceFileList.filter((file) =>
        acceptableExtensions[type].includes(getFileExtension(file)),
      );
    }

    const previousListing = prevResourcesList[type];
    const previousNames =
      previousListing.kind === "ready" ? previousListing.names : [];

    for (const file of filesOfType) {
      const useBase64 = !acceptableResourcesExtensionsOfTextDataType.includes(
        getFileExtension(file),
      );
      const content = useBase64
        ? await getBase64Data(file)
        : await getFileTextData(file);

      const exists =
        previousListing.kind === "ready"
          ? previousNames.includes(file.name)
          : await resourceFileExists(type, file.name);
      jsonFiles.push({
        action: exists ? "update" : "create",
        file_path: `${type}/${file.name}`,
        content,
        encoding: useBase64 ? "base64" : "text",
      });
    }
  }

  return await pushCommits(
    user,
    commonResourcesRepo,
    jsonFiles,
    commitMessages.newResourcesUploaded,
    defaultBranch,
  );
};

export const createOrUpdateProlificToken = async (
  user: User,
  token: string,
): Promise<void> => {
  let easyEyesResourcesRepo: any = await searchProjectByName(
    user,
    resourcesRepoName,
  );
  if (!easyEyesResourcesRepo) {
    easyEyesResourcesRepo = await createResourcesRepo(user);
  }
  const commonResourcesRepo: Repository = { id: easyEyesResourcesRepo.id };
  const existingToken = await getProlificToken(user);

  const jsonFiles: ICommitAction[] = [
    {
      action: existingToken ? "update" : "create",
      file_path: "PROLIFIC_TOKEN",
      content: token,
      encoding: "text",
    },
  ];

  return await pushCommits(
    user,
    commonResourcesRepo,
    jsonFiles,
    commitMessages.addProlificToken,
    defaultBranch,
  );
};

/* -------------------------------------------------------------------------- */

/**
 * Error thrown when the commit payload is too large (413) and
 * the caller should split the batch into smaller chunks.
 */
class PayloadTooLargeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PayloadTooLargeError";
  }
}

/**
 * makes given commits to Gitlab repository
 * @returns response from API call made to push commits
 */
export const pushCommits = async (
  user: User,
  repo: Repository,
  commits: ICommitAction[],
  commitMessage: string,
  branch: string,
  showErrorDialog = true,
): Promise<any> => {
  const pushCommitsClient = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (!pushCommitsClient) throw new Error("Not authenticated");
  user.accessToken = pushCommitsClient.getAccessToken();

  const commitBody = {
    branch,
    commit_message: commitMessage,
    actions: commits,
  };

  console.log(commitBody);

  const body = JSON.stringify(commitBody);

  let response: Response;
  try {
    response = await pushCommitsClient.apiRequest(
      `/projects/${repo.id}/repository/commits`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        expectedStatuses: [413],
      },
    );
  } catch (error: any) {
    // Prolific creation owns its fatal dialog; preserve the underlying error.
    if (!showErrorDialog) throw error;
    Swal.close();
    if (error.message === "AUTH_TOKEN_INVALID") {
      Swal.fire({
        icon: "error",
        title: `Authentication failed.`,
        text: `Your session may have expired. Please refresh the page and sign in again.`,
        confirmButtonColor: "#666",
      });
      throw new GitLabAPIError(`Upload failed: 401 Unauthorized.`, 401);
    }
    Swal.fire({
      icon: "error",
      title: `Uploading failed.`,
      text: `Network error while uploading files. Please check your connection and try again.`,
      confirmButtonColor: "#666",
    });
    throw error;
  }

  if (response.status === 413) {
    throw new PayloadTooLargeError(
      `Commit payload too large (${commits.length} actions). Split into smaller batches.`,
    );
  }

  return await response.json();
};

/**
 * Estimates the JSON payload size of an array of commit actions in bytes.
 */
const estimateCommitActionsSize = (actions: ICommitAction[]): number => {
  let size = 0;
  for (const action of actions) {
    // Content is the bulk of the payload
    size += action.content?.length ?? 0;
    // Add overhead for file_path, action type, encoding, JSON structure
    size += (action.file_path?.length ?? 0) + 100;
  }
  return size;
};

/**
 * Splits commit actions into chunks that each target under maxChunkBytes.
 * Falls back to ensuring at least 1 action per chunk.
 */
const splitCommitActionsBySize = (
  actions: ICommitAction[],
  maxChunkBytes: number = 15 * 1024 * 1024, // 15MB conservative limit
): ICommitAction[][] => {
  if (actions.length === 0) return [];

  const totalSize = estimateCommitActionsSize(actions);
  if (totalSize <= maxChunkBytes) return [actions];

  const chunks: ICommitAction[][] = [];
  let currentChunk: ICommitAction[] = [];
  let currentSize = 0;

  for (const action of actions) {
    const actionSize =
      (action.content?.length ?? 0) + (action.file_path?.length ?? 0) + 100;

    if (currentChunk.length > 0 && currentSize + actionSize > maxChunkBytes) {
      chunks.push(currentChunk);
      currentChunk = [];
      currentSize = 0;
    }

    currentChunk.push(action);
    currentSize += actionSize;
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  return chunks;
};

export const commitMessages = {
  newResourcesUploaded: "⚡ new EasyEyes resources",
  resourcesTransferred: "📦 load EasyEyes resources from resources repo",
  thresholdCoreFileUploaded: "🔮 create threshold core components",
  addExperimentFile: "🖼️ add experiment file",
  addRecruitmentService: "📝 add recruitment service",
  addProlificToken: "🔑 add Prolific token",
  addProlificStudyId: "📝 add Prolific study id for the experiment",
};

export const defaultBranch = "master";

/* -------------------------------------------------------------------------- */
/* -------------------------- CORE CREATE NEW REPO -------------------------- */
/* -------------------------------------------------------------------------- */

/**
 * Publication time of the current compiler deploy, from Netlify; null when
 * the probe fails. Written into CompatibilityRequirements.txt (as it always
 * was) and used as the key of the runtime file cache below.
 */
export const fetchCompilerDeployStamp = async (): Promise<string | null> =>
  (await fetchCompilerDeploy())?.publishedAt ?? null;

/**
 * Runtime file contents for the current deploy, kept for this page session.
 *
 * The EasyEyes runtime uploaded with every experiment (threshold.min.js, the
 * WASM bundle, the face-tracking models, …) is ~19 MB and identical for every
 * compile. Fetching and base64-encoding it once per deploy instead of once per
 * compile takes that work out of every compile after the first. Keyed on the
 * Netlify deploy stamp: a new deploy → a new key → a fresh fetch. When the
 * stamp is unavailable the cache is bypassed and every file is fetched, as
 * before. What is uploaded is byte-for-byte what a fresh fetch would upload.
 */
let runtimeFileCache: {
  deployStamp: string;
  files: Map<string, string>;
} | null = null;

// On a local dev server the runtime files are the developer's working copy,
// which changes without a Netlify deploy — never cache them there.
const isLocalDevServer = (): boolean =>
  typeof window !== "undefined" &&
  /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);

const runtimeFilesFor = (
  deployStamp: string | null,
): Map<string, string> | null => {
  if (deployStamp === null || isLocalDevServer()) return null;
  if (runtimeFileCache?.deployStamp !== deployStamp)
    runtimeFileCache = { deployStamp, files: new Map() };
  return runtimeFileCache!.files;
};

/** Forget cached runtime files (tests). */
export const clearRuntimeFileCache = () => {
  runtimeFileCache = null;
};

const fetchRuntimeFile = async (
  filePath: string,
  fetchOpts: RequestInit,
  cache: Map<string, string> | null,
): Promise<string> => {
  const cached = cache?.get(filePath);
  if (cached !== undefined) return cached;
  const content = assetUsesBase64(filePath)
    ? await getAssetFileContentBase64(_loadDir + filePath, fetchOpts)
    : await getAssetFileContent(_loadDir + filePath, fetchOpts);
  // Only successful reads are kept (getAssetFileContent resolves with the
  // error object when the fetch fails).
  if (cache && typeof content === "string") cache.set(filePath, content);
  return content as string;
};

export const getGitlabBodyForThreshold = async (
  startIndex: number,
  endIndex: number,
  user: User,
  deployStamp: string | null = null,
) => {
  // The concurrent fetch and the cache are the "runtimeFileCache"
  // optimization (compileMode.ts); without it the files are fetched one
  // after another, never cached — the classic behavior.
  const optimized = optimizationOn("runtimeFileCache");
  const cache = optimized ? runtimeFilesFor(deployStamp) : null;
  const entries: {
    path: string;
    filePath: string;
    fetchOpts: RequestInit;
  }[] = [];

  for (let i = startIndex; i <= endIndex; i++) {
    const path = _loadFiles[i];
    let filePath = path;

    // Skip experimentLanguage.js - it's handled separately by getGitlabBodyForExperimentLanguage
    if (path === "js/experimentLanguage.js") {
      continue;
    }

    if (path === "index.html") {
      filePath = user.currentExperiment?._stepperBool
        ? "index.html"
        : "index-stepper-bool.html";
    }

    // Build outputs change every build and are gitignored — the
    // browser cache can serve stale versions. Model files and
    // static assets use the default cache.
    const isBuildOutput =
      /^js\/.*\.(?:min\.js|min\.js\.map|css)$/.test(path) ||
      path === "js/i18n.js" ||
      path === "js/easyeyes_wasm.js" ||
      path === "js/preload-helper.js";
    const fetchOpts = isBuildOutput
      ? { cache: "no-cache" as RequestCache }
      : {};
    entries.push({ path, filePath, fetchOpts });
  }

  // The files are independent, so when optimized fetch them concurrently;
  // the result keeps the manifest order either way.
  const contents: string[] = [];
  if (optimized) {
    contents.push(
      ...(await Promise.all(
        entries.map((e) => fetchRuntimeFile(e.filePath, e.fetchOpts, cache)),
      )),
    );
  } else {
    for (const e of entries)
      contents.push(await fetchRuntimeFile(e.filePath, e.fetchOpts, null));
  }
  // The copied runtime IS this compiler deploy's build: stamp its deploy id
  // (and the compile time) into the experiment's index.html, so the runtime
  // can log easyEyesVersion to the results CSV. The version IS the
  // "Compiler updated" date: this deploy's publication timestamp.
  const deploy = await fetchCompilerDeploy();
  const versionStamp = { version: deploy?.publishedAt ?? "unknown" };
  return entries.map(
    (e, i): ICommitAction => ({
      action: "create",
      file_path: e.path,
      content:
        e.path === "index.html" && typeof contents[i] === "string"
          ? stampExperimentIndexHtml(contents[i], versionStamp)
          : contents[i],
      encoding: assetUsesBase64(e.filePath) ? "base64" : "text",
    }),
  );
};

export const getGitlabBodyForTypekitKit = async (kitId: string) => {
  const res: ICommitAction[] = [];
  res.push({
    action: "create",
    file_path: "typekit.json",
    content: JSON.stringify({
      kitId: kitId,
      fonts: Object.fromEntries(typekit.fonts),
    }),
    encoding: "text",
  });
  return res;
};

export const getGitlabBodyForCompatibilityRequirementFile = async (
  req: object,
  // The compiler deploy date, when the caller has already fetched it;
  // omit to fetch it here.
  compilerUpdateDate?: string | null,
) => {
  const res: ICommitAction[] = [];
  const stamp =
    compilerUpdateDate === undefined
      ? await fetchCompilerDeployStamp()
      : compilerUpdateDate;
  if (stamp !== null) req = { ...req, compilerUpdateDate: stamp };

  const content = JSON.stringify(req);
  res.push({
    action: "create",
    file_path: "CompatibilityRequirements.txt",
    content,
    encoding: "text",
  });
  return res;
};

export const getGitlabBodyForDurationText = (req: object) => {
  const res: ICommitAction[] = [];
  const content = JSON.stringify(req);
  res.push({
    action: "create",
    file_path: "Duration.txt",
    content,
    encoding: "text",
  });
  return res;
};

export const getGitlabBodyForExperimentLanguage = (
  language: string,
  languageDirection = "ltr",
  phrasesColumnName = "",
) => {
  const res: ICommitAction[] = [];
  // _phrasesColumnName is recorded so the compiler can show it (below
  // _language) when a previously compiled study is viewed.
  const content = `const experimentLanguage = "${language}";\nconst experimentLanguageDirection = "${languageDirection}";\nconst experimentPhrasesColumnName = "${phrasesColumnName}";`;
  res.push({
    action: "create",
    file_path: "js/experimentLanguage.js",
    content,
    encoding: "text",
  });
  return res;
};

// helper
export const updateSwalUploadingCount = (count: number, totalCount: number) => {
  const progressCount = document.getElementById("uploading-count");

  if (progressCount)
    (progressCount as HTMLSpanElement).innerHTML = `${Math.round(
      Math.min((count + 1) / (totalCount + 1), 1) * 100,
    )}`;
};

/**
 * Gathers all threshold core file commit actions (without committing).
 * Calls onFileReady() for each file prepared, to drive progress reporting.
 */
export const gatherThresholdCoreFileActions = async (
  user: User,
  onFileReady?: () => void,
): Promise<ICommitAction[]> => {
  const allActions: ICommitAction[] = [];

  // Thin repository ("hostedRuntime" optimization, compileMode.ts): the
  // runtime is loaded from the immutable npm version the build published
  // (jsDelivr) instead of being copied in. The published deploy's date still
  // goes to CompatibilityRequirements.txt as it always has. Until the build
  // publishes, or if the hosted runtime cannot be established, the classic
  // full copy is uploaded.
  if (optimizationOn("hostedRuntime")) {
    const [deploy, release] = await Promise.all([
      fetchCompilerDeploy(),
      resolveHostedRuntime(),
    ]);
    if (release) {
      console.info(
        `[EasyEyes] Thin repository: runtime loaded from ${release.baseUrl}`,
      );
      allActions.push(
        ...gatherHostedRuntimeActions(
          release,
          Boolean(user.currentExperiment?._stepperBool),
          onFileReady,
          deploy?.publishedAt,
        ),
      );
      allActions.push(
        ...(await gatherGeneratedFileActions(
          user,
          deploy?.publishedAt ?? null,
          onFileReady,
        )),
      );
      return allActions;
    }
  }

  // With the runtime file cache, one Netlify probe serves both the cache key
  // and the CompatibilityRequirements.txt date; otherwise that file fetches
  // the date itself, as before.
  const deployStamp = optimizationOn("runtimeFileCache")
    ? await fetchCompilerDeployStamp()
    : undefined;

  // Core threshold files
  const coreActions = await getGitlabBodyForThreshold(
    0,
    _loadFiles.length - 1,
    user,
    deployStamp ?? null,
  );
  allActions.push(...coreActions);
  for (let i = 0; i < coreActions.length; i++) onFileReady?.();

  allActions.push(
    ...(await gatherGeneratedFileActions(user, deployStamp, onFileReady)),
  );

  return allActions;
};

/**
 * The files the compiler generates for this experiment (compatibility
 * requirements, Typekit kit, durations, experiment language) — everything in
 * gatherThresholdCoreFileActions except the runtime itself. Used on its own
 * where the runtime is served from elsewhere (the Studio's preview).
 */
export const gatherGeneratedFileActions = async (
  user: User,
  deployStamp?: string | null,
  onFileReady?: () => void,
): Promise<ICommitAction[]> => {
  const allActions: ICommitAction[] = [];

  // Compatibility requirements file
  const compatActions = await getGitlabBodyForCompatibilityRequirementFile(
    compatibilityRequirements.parsedInfo,
    deployStamp,
  );
  allActions.push(...compatActions);
  onFileReady?.();

  // Typekit kit file
  if (typekit.kitId !== "") {
    const typekitActions = await getGitlabBodyForTypekitKit(typekit.kitId);
    allActions.push(...typekitActions);
    onFileReady?.();
  }

  // Duration file
  const durationActions = getGitlabBodyForDurationText(durations);
  allActions.push(...durationActions);
  onFileReady?.();

  // Experiment language file
  const experimentLanguage =
    user.currentExperiment?._language ??
    (getGlossary()["_language"]?.default as string) ??
    DEFAULT_EXPERIMENT_LANGUAGE;
  const languageDirection = user.currentExperiment?.languageDirection ?? "ltr";
  const phrasesColumnName = user.currentExperiment?._phrasesColumnName ?? "";
  const langActions = getGitlabBodyForExperimentLanguage(
    experimentLanguage,
    languageDirection,
    phrasesColumnName,
  );
  allActions.push(...langActions);
  onFileReady?.();

  return allActions;
};

/**
 * @deprecated Use gatherThresholdCoreFileActions + pushCommits instead.
 * Kept for backward compatibility with tests.
 */
export const createThresholdCoreFilesOnRepo = async (
  gitlabRepo: Repository,
  user: User,
  uploadedFileCount: { current: number },
  totalFileCount: number,
): Promise<any> => {
  totalFileCount += 3; // compatibility, duration, experimentLanguage
  const actions = await gatherThresholdCoreFileActions(user, () => {
    uploadedFileCount.current++;
    updateSwalUploadingCount(uploadedFileCount.current, totalFileCount);
  });
  const result = await pushCommits(
    user,
    gitlabRepo,
    actions,
    commitMessages.thresholdCoreFileUploaded,
    defaultBranch,
  );
  return [result];
};

/**
 * Gathers user-uploaded file commit actions (without committing).
 */
export const gatherUserUploadedFileActions = async (
  repoFiles: ThresholdRepoFiles,
  onFileReady?: () => void,
): Promise<ICommitAction[]> => {
  const commitActionList: ICommitAction[] = [];

  // add experiment file to root
  let fileData = "";
  if (repoFiles.experiment!.name.includes(".csv")) {
    fileData = await getFileTextData(repoFiles.experiment!);
  } else {
    fileData = (await readXLSXFile(repoFiles.experiment!)) as string;
  }

  commitActionList.push({
    action: "create",
    file_path: repoFiles.experiment!.name,
    content: fileData as string,
  });
  onFileReady?.();

  if (repoFiles.experiment!.name.includes(".xlsx")) {
    try {
      const sourceWorkbook = await getBase64Data(repoFiles.experiment!);
      commitActionList.push({
        action: "create",
        file_path: SOURCE_FORMATTING_PATH,
        content: await extractWorkbookFormatting(sourceWorkbook),
        encoding: "text",
      });
    } catch (error) {
      console.warn(
        "Could not preserve XLSX formatting; compilation will continue with values only.",
        error,
      );
    } finally {
      onFileReady?.();
    }
  }

  // add conditions
  for (let i = 0; i < repoFiles.blockFiles.length; i++) {
    const file = repoFiles.blockFiles[i];
    const content: string = await getFileTextData(file);

    commitActionList.push({
      action: "create",
      file_path: `conditions/${file.name}`,
      content,
      encoding: "text",
    });
    onFileReady?.();
  }

  return commitActionList;
};

/**
 * Gathers resource file commit actions (without committing).
 * Fetches resource content from EasyEyesResources repo or archive.
 */
export const gatherRequestedResourceActions = async (
  user: User,
  isCompiledFromArchiveBool: boolean,
  archivedZip: File | null,
  onFileReady?: () => void,
): Promise<ICommitAction[]> => {
  if (
    !userRepoFiles.requestedFonts ||
    !userRepoFiles.requestedForms ||
    !userRepoFiles.requestedTexts ||
    !userRepoFiles.requestedFolders ||
    !userRepoFiles.requestedImages ||
    !userRepoFiles.requestedCode ||
    !userRepoFiles.requestedImpulseResponses ||
    !userRepoFiles.requestedFrequencyResponses
  )
    throw new Error("Requested resource names are undefined.");

  let easyEyesResourcesRepo = await searchProjectByName(
    user,
    resourcesRepoName,
  );
  if (!easyEyesResourcesRepo) {
    await retryWithCondition(
      async () => await createResourcesRepo(user),
      async (_repo) => {
        const found = await searchProjectByName(user, resourcesRepoName);
        if (found) return true;
        throw new Error(
          "Test condition failed, gatherRequestedResourceActions->createResourcesRepo.",
        );
      },
    );
    easyEyesResourcesRepo = await searchProjectByName(user, resourcesRepoName);
  }
  if (!easyEyesResourcesRepo)
    throw new Error(
      "EasyEyesResources repository not found. Please ensure it exists on Pavlovia and try again.",
    );

  const commitActionList: ICommitAction[] = [];

  const resourceTypeMap: Record<string, string[]> = {
    fonts: userRepoFiles.requestedFonts,
    forms: userRepoFiles.requestedForms,
    texts: userRepoFiles.requestedTexts,
    folders: userRepoFiles.requestedFolders || [],
    images: userRepoFiles.requestedImages || [],
    code: userRepoFiles.requestedCode || [],
    impulseResponses: userRepoFiles.requestedImpulseResponses || [],
    frequencyResponses: userRepoFiles.requestedFrequencyResponses || [],
    targetSoundLists: userRepoFiles.requestedTargetSoundLists || [],
    phrases: userRepoFiles.requestedPhrases || [],
  };

  const resourcesClient = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (!resourcesClient) throw new Error("Not authenticated");

  let archiveEntries: FlattenedZipEntry[] | null = null;
  if (isCompiledFromArchiveBool && archivedZip) {
    const zip = await new JSZip().loadAsync(archivedZip);
    archiveEntries = flattenZipEntries(zip);
  }

  const missingResources: string[] = [];

  // Read one requested resource. When it is absent the miss is recorded in
  // missingResources and null returned; the compile fails below — the
  // compile-time presence checks should have caught it, and an experiment
  // must never ship with a silently missing resource.
  const readResource = async (
    resourceType: string,
    fileName: string,
  ): Promise<ICommitAction | null> => {
    let content = "";
    if (archiveEntries) {
      const match = archiveEntries.find((e) => e.name === fileName);
      if (!match) {
        missingResources.push(`${resourceType}/${fileName}`);
        return null;
      }
      const arrayBuffer = await match.entry.async("arraybuffer");
      const fileObject = new File([new Blob([arrayBuffer])], fileName);
      const useBase64 = !acceptableResourcesExtensionsOfTextDataType.includes(
        getFileExtension(fileObject),
      );
      content = useBase64
        ? await getBase64Data(fileObject)
        : await getFileTextData(fileObject);
    } else {
      const resourcesRepoFilePath = encodeGitlabFilePath(
        `${resourceType}/${fileName}`,
      );

      content =
        resourceType === "texts"
          ? await getTextFileDataFromGitLab(
              parseInt(easyEyesResourcesRepo.id),
              resourcesRepoFilePath,
              resourcesClient,
            )
          : await getBase64FileDataFromGitLab(
              parseInt(easyEyesResourcesRepo.id),
              resourcesRepoFilePath,
              resourcesClient,
            );
    }

    const isMissing =
      !content ||
      content.trim().indexOf(`{"message":"404 File Not Found"}`) !== -1;
    if (isMissing) {
      // The compile-time presence check validated this name; a fetch miss
      // means it vanished since (or the listing lied). Never ship the
      // experiment without it.
      missingResources.push(`${resourceType}/${fileName}`);
      return null;
    }

    onFileReady?.();
    return {
      action: "create",
      file_path: `${resourceType}/${fileName}`,
      content,
      encoding: resourceType === "texts" ? "text" : "base64",
    };
  };

  // Each resource is an independent download from EasyEyesResources. With the
  // "runtimeFileCache" optimization they run concurrently; otherwise one
  // after another, as before. The commit keeps the resource-type / requested
  // order either way.
  const requested = Object.entries(resourceTypeMap).flatMap(
    ([resourceType, requestedFiles]) =>
      requestedFiles.map((fileName) => [resourceType, fileName] as const),
  );
  if (optimizationOn("runtimeFileCache")) {
    const actions = await Promise.all(
      requested.map(([resourceType, fileName]) =>
        readResource(resourceType, fileName),
      ),
    );
    for (const action of actions) if (action) commitActionList.push(action);
  } else {
    for (const [resourceType, fileName] of requested) {
      const action = await readResource(resourceType, fileName);
      if (action) commitActionList.push(action);
    }
  }

  if (missingResources.length > 0)
    throw new MissingResourcesError(
      missingResources,
      isCompiledFromArchiveBool ? "archive" : "EasyEyesResources repository",
    );

  return commitActionList;
};

// Fetch a single phrase file by exact name from the scientist's
// EasyEyesResources `phrases/` folder. Returns null if the file is absent or
// the repo/client is unavailable; the compiler surfaces the missing-file error.
export const fetchPhraseFileFromResources = async (
  user: User,
  fileName: string,
): Promise<File | null> => {
  try {
    const dlClient = GitLabOAuthClient.loadFromStorage(
      getAuthConfig().clientId,
      getAuthConfig().redirectUri,
    );
    if (!dlClient) return null;
    const resourcesRepo = await searchProjectByName(user, resourcesRepoName);
    if (!resourcesRepo) return null;
    const base64 = await getBase64FileDataFromGitLab(
      parseInt(resourcesRepo.id),
      `phrases/${fileName}`,
      dlClient,
    );
    if (!base64) return null;
    const bytes = Uint8Array.from(Buffer.from(base64, "base64"));
    return new File([bytes], fileName);
  } catch {
    return null;
  }
};

/**
 * Retitle the open step dialog. With the "singleProgressUi" optimization
 * (compileMode.ts) the open dialog is the Studio's own progress dialog, which
 * follows the recorded phases; the step titles must not overwrite it.
 */
export const manuallySetSwalTitle = (title: string) => {
  if (optimizationOn("singleProgressUi")) return false;
  const swal2Title = document.getElementById("swal2-title");
  if (!swal2Title) return false;
  swal2Title.innerHTML = title;
  return true;
};

const _reportCreatePavloviaExperimentCurrentStep = (
  stepMessage: string,
  isUploading: boolean = false,
) => {
  console.log(`[Create Pavlovia Experiment] ${stepMessage}`);
  // See manuallySetSwalTitle: the Studio's progress dialog keeps its content.
  if (optimizationOn("singleProgressUi")) return;
  const swal2HtmlContainer = document.getElementById("swal2-html-container");
  const uploadingCount = `<p style="display: ${
    isUploading ? "block" : "none"
  }"><span id="uploading-count">0</span>%</p>`;
  manuallySetSwalTitle(stepMessage);
  if (swal2HtmlContainer) {
    swal2HtmlContainer.innerHTML = uploadingCount;
  }
};

const _createExperimentTask_checkStartingState = async (user: User) => {
  if (user.id === undefined) {
    return false;
  }
  if (userRepoFiles.blockFiles.length == 0) {
    return false;
  }
  return true;
};
const NAME_CONFLICT_RETRY_CAP = 10;

function incrementNameSuffix(name: string): string {
  const match = name.match(/^(.*?)(\d+)$/);
  return match ? match[1] + (parseInt(match[2], 10) + 1) : name + "2";
}

const getExperimentReplacementDeleteActions = async (
  user: User,
  repoId: string,
): Promise<ICommitAction[]> => {
  const existingFiles = await getFilesFromRepo(user, repoId, "", "data");
  return existingFiles.map((file) => ({
    action: "delete" as const,
    file_path: file.path,
  }));
};

/**
 * Prepares the repo for upload. For new repos, creates an empty repo with
 * auto-increment retry if the name is already taken (up to 10 attempts).
 * For reused repos, returns the repo and delete actions for old files
 * (to be combined with create actions in a single atomic commit).
 */
export const _createExperimentTask_prepareRepo = async (
  user: User,
  projectName: string,
): Promise<{ repo: any; repoName: string; deleteActions: ICommitAction[] }> => {
  const existingRepo = await searchProjectByName(user, projectName);

  if (user.currentExperiment._pavloviaNewStudyBool || !existingRepo) {
    let currentName = projectName;
    for (let attempt = 0; attempt < NAME_CONFLICT_RETRY_CAP; attempt++) {
      try {
        const newRepo = await createEmptyRepo(currentName, user);
        return { repo: newRepo, repoName: currentName, deleteActions: [] };
      } catch (err) {
        if (err instanceof NameConflictError) {
          currentName = incrementNameSuffix(currentName);
          continue;
        }
        throw err;
      }
    }
    throw new Error(
      `Could not create experiment repository: all ${NAME_CONFLICT_RETRY_CAP} name attempts were already taken on Pavlovia.`,
    );
  }

  // Reusing existing repo — gather delete actions for old files (except data/)
  const deleteActions = await getExperimentReplacementDeleteActions(
    user,
    existingRepo.id,
  );

  return { repo: existingRepo, repoName: projectName, deleteActions };
};
type GatheredCommitActions = [
  core: ICommitAction[],
  user: ICommitAction[],
  resources: ICommitAction[],
];

/**
 * Everything that goes into the experiment repository, gathered (not yet
 * committed). Independent of the repository itself, so it can run while the
 * repository is being created.
 */
export const gatherAllCommitActions = (
  user: User,
  isCompiledFromArchiveBool: boolean,
  archivedZip: any,
  onFileReady?: () => void,
): Promise<GatheredCommitActions> =>
  Promise.all([
    gatherThresholdCoreFileActions(user, onFileReady),
    gatherUserUploadedFileActions(userRepoFiles, onFileReady),
    gatherRequestedResourceActions(
      user,
      isCompiledFromArchiveBool,
      archivedZip,
      onFileReady,
    ),
  ]);

export const _createExperimentTask_uploadFiles = async (
  user: User,
  newRepo: any,
  isCompiledFromArchiveBool: boolean,
  archivedZip: File | null,
  deleteActions: ICommitAction[],
  callback: (newRepo: any, experimentUrl: string, serviceUrl: string) => void,
  operationContext: any,
  // Actions already being gathered (started before the repository existed);
  // omit to gather them here.
  preparedActions?: Promise<GatheredCommitActions>,
) => {
  // Estimate total file count for progress
  const totalFileCount =
    _loadFiles.length +
    3 + // compatibility, duration, experimentLanguage
    (typekit.kitId !== "" ? 1 : 0) +
    1 + // experiment file
    (userRepoFiles.experiment?.name.includes(".xlsx") ? 1 : 0) +
    userRepoFiles.blockFiles.length +
    userRepoFiles.requestedFonts.length +
    userRepoFiles.requestedForms.length +
    userRepoFiles.requestedTexts.length +
    (userRepoFiles.requestedFolders?.length ?? 0) +
    (userRepoFiles.requestedImages?.length ?? 0) +
    (userRepoFiles.requestedCode?.length ?? 0);

  let preparedCount = 0;

  const reportPrepareProgress = () => {
    preparedCount++;
    updateSwalUploadingCount(
      Math.floor((preparedCount / totalFileCount) * 50), // 0-50% for preparation
      100,
    );
  };

  try {
    // With "singleProgressUi" (compileMode.ts) the compile is shown by one
    // continuous progress view and no step dialog is open; Swal.showLoading()
    // would open an empty one. The step reports below then only log — their
    // dialog elements do not exist — while the recorded phases drive the view.
    if (!optimizationOn("singleProgressUi"))
      // @ts-ignore
      Swal.showLoading();

    // Phase 1: Gather all commit actions
    _reportCreatePavloviaExperimentCurrentStep("Preparing files ...", true);

    const [coreActions, userActions, resourceActions] =
      await (preparedActions ??
        gatherAllCommitActions(
          user,
          isCompiledFromArchiveBool,
          archivedZip,
          reportPrepareProgress,
        ));

    const expUrl = `https://run.pavlovia.org/${user.username}/${newRepo.path}`;
    const serviceUrl =
      user.currentExperiment.participantRecruitmentServiceName == "Prolific"
        ? expUrl +
          "?participant={{%PROLIFIC_PID%}}&study_id={{%STUDY_ID%}}&session={{%SESSION_ID%}}"
        : expUrl;
    const prolificConfigAction: ICommitAction = {
      action: "create",
      file_path: PROLIFIC_STUDY_CONFIG_PATH,
      content: JSON.stringify(
        createProlificStudyConfig(user.currentExperiment, {
          experimentUrl: createProlificExperimentUrl(expUrl),
        }),
        null,
        2,
      ),
    };

    // Combine: delete old files (if reusing repo) + create all new files
    const allActions: ICommitAction[] = [
      ...deleteActions,
      ...coreActions,
      ...userActions,
      ...resourceActions,
      prolificConfigAction,
    ];
    recordUploadPhase(operationContext, "files-prepared", {
      projectId: newRepo.id,
      actionCount: allActions.length,
      coreActionCount: coreActions.length,
      userActionCount: userActions.length,
      resourceActionCount: resourceActions.length,
    });

    // Phase 2: Upload in as few commits as possible
    _reportCreatePavloviaExperimentCurrentStep("Uploading ...", true);
    updateSwalUploadingCount(50, 100); // Start upload phase at 50%

    const chunks = splitCommitActionsBySize(allActions);
    for (let i = 0; i < chunks.length; i++) {
      recordUploadPhase(operationContext, "commit-requested", {
        projectId: newRepo.id,
        chunkIndex: i,
        chunkCount: chunks.length,
        actionCount: chunks[i].length,
      });
      await pushCommits(
        user,
        { id: newRepo.id },
        chunks[i],
        deleteActions.length > 0
          ? "♻️ replace experiment files"
          : commitMessages.thresholdCoreFileUploaded,
        defaultBranch,
      );
      // Progress from 50% to 100% across chunks
      updateSwalUploadingCount(
        50 + Math.floor(((i + 1) / chunks.length) * 50),
        100,
      );
    }

    // Commits landed — clear stale empty-repo flags from the creation
    // response so Running.js doesn't skip activation (isEmptyRepository).
    newRepo.empty_repo = false;
    newRepo.default_branch = newRepo.default_branch ?? defaultBranch;

    await setExperimentSaveFormat(user, newRepo);
    recordUploadPhase(operationContext, "upload-completed", {
      projectId: newRepo.id,
      chunkCount: chunks.length,
    });

    callback(newRepo, expUrl, serviceUrl);
    return true;
  } catch (error) {
    operationContext.lastFailure = {
      error,
      phase: "file-upload",
      details: {
        projectId: newRepo.id,
        ...sentry.getHttpErrorDetails(error),
      },
    };
    return false;
  }
};

export const createPavloviaExperiment = async (
  user: User,
  projectName: string,
  callback: (newRepo: any, experimentUrl: string, serviceUrl: string) => void,
  isCompiledFromArchiveBool: boolean,
  archivedZip: File | null,
  operationContext?: any,
) => {
  const context = operationContext ?? {
    operation: "pavlovia-upload",
    operationId:
      globalThis.crypto?.randomUUID?.() ??
      `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
    projectName,
  };
  // Swal.showLoading();
  const isStartingStateValid =
    await _createExperimentTask_checkStartingState(user);
  if (!isStartingStateValid) {
    sentry.captureCompilerFailure(
      new Error("Pavlovia upload starting state invalid"),
      context,
      "starting-state-validation",
      {
        hasUserId: user.id !== undefined,
        compiledFileCount: userRepoFiles.blockFiles.length,
      },
      "user-correctable",
    );
    Swal.fire({
      icon: "error",
      title: `Failed to create Pavlovia experiment, starting state invalid.`,
      text: `We ran into trouble creating your experiment. Please try refreshing the page and starting again.`,
    });
    return false;
  }

  try {
    _reportCreatePavloviaExperimentCurrentStep("Initializing ...");
    _reportCreatePavloviaExperimentCurrentStep("Creating ...");
    recordUploadPhase(context, "repository-creation-requested", {
      projectName,
    });
    // The files to upload do not depend on the repository, so with the
    // "overlapMetadataCalls" optimization they are gathered while it is being
    // created. A failure surfaces when the upload awaits them (and is retried
    // there); the no-op catch only prevents an unhandled-rejection report if
    // repository creation fails first.
    const preparedActions = optimizationOn("overlapMetadataCalls")
      ? gatherAllCommitActions(user, isCompiledFromArchiveBool, archivedZip)
      : undefined;
    preparedActions?.catch(() => {});
    const { repo: newRepo, deleteActions } =
      await _createExperimentTask_prepareRepo(user, projectName);
    if (!newRepo) {
      throw new Error("Repository preparation returned no repository");
    }
    context.projectId = newRepo.id;
    recordUploadPhase(context, "repository-created", {
      projectId: newRepo.id,
      replacingFileCount: deleteActions.length,
    });

    let uploadAttempt = 0;
    const result = await retryWithCondition(
      async () => {
        delete context.lastFailure;
        const actionsToDelete =
          uploadAttempt === 0
            ? deleteActions
            : await getExperimentReplacementDeleteActions(user, newRepo.id);
        uploadAttempt++;
        return _createExperimentTask_uploadFiles(
          user,
          newRepo,
          isCompiledFromArchiveBool,
          archivedZip,
          actionsToDelete,
          callback,
          context,
          // Only the first attempt can use the early gathering; a retry
          // gathers afresh.
          uploadAttempt === 1 ? preparedActions : undefined,
        );
      },
      async (result) => {
        if (!result) {
          throw (
            context.lastFailure?.error ??
            new Error("Experiment creation failed")
          );
        }
      },
      MAX_RETRIES,
      false,
    );

    if (!result) {
      Swal.fire({
        icon: "error",
        title: `Failed to create Pavlovia experiment.`,
        text: `We ran into trouble creating your experiment. Please try refreshing the page and starting again.`,
        confirmButtonColor: "#666",
      });
    }
    return Boolean(result);
  } catch (error) {
    Swal.close(); // Close any loading modals
    Swal.fire({
      icon: "error",
      title: `Failed to create Pavlovia experiment.`,
      text:
        error instanceof MissingResourcesError
          ? error.userMessage
          : error instanceof IllegalRepoNameError
          ? error.message
          : `We ran into trouble creating your experiment. This may be due to network issues or the project already existing. Please try refreshing the page and starting again.`,
      confirmButtonColor: "#666",
    });
    sentry.captureCompilerFailure(
      error,
      context,
      context.lastFailure?.phase ?? "repository-creation",
      context.lastFailure?.details ?? {
        projectId: context.projectId,
        ...sentry.getHttpErrorDetails(error),
      },
      "external-service",
    );
    return false;
  }
};

/* -------------------------------------------------------------------------- */

// Pavlovia server errors carry a numeric errorCode (60 = CREDIT_NOT_ENOUGH,
// see psychojs GUI._userFriendlyError) and nest their text under `error`.
const PAVLOVIA_CREDIT_NOT_ENOUGH = 60;

const PAVLOVIA_ERROR_TEXT_KEYS = [
  "error",
  "message",
  "detail",
  "details",
  "description",
  "reason",
];

const collectPavloviaErrorText = (value: unknown, depth = 0): string[] => {
  if (typeof value === "string") return [value];
  if (!value || typeof value !== "object" || depth > 4) return [];
  return PAVLOVIA_ERROR_TEXT_KEYS.flatMap((key) =>
    collectPavloviaErrorText(
      (value as Record<string, unknown>)[key],
      depth + 1,
    ),
  );
};

const hasPavloviaErrorCode = (value: unknown, depth = 0): boolean => {
  if (!value || typeof value !== "object" || depth > 4) return false;
  const code = (value as { errorCode?: unknown }).errorCode;
  if (
    Number(code) === PAVLOVIA_CREDIT_NOT_ENOUGH ||
    code === "CREDIT_NOT_ENOUGH"
  )
    return true;
  return hasPavloviaErrorCode((value as { error?: unknown }).error, depth + 1);
};

export const isPavloviaCreditRejection = (
  status: number,
  body: unknown,
): boolean =>
  status === 402 ||
  hasPavloviaErrorCode(body) ||
  collectPavloviaErrorText(body).some((text) => /\bcredits?\b/i.test(text));

const readPavloviaBody = async (response: Response): Promise<any> => {
  const text = await response.text().catch(() => "");
  try {
    return JSON.parse(text);
  } catch {
    return text ? { message: text } : {};
  }
};

const pavloviaErrorMessage = (body: any): string =>
  collectPavloviaErrorText(body).join(" ").trim();

export const runExperiment = async (
  user: User,
  newRepo: Repository,
  experimentUrl: string,
) => {
  const runClient = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (runClient) {
    await runClient.ensureValidToken();
    user.accessToken = runClient.getAccessToken();
  }
  const maxRetries = 3;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const running = await fetch(
        "https://pavlovia.org/api/v2/experiments/" + newRepo.id + "/status",
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            oauthToken: user.accessToken,
          },
          body: JSON.stringify({
            newStatus: "RUNNING",
            recruitment: {
              policy: { type: "URL", url: experimentUrl },
            },
          }),
        },
      );

      // Transient server errors — retry
      if (
        !running.ok &&
        [500, 502, 503, 429].includes(running.status) &&
        attempt < maxRetries - 1
      ) {
        await wait(getRetryDelayMs(attempt));
        continue;
      }

      const body = await readPavloviaBody(running);
      if (running.ok && body?.newStatus === "RUNNING") return body;

      console.warn(
        `[Pavlovia activation] Pavlovia did not set the study to RUNNING (HTTP ${running.status}).`,
        body,
      );
      if (isPavloviaCreditRejection(running.status, body)) {
        return { activationFailure: "insufficient-credits" as const };
      }

      await Swal.fire({
        icon: "error",
        title: `Failed to change mode.`,
        text: `We failed to change your study mode to RUNNING (${
          running.status
        }). ${
          pavloviaErrorMessage(body) ||
          "Please try to refresh the status in a while, or refresh the page to start again."
        }`,
        confirmButtonColor: "#666",
      });
      return null;
    } catch (error) {
      if (attempt < maxRetries - 1) {
        await wait(getRetryDelayMs(attempt));
        continue;
      }
      await Swal.fire({
        icon: "error",
        title: `Failed to change mode.`,
        text: `We failed to change your study mode to RUNNING. There might be a problem when uploading it, or the Pavlovia server is down. Please try to refresh the status in a while, or refresh the page to start again.`,
        confirmButtonColor: "#666",
      });
      return null;
    }
  }
  return null;
};

/** Pavlovia's record of the study: `{ experiment, credits, ... }`. */
const getPavloviaExperimentRecord = async (user: User, newRepo: Repository) => {
  const statusClient = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (statusClient) {
    await statusClient.ensureValidToken();
    user.accessToken = statusClient.getAccessToken();
  }
  const running = await fetch(
    "https://pavlovia.org/api/v2/experiments/" + newRepo.id,
    {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        oauthToken: user.accessToken,
      },
    },
  );
  return running.json();
};

export const getExperimentStatus = async (user: User, newRepo: Repository) => {
  const result = await getPavloviaExperimentRecord(user, newRepo);
  return result.experiment.status2;
};

/**
 * Whether Pavlovia will refuse participants for lack of credit. Pavlovia
 * accepts RUNNING without credit and only checks when a participant opens a
 * session, so status2 alone can't tell. A study runs on an unexpired
 * institutional license (runMode LICENSE) or on credits assigned to it.
 * `nbAvailableCredits` is the account's unassigned pool, not this study's.
 */
export const pavloviaCreditDecision = (
  record: any,
  now = new Date(),
): { needsCredit: boolean; reason: string } => {
  const experiment = record?.experiment;
  if (!experiment)
    return { needsCredit: false, reason: "Pavlovia returned no study record" };
  const license = experiment.license;
  const licenseExpired =
    !!license?.expirationDate && new Date(license.expirationDate) < now;
  const licenseName = license?.institutionName ?? "institutional";
  if (
    license &&
    !licenseExpired &&
    (experiment.runMode === "LICENSE" || experiment.runMode == null)
  )
    return {
      needsCredit: false,
      reason: `covered by the ${licenseName} license until ${license.expirationDate}`,
    };
  const assigned = Number(record?.credits?.nbAssignedCredits);
  const reserved = Number(record?.credits?.nbReservedCredits) || 0;
  if (!Number.isFinite(assigned))
    return {
      needsCredit: false,
      reason: "Pavlovia sent no credit numbers, so EasyEyes cannot tell",
    };
  if (assigned > 0 || reserved > 0)
    return {
      needsCredit: false,
      reason: `${assigned} credit(s) assigned to this study`,
    };
  const noLicense = !license
    ? "no institutional license"
    : licenseExpired
    ? `the ${licenseName} license expired on ${license.expirationDate}`
    : `running mode is ${experiment.runMode}, not LICENSE`;
  return {
    needsCredit: true,
    reason: `${noLicense}, and no credits are assigned to this study`,
  };
};

export const pavloviaRecordNeedsCredit = (record: any, now = new Date()) =>
  pavloviaCreditDecision(record, now).needsCredit;

export const getPavloviaNeedsCredit = async (
  user: User,
  newRepo: Repository,
): Promise<boolean> => {
  const record = await getPavloviaExperimentRecord(user, newRepo);
  const { needsCredit, reason } = pavloviaCreditDecision(record);
  // Log only these fields: the record also carries the user's oauthToken.
  console.log(
    `[Pavlovia credit] Study ${newRepo.id}: ${
      needsCredit ? "NEEDS CREDIT" : "can run"
    }, ${reason}.`,
    {
      status2: record?.experiment?.status2,
      runMode: record?.experiment?.runMode,
      license: record?.experiment?.license
        ? {
            institutionName: record.experiment.license.institutionName,
            expirationDate: record.experiment.license.expirationDate,
            approvals: record.experiment.license.approvals,
          }
        : null,
      credits: record?.credits ?? null,
    },
  );
  return needsCredit;
};

export const setExperimentSaveFormat = async (
  user: User,
  newRepo: Repository,
) => {
  const saveFormatClient = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (saveFormatClient) {
    await saveFormatClient.ensureValidToken();
    user.accessToken = saveFormatClient.getAccessToken();
  }
  const isDatabaseDefaultString = getGlossary()
    ["_pavlovia_Database_ResultsFormatBool"].default.toString()
    .toLowerCase();
  // @ts-ignore
  const isDatabase = user.currentExperiment._pavlovia_Database_ResultsFormatBool // @ts-ignore
    ? user.currentExperiment._pavlovia_Database_ResultsFormatBool === "TRUE"
      ? true
      : false
    : isDatabaseDefaultString === "true";
  const experiment = await fetch(
    "https://pavlovia.org/api/v2/experiments/" + newRepo.id,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        oauthToken: user.accessToken,
      },
      body: JSON.stringify({
        saveFormat: isDatabase ? "DATABASE" : "CSV",
      }),
    },
  );

  const result = await experiment.json();
};

/* -------------------------------------------------------------------------- */

export const generateAndUploadCompletionURL = async (
  user: User,
  newRepo: any,
  handleUpdateUser: (user: User) => void,
) => {
  const newUser: User = copyUser(user);

  // The selected repository owns these codes. Do not reuse a completion code
  // left in user.currentExperiment by another study.
  if (newRepo?.id) {
    const completionCode = String(
      Math.floor(Math.random() * (999 - 100) + 100),
    );

    const characters =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    let incompatibleCompletionCode = "";
    let abortedCompletionCode = "";
    for (let i = 0; i < 7; i++) {
      const randomIndex = Math.floor(Math.random() * characters.length);
      incompatibleCompletionCode += characters.charAt(randomIndex);
    }

    for (let i = 0; i < 6; i++) {
      const randomIndex = Math.floor(Math.random() * characters.length);
      abortedCompletionCode += characters.charAt(randomIndex);
    }

    if (completionCode !== "") {
      newUser.currentExperiment.participantRecruitmentServiceCode =
        completionCode;

      const completionURL =
        "https://app.prolific.com/submissions/complete?cc=" + completionCode;
      const recruitmentServiceName = "Prolific";
      const prolificWorkspaceModeBool =
        user.currentExperiment.prolificWorkspaceModeBool ?? true;
      let jsonString = `name,${recruitmentServiceName}\ncode,${completionCode}\nurl,${completionURL}\nprolificWorkspace,${prolificWorkspaceModeBool.toString()}`;
      if (incompatibleCompletionCode) {
        jsonString = `name,${recruitmentServiceName}\ncode,${completionCode}\nincompatible-completion-code,${incompatibleCompletionCode}\naborted-completion-code,${abortedCompletionCode}\nurl,${completionURL}\nprolificWorkspace,${prolificWorkspaceModeBool.toString()}`;
      }

      const recruitmentCommitClient = GitLabOAuthClient.loadFromStorage(
        getAuthConfig().clientId,
        getAuthConfig().redirectUri,
      );
      if (!recruitmentCommitClient) throw new Error("Not authenticated");
      newUser.accessToken = recruitmentCommitClient.getAccessToken();
      const existingConfigResponse = await recruitmentCommitClient.apiRequest(
        `/projects/${newRepo.id}/repository/files/recruitmentServiceConfig%2Ecsv?ref=${defaultBranch}`,
        { expectedStatuses: [404] },
      );
      const commitAction = {
        action: existingConfigResponse.ok ? "update" : "create",
        file_path: "recruitmentServiceConfig.csv",
        content: jsonString,
      };
      const commitBody = {
        branch: defaultBranch,
        commit_message: commitMessages.addRecruitmentService,
        actions: [commitAction],
      };

      handleUpdateUser(newUser);

      const commitFile = await recruitmentCommitClient
        .apiRequest(`/projects/${newRepo.id}/repository/commits`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(commitBody),
        })
        .then((response) => response.json())
        .catch((error: any) => {
          throw new Error(
            `Pavlovia could not save the Prolific completion codes. ${
              error.message || String(error)
            }`,
          );
        });

      await commitFile;

      return {
        code: completionCode,
        incompatibleCompletionCode,
        abortedCompletionCode,
      };
    }
  }
};

/**
 * stores prolific study-id on specified gitlab repository
 * @param gitlabRepo target repository
 * @param user gitlabRepo is owned by this user
 */
export const createProlificStudyIdFile = async (
  gitlabRepo: Repository,
  user: User,
  studyId: string,
): Promise<void> => {
  const commitActionList: ICommitAction[] = [];

  commitActionList.push({
    action: "create",
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    file_path: "ProlificStudyId.txt",
    content: studyId,
  });

  try {
    return await pushCommits(
      user,
      gitlabRepo,
      commitActionList,
      commitMessages.addProlificStudyId,
      defaultBranch,
      false,
    );
  } catch (error: any) {
    throw new Error(
      `Pavlovia could not save ProlificStudyId.txt. ${
        error.message || String(error)
      }`,
    );
  }
};

export const getProlificStudyConfig = async (user: User, id: any) => {
  if (!id) return null;

  const client = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (!client) throw new Error("Not authenticated");

  try {
    const encodedPath = encodeGitlabFilePath(PROLIFIC_STUDY_CONFIG_PATH);
    const response = await client.apiRequest(
      `/projects/${id}/repository/files/${encodedPath}/raw?ref=${defaultBranch}`,
      { expectedStatuses: [404] },
    );
    if (!response.ok) return null;

    return JSON.parse(await response.text());
  } catch (error) {
    sentry.captureError(error);
    return null;
  }
};

// fetch prolific study-id
export const getProlificStudyId = async (user: User, id: any) => {
  if (!id) {
    return "";
  }
  const prolificStudyClient = GitLabOAuthClient.loadFromStorage(
    getAuthConfig().clientId,
    getAuthConfig().redirectUri,
  );
  if (!prolificStudyClient) throw new Error("Not authenticated");

  const rawStudy = await prolificStudyClient
    .apiRequest(
      `/projects/${id}/repository/files/ProlificStudyId.txt/raw?ref=master`,
      { expectedStatuses: [404] },
    )
    .catch((error: unknown) => {
      throw new Error(
        `Pavlovia could not read ProlificStudyId.txt. ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    });
  const response = rawStudy?.ok ? await rawStudy.text() : "";

  if (response.includes("404 File Not Found")) return "";
  return response;
};
