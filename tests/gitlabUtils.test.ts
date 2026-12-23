// Heavy browser-only modules must be mocked before gitlabUtils is imported.
jest.mock("sweetalert2", () => ({
  __esModule: true,
  default: {
    fire: jest.fn(),
    close: jest.fn(),
    isVisible: jest.fn(() => false),
    getPopup: jest.fn(),
  },
}));
jest.mock("file-saver", () => ({ saveAs: jest.fn() }));
jest.mock("jszip");
jest.mock("../components/sentry", () => ({
  captureError: jest.fn(),
  captureMessage: jest.fn(),
  captureCompilerFailure: jest.fn(),
  recordCompilerPhase: jest.fn(),
  getHttpErrorDetails: jest.fn((error) => ({
    responseStatus: error?.status,
    responseStatusText: error?.statusText,
    endpoint: error?.endpoint,
    method: error?.method,
  })),
}));
jest.mock("../components/compatibilityCheck", () => ({
  convertLanguageToLanguageCode: jest.fn(),
  getCompatibilityRequirements: jest.fn(() => ({
    compatibilityRequirements: [""],
  })),
}));
jest.mock("../parameters/glossaryRegistry", () => ({
  getGlossary: jest.fn(() => ({})),
}));
jest.mock("../preprocess/files", () => ({ _loadDir: [], _loadFiles: [] }));
jest.mock("../preprocess/global", () => ({
  compatibilityRequirements: { previousParsedInfo: null, previousL: null },
  typekit: { kitId: "" },
}));
jest.mock("../preprocess/getDuration", () => ({
  durations: {},
  padToSameLength: jest.fn(),
}));
jest.mock("../preprocess/fileUtils", () => ({
  assetUsesBase64: jest.fn(),
  encodeGitlabFilePath: jest.fn((p: string) => p),
  getAssetFileContent: jest.fn(),
  getAssetFileContentBase64: jest.fn(),
  getBase64Data: jest.fn(),
  getBase64FileDataFromGitLab: jest.fn(),
  getFileExtension: jest.fn((f: any) => f.name?.split(".").pop() ?? ""),
  getFileTextData: jest.fn(),
  getTextFileDataFromGitLab: jest.fn(),
  readXLSXFile: jest.fn(),
}));
jest.mock("../preprocess/utils", () => ({
  getDateAndTimeString: jest.fn(() => "2024-01-01"),
  isExpTableFile: jest.fn(),
}));
jest.mock("../preprocess/retry", () => ({
  wait: jest.fn().mockResolvedValue(undefined),
  getRetryDelayMs: jest.fn(() => 0),
}));
jest.mock("../preprocess/fetchAllPages", () => ({
  fetchAllPages: jest.fn(),
}));
jest.mock("../preprocess/constants", () => ({
  acceptableExtensions: {},
  acceptableResourcesExtensionsOfTextDataType: [],
  resourcesFileTypes: [],
  resourcesRepoName: "EasyEyesResources",
  ThresholdRepoFiles: class {},
  userRepoFiles: {
    requestedFonts: [],
    requestedForms: [],
    requestedTexts: [],
    requestedFolders: [],
    requestedImages: [],
    requestedCode: [],
    blockFiles: [],
  },
}));
jest.mock("../preprocess/auth/config", () => ({
  getAuthConfig: () => ({ clientId: "test", redirectUri: "http://test" }),
}));
jest.mock("../preprocess/auth/gitlabOAuthClient", () => ({
  GitLabOAuthClient: { loadFromStorage: jest.fn() },
}));
jest.mock("../preprocess/gitlabSearch");
jest.mock("../preprocess/xlsxExport", () => ({
  extractWorkbookFormatting: jest.fn(),
  rebuildStyledWorkbook: jest.fn(),
}));

import * as fs from "fs";
import * as path from "path";
import { GitLabOAuthClient } from "../preprocess/auth/gitlabOAuthClient";
import Swal from "sweetalert2";
import * as gitlabSearch from "../preprocess/gitlabSearch";
import {
  createResourcesRepo,
  createOrUpdateCommonResources,
  createPavloviaExperiment,
  downloadCommonResources,
  gatherUserUploadedFileActions,
  gatherRequestedResourceActions,
  getCommonResourcesNames,
  getCompatibilityRequirementsForProject,
  getDurationForProject,
  getOriginalFileNameForProject,
  setRepoName,
  searchRepoNameMatches,
  runExperiment,
  pavloviaRecordNeedsCredit,
} from "../preprocess/gitlabUtils";
import {
  extractWorkbookFormatting,
  rebuildStyledWorkbook,
} from "../preprocess/xlsxExport";

const mockLoadFromStorage = GitLabOAuthClient.loadFromStorage as jest.Mock;
const mockSearch = gitlabSearch.searchProjectByName as jest.Mock;
const mockSearchMany = gitlabSearch.searchProjectsByName as jest.Mock;

function makeApiClient(responseData: any, status = 201) {
  return {
    apiRequest: jest.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      json: jest.fn().mockResolvedValue(responseData),
      headers: { get: jest.fn().mockReturnValue(null) },
      text: jest.fn().mockResolvedValue(""),
      body: null,
    }),
    getAccessToken: jest.fn().mockReturnValue("tok"),
    ensureValidToken: jest.fn().mockResolvedValue(undefined),
  };
}

function makeUser(overrides: Record<string, any> = {}) {
  return {
    id: "123",
    accessToken: "",
    projectList: Promise.resolve([]),
    initProjectList: jest.fn().mockResolvedValue(undefined),
    currentExperiment: { _pavloviaNewStudyBool: false },
    totalProjectPages: 1,
    ...overrides,
  } as any;
}

beforeEach(() => jest.clearAllMocks());

describe("runExperiment", () => {
  it.each([
    [
      { message: "Insufficient credits assigned to this experiment" },
      403,
      { activationFailure: "insufficient-credits" },
    ],
    [
      { error: "the experiment does not have any assigned credit left" },
      403,
      { activationFailure: "insufficient-credits" },
    ],
    [
      { error: "rejected", errorCode: 60 },
      403,
      { activationFailure: "insufficient-credits" },
    ],
    [
      { context: "when changing status", error: { errorCode: 60 } },
      400,
      { activationFailure: "insufficient-credits" },
    ],
    [
      { newStatus: "INACTIVE", message: "No credits" },
      200,
      { activationFailure: "insufficient-credits" },
    ],
    [{ message: "Forbidden" }, 403, null],
    [{ message: "Forbidden", runMode: "CREDIT" }, 403, null],
  ])(
    "classifies a rejected activation with response %j (HTTP %i)",
    async (body, status, result) => {
      mockLoadFromStorage.mockReturnValue(makeApiClient({}));
      const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
      const fetchMock = jest
        .spyOn(global, "fetch")
        .mockResolvedValue(new Response(JSON.stringify(body), { status }));

      try {
        await expect(
          runExperiment(
            makeUser(),
            { id: 42 } as any,
            "https://run.pavlovia.org/scientist/compiled-study",
          ),
        ).resolves.toEqual(result);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock).toHaveBeenCalledWith(
          "https://pavlovia.org/api/v2/experiments/42/status",
          expect.objectContaining({ method: "PUT" }),
        );
        if (result) expect(Swal.fire).not.toHaveBeenCalled();
        else
          expect(Swal.fire).toHaveBeenCalledWith(
            expect.objectContaining({ title: "Failed to change mode." }),
          );
      } finally {
        fetchMock.mockRestore();
        warn.mockRestore();
      }
    },
  );

  it("returns Pavlovia's reply when the study is set to RUNNING", async () => {
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));
    const fetchMock = jest
      .spyOn(global, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ newStatus: "RUNNING" }), { status: 200 }),
      );
    try {
      await expect(
        runExperiment(makeUser(), { id: 42 } as any, "https://example.test"),
      ).resolves.toEqual({ newStatus: "RUNNING" });
      expect(Swal.fire).not.toHaveBeenCalled();
    } finally {
      fetchMock.mockRestore();
    }
  });
});

describe("pavloviaRecordNeedsCredit", () => {
  const now = new Date("2026-11-24");
  const record = (experiment: any, nbAvailableCredits = 0) => ({
    credits: {
      nbAssignedCredits: nbAvailableCredits,
      nbReservedCredits: 0,
      nbConsumedCredits: 0,
      nbAvailableCredits,
    },
    experiment: { status2: "RUNNING", ...experiment },
  });
  const nyuLicense = {
    licenseId: "license-id",
    institutionName: "New York University",
    expirationDate: "2027-08-24",
  };

  it("lets a study run on an unexpired institutional license without credit", () => {
    expect(
      pavloviaRecordNeedsCredit(
        record({ runMode: "LICENSE", license: nyuLicense }),
        now,
      ),
    ).toBe(false);
  });

  it("needs credit when the license has expired and no credit is available", () => {
    expect(
      pavloviaRecordNeedsCredit(
        record({
          runMode: "LICENSE",
          license: { ...nyuLicense, expirationDate: "2026-01-01" },
        }),
        now,
      ),
    ).toBe(true);
  });

  it("needs credit for a RUNNING credit-mode study with no available credit", () => {
    expect(pavloviaRecordNeedsCredit(record({ runMode: "CREDIT" }), now)).toBe(
      true,
    );
  });

  it("lets a credit-mode study run while credits are assigned to it", () => {
    expect(
      pavloviaRecordNeedsCredit(record({ runMode: "CREDIT" }, 5), now),
    ).toBe(false);
  });

  it("needs credit when the account has purchased credits but none are assigned to this study", () => {
    expect(
      pavloviaRecordNeedsCredit(
        {
          credits: {
            nbAssignedCredits: 0,
            nbReservedCredits: 0,
            nbConsumedCredits: 0,
            nbAvailableCredits: 300,
          },
          experiment: { status2: "RUNNING", runMode: "CREDIT" },
        },
        now,
      ),
    ).toBe(true);
  });

  it("trusts a valid license on a study whose running mode is not set yet", () => {
    expect(
      pavloviaRecordNeedsCredit(
        record({ status2: "INACTIVE", license: nyuLicense }),
        now,
      ),
    ).toBe(false);
  });

  it("does not claim missing credit when Pavlovia reports no credit numbers", () => {
    expect(
      pavloviaRecordNeedsCredit({ experiment: { runMode: "CREDIT" } }, now),
    ).toBe(false);
  });
});

// ─── Cycle 1: createResourcesRepo idempotent pre-flight check ────────────────

describe("createResourcesRepo — idempotent pre-flight check", () => {
  it("returns existing repo without making a POST request", async () => {
    const existing = { id: "42", name: "EasyEyesResources" };
    mockSearch.mockResolvedValue(existing);
    const client = makeApiClient({});
    mockLoadFromStorage.mockReturnValue(client);

    const user = makeUser();
    const result = await createResourcesRepo(user);

    expect(result).toEqual(existing);
    const postCalls: string[] = client.apiRequest.mock.calls
      .filter((c: any[]) => (c[1] as any)?.method === "POST")
      .map((c: any[]) => c[0] as string);
    expect(postCalls.some((url) => url === "/projects")).toBe(false);
  });

  it("calls createEmptyRepo and returns its result when repo does not exist", async () => {
    const created = { id: "99", name: "EasyEyesResources" };
    mockSearch.mockResolvedValue(null);
    mockLoadFromStorage.mockReturnValue(makeApiClient(created, 201));

    const result = await createResourcesRepo(makeUser());

    expect(result).toEqual(created);
  });
});

// ─── Cycle 2: createOrUpdateCommonResources skips creation when repo found ────

describe("createOrUpdateCommonResources — skips creation when repo already exists", () => {
  it("does not call createEmptyRepo when searchProjectByName finds the repo", async () => {
    const existingRepo = { id: "99", name: "EasyEyesResources" };
    mockSearch.mockResolvedValue(existingRepo);

    const client = makeApiClient({ id: "99" });
    mockLoadFromStorage.mockReturnValue(client);

    const user = makeUser();
    // createOrUpdateCommonResources with an empty file list hits only the repo lookup + resource list
    await createOrUpdateCommonResources(user, []);

    // POST /projects must NOT have been called (that would be createEmptyRepo)
    const calls: string[] = client.apiRequest.mock.calls.map(
      (c: any[]) => c[0] as string,
    );
    expect(calls.some((url) => url === "/projects")).toBe(false);
  });
});

describe("createOrUpdateCommonResources — unavailable previous listing", () => {
  afterEach(() => {
    const constants = jest.requireMock("../preprocess/constants") as any;
    constants.resourcesFileTypes = [];
    constants.acceptableExtensions = {};
  });

  it("checks the exact file instead of guessing create versus update", async () => {
    const constants = jest.requireMock("../preprocess/constants") as any;
    constants.resourcesFileTypes = ["fonts"];
    constants.acceptableExtensions = { fonts: ["woff2"] };
    mockSearch.mockResolvedValue({ id: "42", name: "EasyEyesResources" });
    const client = makeApiClient({});
    mockLoadFromStorage.mockReturnValue(client);
    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockRejectedValue(
      Object.assign(new Error("Forbidden"), { status: 403 }),
    );

    await createOrUpdateCommonResources(makeUser(), [
      { name: "Sloan.woff2" } as File,
    ]);

    const fileLookup = client.apiRequest.mock.calls.find(([url]: [string]) =>
      url.includes("/repository/files/fonts/Sloan.woff2"),
    );
    expect(fileLookup?.[1]).toMatchObject({ expectedStatuses: [404] });
    const commitCall = client.apiRequest.mock.calls.find(([url]: [string]) =>
      url.includes("/repository/commits"),
    );
    expect(JSON.parse(commitCall[1].body).actions[0].action).toBe("update");
  });

  it("routes loose WAV/AAC uploads to sounds/", async () => {
    const constants = jest.requireMock("../preprocess/constants") as any;
    constants.resourcesFileTypes = ["sounds"];
    constants.acceptableExtensions = { sounds: ["wav", "aac"] };
    mockSearch.mockResolvedValue({ id: "42", name: "EasyEyesResources" });
    const client = makeApiClient({});
    mockLoadFromStorage.mockReturnValue(client);
    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockResolvedValue([
      { json: jest.fn().mockResolvedValue([]) },
    ]);
    const { getBase64Data } = jest.requireMock("../preprocess/fileUtils");
    (getBase64Data as jest.Mock).mockResolvedValue("YXVkaW8=");

    await createOrUpdateCommonResources(makeUser(), [
      new File(["audio"], "siren.wav"),
    ]);

    const commitCall = client.apiRequest.mock.calls.find(([url]: [string]) =>
      url.includes("/repository/commits"),
    );
    const actions = JSON.parse(commitCall[1].body).actions;
    expect(actions).toEqual([
      expect.objectContaining({
        action: "create",
        file_path: "sounds/siren.wav",
        content: "YXVkaW8=",
        encoding: "base64",
      }),
    ]);
  });
});

describe("getCommonResourcesNames — finds EasyEyesResources via search", () => {
  it("returns empty resources when searchProjectByName returns null", async () => {
    mockSearch.mockResolvedValue(null);

    const result = await getCommonResourcesNames(makeUser());

    expect(result).toEqual({});
    expect(mockSearch).toHaveBeenCalledWith(
      expect.anything(),
      "EasyEyesResources",
    );
  });
});

// ─── Cycle 6: getCompatibilityRequirementsForProject uses search ──────────────

describe("getCompatibilityRequirementsForProject — finds experiment repo via search", () => {
  it("calls searchProjectByName with the experiment repo name", async () => {
    const repo = { id: "77", name: "myExp1" };
    mockSearch.mockResolvedValue(repo);
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));

    await getCompatibilityRequirementsForProject(makeUser(), "myExp1");

    expect(mockSearch).toHaveBeenCalledWith(expect.anything(), "myExp1");
  });
});

// ─── Cycle 7: getDurationForProject uses search ───────────────────────────────

describe("getDurationForProject — finds experiment repo via search", () => {
  it("calls searchProjectByName with the experiment repo name", async () => {
    const repo = { id: "77", name: "myExp1" };
    mockSearch.mockResolvedValue(repo);
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));

    await getDurationForProject(makeUser(), "myExp1");

    expect(mockSearch).toHaveBeenCalledWith(expect.anything(), "myExp1");
  });
});

// ─── Cycle 8: getOriginalFileNameForProject uses search ──────────────────────

describe("getOriginalFileNameForProject — finds experiment repo via search", () => {
  it("calls searchProjectByName with the experiment repo name", async () => {
    const repo = { id: "77", name: "myExp1" };
    mockSearch.mockResolvedValue(repo);
    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockResolvedValue([
      { json: jest.fn().mockResolvedValue([]) },
    ]);

    await getOriginalFileNameForProject(makeUser(), "myExp1");

    expect(mockSearch).toHaveBeenCalledWith(expect.anything(), "myExp1");
  });

  it("captures a structured 404 without changing retrieval control flow", async () => {
    const repo = { id: "533619", name: "emptyExperiment" };
    const error = Object.assign(new Error("404 Tree Not Found"), {
      status: 404,
      statusText: "Not Found",
      endpoint: "/projects/533619/repository/tree/?path=%2E",
      method: "GET",
    });
    const operation = {
      operation: "experiment-retrieval",
      operationId: "operation-404",
    };
    mockSearch.mockResolvedValue(repo);
    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockRejectedValue(error);
    const sentry = jest.requireMock("../components/sentry");

    await expect(
      getOriginalFileNameForProject(makeUser(), "emptyExperiment", operation),
    ).resolves.toBe("");
    expect(sentry.captureCompilerFailure).toHaveBeenCalledWith(
      error,
      operation,
      "repository-tree-requested",
      expect.objectContaining({
        projectId: "533619",
        responseStatus: 404,
        endpoint: "/projects/533619/repository/tree/?path=%2E",
      }),
      "compiler-defect",
    );
  });
});

// ─── Cycle 11: setRepoName (new experiment) uses searchProjectsByName ─────────

describe("setRepoName — new experiment uses searchProjectsByName", () => {
  it("calls searchProjectsByName and returns first suffix not in the result set", async () => {
    // "myExp1" already taken, so the function should return "myExp2"
    mockSearchMany.mockResolvedValue([{ name: "myExp1" }]);

    const user = makeUser({
      currentExperiment: { _pavloviaNewStudyBool: true },
    });
    const result = await setRepoName(user, "myExp");

    expect(mockSearchMany).toHaveBeenCalledWith(user, "myExp");
    expect(result).toBe("myExp2");
  });

  it("uses a search started earlier (searchRepoNameMatches) instead of searching again", async () => {
    mockSearchMany.mockResolvedValue([{ name: "myExp3" }]);
    const user = makeUser({
      currentExperiment: { _pavloviaNewStudyBool: true },
    });

    // The name is used as given; it is not rewritten.
    const matches = searchRepoNameMatches(user, "myExp");
    expect(mockSearchMany).toHaveBeenCalledWith(user, "myExp");

    const result = await setRepoName(user, "myExp", matches);
    expect(mockSearchMany).toHaveBeenCalledTimes(1);
    expect(result).toBe("myExp4");
  });

  it("rejects an illegal spreadsheet name rather than rewriting it", async () => {
    const user = makeUser({
      currentExperiment: { _pavloviaNewStudyBool: true },
    });
    await expect(setRepoName(user, "my Exp!")).rejects.toMatchObject({
      name: "IllegalRepoNameError",
    });
    expect(mockSearchMany).not.toHaveBeenCalled();
  });

  it("does not await user.projectList", async () => {
    mockSearchMany.mockResolvedValue([]);

    const projectListSpy = jest.fn().mockResolvedValue([]);
    const user: any = {
      id: "123",
      accessToken: "",
      get projectList() {
        return projectListSpy();
      },
      initProjectList: jest.fn(),
      currentExperiment: { _pavloviaNewStudyBool: true },
      totalProjectPages: 1,
    };
    await setRepoName(user, "myExp");

    expect(projectListSpy).not.toHaveBeenCalled();
  });

  it("returns max+1 when 100 variants exist with no low numbers", async () => {
    const manyVariants = Array.from({ length: 100 }, (_, i) => ({
      name: `myExp${i + 129}`,
    }));
    mockSearchMany.mockResolvedValue(manyVariants);

    const user = makeUser({
      currentExperiment: { _pavloviaNewStudyBool: true },
    });
    const result = await setRepoName(user, "myExp");

    expect(result).toBe("myExp229");
  });

  it("returns myExp3 when myExp1 and myExp2 exist", async () => {
    mockSearchMany.mockResolvedValue([{ name: "myExp1" }, { name: "myExp2" }]);

    const user = makeUser({
      currentExperiment: { _pavloviaNewStudyBool: true },
    });
    const result = await setRepoName(user, "myExp");

    expect(result).toBe("myExp3");
  });

  it("returns myExp1 when no variants exist", async () => {
    mockSearchMany.mockResolvedValue([]);

    const user = makeUser({
      currentExperiment: { _pavloviaNewStudyBool: true },
    });
    const result = await setRepoName(user, "myExp");

    expect(result).toBe("myExp1");
  });

  it("returns max+1 even when there are gaps in numbering", async () => {
    mockSearchMany.mockResolvedValue([{ name: "myExp1" }, { name: "myExp3" }]);

    const user = makeUser({
      currentExperiment: { _pavloviaNewStudyBool: true },
    });
    const result = await setRepoName(user, "myExp");

    expect(result).toBe("myExp4");
  });

  it("ignores non-numeric suffixes when finding max", async () => {
    mockSearchMany.mockResolvedValue([
      { name: "myExp1abc" },
      { name: "myExp2" },
    ]);

    const user = makeUser({
      currentExperiment: { _pavloviaNewStudyBool: true },
    });
    const result = await setRepoName(user, "myExp");

    expect(result).toBe("myExp3");
  });
});

// ─── Cycle 13: getCommonResourcesNames — parallel fetch ──────────────────────

const resourceTypes = [
  "fonts",
  "forms",
  "texts",
  "folders",
  "sounds",
  "images",
  "code",
  "impulseResponses",
  "frequencyResponses",
  "targetSoundLists",
  "phrases",
] as const;

describe("getCommonResourcesNames — parallel fetch", () => {
  beforeEach(() => {
    (jest.requireMock("../preprocess/constants") as any).resourcesFileTypes =
      resourceTypes;
  });

  afterEach(() => {
    (jest.requireMock("../preprocess/constants") as any).resourcesFileTypes =
      [];
  });

  it("happy path — every type is ready with string names", async () => {
    mockSearch.mockResolvedValue({ id: "42", name: "EasyEyesResources" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));
    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockResolvedValue([
      {
        json: jest.fn().mockResolvedValue([
          {
            name: "resource.bin",
            path: "fonts/resource.bin",
            type: "blob",
          },
        ]),
      },
    ]);

    const result = await getCommonResourcesNames(makeUser());

    expect(result.fonts).toEqual({ kind: "ready", names: ["resource.bin"] });
    for (const type of resourceTypes) {
      expect(result[type].kind).toBe("ready");
      expect(Array.isArray(result[type].names)).toBe(true);
    }
    expect(mockFetchAllPages).toHaveBeenCalledTimes(1);
    expect(mockFetchAllPages.mock.calls[0][0]).toContain("recursive=true");
    expect(mockFetchAllPages.mock.calls[0][2]).toEqual({
      parallel: true,
      maxConcurrent: 4,
    });
  });

  it("whole-tree failure path — every type is failed, none is inventively empty", async () => {
    mockSearch.mockResolvedValue({ id: "42", name: "EasyEyesResources" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));
    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockRejectedValue(new Error("network error"));

    const result = await getCommonResourcesNames(makeUser());

    for (const type of resourceTypes) {
      expect(result[type].kind).toBe("failed");
      expect(result[type]).not.toHaveProperty("names");
    }
  });

  it("treats an empty repository tree as ready-empty for every type", async () => {
    mockSearch.mockResolvedValue({ id: "42", name: "EasyEyesResources" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));
    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockRejectedValue(
      Object.assign(new Error("404 Tree Not Found"), {
        status: 404,
        responseMessage: "404 Tree Not Found",
      }),
    );

    const result = await getCommonResourcesNames(makeUser());

    for (const type of resourceTypes) {
      expect(result[type]).toEqual({ kind: "ready", names: [] });
    }
    expect(mockFetchAllPages).toHaveBeenCalledTimes(1);
  });

  it("does not treat a missing project as an empty resource directory", async () => {
    mockSearch.mockResolvedValue({ id: "42", name: "EasyEyesResources" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));
    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockRejectedValue(
      Object.assign(new Error("404 Project Not Found"), {
        status: 404,
        responseMessage: "404 Project Not Found",
      }),
    );

    const result = await getCommonResourcesNames(makeUser());

    for (const type of resourceTypes) {
      expect(result[type].kind).toBe("failed");
      expect(result[type]).not.toHaveProperty("names");
    }
  });
});

// ─── Cycle 12: setRepoName (reuse) uses searchProjectsByName ─────────────────

describe("setRepoName — reuse mode uses searchProjectsByName", () => {
  it("returns myExp228 when 100 variants exist with no low numbers", async () => {
    const manyVariants = Array.from({ length: 100 }, (_, i) => ({
      name: `myExp${i + 129}`,
    }));
    mockSearchMany.mockResolvedValue(manyVariants);

    const user = makeUser({
      currentExperiment: { _pavloviaNewStudyBool: false },
    });
    const result = await setRepoName(user, "myExp");

    expect(result).toBe("myExp228");
  });

  it("returns myExp1 when one variant exists", async () => {
    mockSearchMany.mockResolvedValue([{ name: "myExp1" }]);

    const user = makeUser({
      currentExperiment: { _pavloviaNewStudyBool: false },
    });
    const result = await setRepoName(user, "myExp");

    expect(mockSearchMany).toHaveBeenCalledWith(user, "myExp");
    expect(result).toBe("myExp1");
  });

  it("returns myExp1 when no variants exist", async () => {
    mockSearchMany.mockResolvedValue([]);

    const user = makeUser({
      currentExperiment: { _pavloviaNewStudyBool: false },
    });
    const result = await setRepoName(user, "myExp");

    expect(result).toBe("myExp1");
  });
});

// ─── Cycle 14: downloadCommonResources — single shared client ─────────────────

const allResourceTypes = [
  "fonts",
  "forms",
  "texts",
  "folders",
  "sounds",
  "images",
  "code",
  "impulseResponses",
  "frequencyResponses",
  "targetSoundLists",
];

function setupDownloadMocks() {
  (jest.requireMock("../preprocess/constants") as any).resourcesFileTypes =
    allResourceTypes;

  const Swal = jest.requireMock("sweetalert2").default;
  Swal.showLoading = jest.fn();
  Swal.fire.mockImplementation(async (opts: any) => {
    if (opts?.didOpen) await opts.didOpen();
  });

  const JSZip = jest.requireMock("jszip") as jest.MockedClass<any>;
  JSZip.mockImplementation(() => ({
    file: jest.fn(),
    generateAsync: jest.fn().mockResolvedValue(null),
  }));

  const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
    "../preprocess/fetchAllPages",
  );
  mockFetchAllPages.mockImplementation((path: string) => {
    if (path.includes("path=%2E"))
      return Promise.resolve([
        { json: jest.fn().mockResolvedValue([{ name: "experiment.csv" }]) },
      ]);
    return Promise.resolve([{ json: jest.fn().mockResolvedValue([]) }]);
  });

  const { getBase64FileDataFromGitLab } = jest.requireMock(
    "../preprocess/fileUtils",
  );
  (getBase64FileDataFromGitLab as jest.Mock).mockResolvedValue("");
}

function teardownDownloadMocks() {
  (jest.requireMock("../preprocess/constants") as any).resourcesFileTypes = [];
}

describe("downloadCommonResources — single shared client", () => {
  beforeEach(setupDownloadMocks);
  afterEach(teardownDownloadMocks);

  it("calls loadFromStorage exactly 3 times regardless of how many resource types exist", async () => {
    mockSearch.mockResolvedValue({ id: "42", name: "myExp" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));

    await downloadCommonResources(makeUser(), "42", "myExp");

    // 1: getOriginalFileNameForProject, 2: dlInnerClient, 3: shared dlClient
    expect(mockLoadFromStorage).toHaveBeenCalledTimes(3);
  });
});

describe("RTF source download", () => {
  beforeEach(setupDownloadMocks);
  afterEach(teardownDownloadMocks);

  const rtfBytes = fs.readFileSync(
    path.join(__dirname, "fixtures/spreadsheets/rtf/libreoffice/one-table.rtf"),
  );

  const listRepositoryRoot = (entries: object[]) => {
    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockImplementation((path: string) =>
      Promise.resolve([
        {
          json: jest
            .fn()
            .mockResolvedValue(path.includes("path=%2E") ? entries : []),
        },
      ]),
    );
  };

  it("finds the .rtf study file, skipping folders, other files, and the recruitment config", async () => {
    mockSearch.mockResolvedValue({ id: "42", name: "myExp" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));
    listRepositoryRoot([
      { name: "recruitmentServiceConfig.csv", type: "blob" },
      { name: "folder.rtf", type: "tree" },
      { name: "README.md", type: "blob" },
      { name: "Experiment.RTF", type: "blob" },
    ]);

    await expect(
      getOriginalFileNameForProject(makeUser(), "myExp"),
    ).resolves.toBe("Experiment.RTF");
  });

  it("copies the stored .rtf bytes into <study>.source.zip", async () => {
    mockSearch.mockResolvedValue({ id: "42", name: "myExp" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));
    listRepositoryRoot([{ name: "experiment.rtf", type: "blob" }]);
    const RealJSZip = jest.requireActual("jszip");
    const realZip = new RealJSZip();
    (jest.requireMock("jszip") as jest.MockedClass<any>).mockImplementation(
      () => ({
        file: (...args: any[]) => realZip.file(...args),
        generateAsync: jest.fn().mockResolvedValue("zip-blob"),
      }),
    );
    const { getBase64FileDataFromGitLab, getTextFileDataFromGitLab } =
      jest.requireMock("../preprocess/fileUtils");
    (getBase64FileDataFromGitLab as jest.Mock).mockImplementation(
      async (_repoId: number, filePath: string) =>
        filePath === "experiment.rtf" ? rtfBytes.toString("base64") : "",
    );
    const { saveAs } = jest.requireMock("file-saver");

    await downloadCommonResources(makeUser(), "42", "myExp");

    expect(getBase64FileDataFromGitLab).toHaveBeenCalledWith(
      42,
      "experiment.rtf",
      expect.anything(),
    );
    expect(getTextFileDataFromGitLab).not.toHaveBeenCalledWith(
      42,
      "experiment.rtf",
      expect.anything(),
    );
    expect(Object.keys(realZip.files)).toEqual(["experiment.rtf"]);
    const zipped: Buffer = await realZip
      .file("experiment.rtf")
      .async("nodebuffer");
    expect(zipped.equals(rtfBytes)).toBe(true);
    expect(saveAs).toHaveBeenCalledWith("zip-blob", "myExp.source.zip");
  });
});

describe("Numbers original-file preservation", () => {
  beforeEach(() => jest.clearAllMocks());

  it.each(["experiment.numbers", "Experiment.NUMBERS"])(
    "stores %s unchanged as base64",
    async (fileName) => {
      const { getBase64Data, readXLSXFile } = jest.requireMock(
        "../preprocess/fileUtils",
      );
      getBase64Data.mockResolvedValue("numbers-document-base64");
      const experiment = new File(["numbers bytes"], fileName);

      const actions = await gatherUserUploadedFileActions({
        experiment,
        blockFiles: [],
      } as any);

      expect(getBase64Data).toHaveBeenCalledWith(experiment);
      expect(readXLSXFile).not.toHaveBeenCalled();
      expect(extractWorkbookFormatting).not.toHaveBeenCalled();
      expect(actions).toEqual([
        {
          action: "create",
          file_path: fileName,
          content: "numbers-document-base64",
          encoding: "base64",
        },
      ]);
    },
  );

  describe("source download", () => {
    beforeEach(setupDownloadMocks);
    afterEach(teardownDownloadMocks);

    const listRepositoryRoot = (entries: object[]) => {
      const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
        "../preprocess/fetchAllPages",
      );
      mockFetchAllPages.mockImplementation((path: string) =>
        Promise.resolve([
          {
            json: jest
              .fn()
              .mockResolvedValue(path.includes("path=%2E") ? entries : []),
          },
        ]),
      );
    };

    it("finds the .numbers study file, skipping folders and the recruitment config", async () => {
      mockSearch.mockResolvedValue({ id: "42", name: "myExp" });
      mockLoadFromStorage.mockReturnValue(makeApiClient({}));
      listRepositoryRoot([
        { name: "recruitmentServiceConfig.csv", type: "blob" },
        { name: "folder.csv", type: "tree" },
        { name: "experiment.numbers", type: "blob" },
      ]);

      await expect(
        getOriginalFileNameForProject(makeUser(), "myExp"),
      ).resolves.toBe("experiment.numbers");
    });

    it("copies the stored .numbers bytes into the source ZIP", async () => {
      mockSearch.mockResolvedValue({ id: "42", name: "myExp" });
      mockLoadFromStorage.mockReturnValue(makeApiClient({}));
      listRepositoryRoot([{ name: "experiment.numbers", type: "blob" }]);
      const zipFile = jest.fn();
      (jest.requireMock("jszip") as jest.MockedClass<any>).mockImplementation(
        () => ({ file: zipFile, generateAsync: jest.fn() }),
      );
      const { getBase64FileDataFromGitLab, getTextFileDataFromGitLab } =
        jest.requireMock("../preprocess/fileUtils");
      (getBase64FileDataFromGitLab as jest.Mock).mockResolvedValue(
        "numbers-document-base64",
      );

      await downloadCommonResources(makeUser(), "42", "myExp");

      expect(getBase64FileDataFromGitLab).toHaveBeenCalledWith(
        42,
        "experiment.numbers",
        expect.anything(),
      );
      expect(getTextFileDataFromGitLab).not.toHaveBeenCalledWith(
        42,
        "experiment.numbers",
        expect.anything(),
      );
      expect(zipFile).toHaveBeenCalledWith(
        "experiment.numbers",
        "numbers-document-base64",
        { base64: true },
      );
    });
  });
});

// Node lacks the FileReader that getBase64Data reads a File with.
class DataUrlFileReader {
  result: string | null = null;
  onload: () => void = () => {};
  onerror: (event: unknown) => void = () => {};
  readAsDataURL(blob: Blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = `data:${
        blob.type || "application/octet-stream"
      };base64,${Buffer.from(buffer).toString("base64")}`;
      this.onload();
    }, this.onerror);
  }
}

describe("ODS original-file preservation", () => {
  const odsBytes = fs.readFileSync(
    path.join(__dirname, "fixtures/spreadsheets/minimal.ods"),
  );

  beforeEach(() => {
    jest.clearAllMocks();
    (globalThis as any).FileReader = DataUrlFileReader;
    const { getBase64Data } = jest.requireMock("../preprocess/fileUtils");
    getBase64Data.mockImplementation(
      jest.requireActual("../preprocess/fileUtils").getBase64Data,
    );
  });

  afterEach(() => {
    delete (globalThis as any).FileReader;
  });

  it.each(["experiment.ods", "Experiment.ODS", "results.xlsx.ods"])(
    "stores %s byte-for-byte as base64, bypassing the XLSX path",
    async (fileName) => {
      const { readXLSXFile, getFileTextData } = jest.requireMock(
        "../preprocess/fileUtils",
      );
      const experiment = new File([odsBytes], fileName);

      const actions = await gatherUserUploadedFileActions({
        experiment,
        blockFiles: [],
      } as any);

      expect(readXLSXFile).not.toHaveBeenCalled();
      expect(getFileTextData).not.toHaveBeenCalled();
      expect(extractWorkbookFormatting).not.toHaveBeenCalled();
      expect(actions).toEqual([
        {
          action: "create",
          file_path: fileName,
          content: expect.any(String),
          encoding: "base64",
        },
      ]);
      expect(Buffer.from(actions[0].content, "base64").equals(odsBytes)).toBe(
        true,
      );
    },
  );

  describe("source download", () => {
    beforeEach(setupDownloadMocks);
    afterEach(teardownDownloadMocks);

    const listRepositoryRoot = (entries: object[]) => {
      const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
        "../preprocess/fetchAllPages",
      );
      mockFetchAllPages.mockImplementation((path: string) =>
        Promise.resolve([
          {
            json: jest
              .fn()
              .mockResolvedValue(path.includes("path=%2E") ? entries : []),
          },
        ]),
      );
    };

    it("finds the .ods study file, skipping folders, other files, and the recruitment config", async () => {
      mockSearch.mockResolvedValue({ id: "42", name: "myExp" });
      mockLoadFromStorage.mockReturnValue(makeApiClient({}));
      listRepositoryRoot([
        { name: "recruitmentServiceConfig.csv", type: "blob" },
        { name: "folder.ods", type: "tree" },
        { name: "README.md", type: "blob" },
        { name: "Experiment.ODS", type: "blob" },
      ]);

      await expect(
        getOriginalFileNameForProject(makeUser(), "myExp"),
      ).resolves.toBe("Experiment.ODS");
    });

    it("copies the stored .ods bytes into <study>.source.zip", async () => {
      mockSearch.mockResolvedValue({ id: "42", name: "myExp" });
      mockLoadFromStorage.mockReturnValue(makeApiClient({}));
      listRepositoryRoot([{ name: "experiment.ods", type: "blob" }]);
      const RealJSZip = jest.requireActual("jszip");
      const realZip = new RealJSZip();
      (jest.requireMock("jszip") as jest.MockedClass<any>).mockImplementation(
        () => ({
          file: (...args: any[]) => realZip.file(...args),
          generateAsync: jest.fn().mockResolvedValue("zip-blob"),
        }),
      );
      const { getBase64FileDataFromGitLab, getTextFileDataFromGitLab } =
        jest.requireMock("../preprocess/fileUtils");
      (getBase64FileDataFromGitLab as jest.Mock).mockImplementation(
        async (_repoId: number, filePath: string) =>
          filePath === "experiment.ods" ? odsBytes.toString("base64") : "",
      );
      const { saveAs } = jest.requireMock("file-saver");

      await downloadCommonResources(makeUser(), "42", "myExp");

      expect(getBase64FileDataFromGitLab).toHaveBeenCalledWith(
        42,
        "experiment.ods",
        expect.anything(),
      );
      expect(getTextFileDataFromGitLab).not.toHaveBeenCalledWith(
        42,
        "experiment.ods",
        expect.anything(),
      );
      expect(Object.keys(realZip.files)).toEqual(["experiment.ods"]);
      const zipped: Buffer = await realZip
        .file("experiment.ods")
        .async("nodebuffer");
      expect(zipped.equals(odsBytes)).toBe(true);
      expect(saveAs).toHaveBeenCalledWith("zip-blob", "myExp.source.zip");
    });
  });
});

describe("RTF original-file preservation", () => {
  const exportedRtf = fs.readFileSync(
    path.join(__dirname, "fixtures/spreadsheets/rtf/libreoffice/accented.rtf"),
  );
  // "Café" with é as a raw Windows-1252 byte, which reading as text mangles.
  const rawByteRtf = Buffer.concat([
    Buffer.from("{\\rtf1\\ansi\\trowd\\pard\\intbl Caf", "latin1"),
    Buffer.from([0xe9]),
    Buffer.from("\\cell\\row}", "latin1"),
  ]);

  beforeEach(() => {
    jest.clearAllMocks();
    (globalThis as any).FileReader = DataUrlFileReader;
    const { getBase64Data } = jest.requireMock("../preprocess/fileUtils");
    getBase64Data.mockImplementation(
      jest.requireActual("../preprocess/fileUtils").getBase64Data,
    );
  });

  afterEach(() => {
    delete (globalThis as any).FileReader;
  });

  it.each([
    ["experiment.rtf", exportedRtf],
    ["Experiment.RTF", exportedRtf],
    ["results.xlsx.rtf", exportedRtf],
    ["experiment.rtf", rawByteRtf],
  ])(
    "stores %s byte-for-byte as base64, bypassing the XLSX path",
    async (fileName, bytes) => {
      const { readXLSXFile, getFileTextData } = jest.requireMock(
        "../preprocess/fileUtils",
      );
      const experiment = new File([bytes], fileName);

      const actions = await gatherUserUploadedFileActions({
        experiment,
        blockFiles: [],
      } as any);

      expect(readXLSXFile).not.toHaveBeenCalled();
      expect(getFileTextData).not.toHaveBeenCalled();
      expect(extractWorkbookFormatting).not.toHaveBeenCalled();
      expect(actions).toEqual([
        {
          action: "create",
          file_path: fileName,
          content: expect.any(String),
          encoding: "base64",
        },
      ]);
      expect(Buffer.from(actions[0].content, "base64").equals(bytes)).toBe(
        true,
      );
    },
  );
});

describe("XLSX formatting preservation", () => {
  beforeEach(setupDownloadMocks);
  afterEach(teardownDownloadMocks);

  it("stores only formatting metadata from the uploaded workbook", async () => {
    const { getFileTextData, readXLSXFile, getBase64Data } = jest.requireMock(
      "../preprocess/fileUtils",
    );
    readXLSXFile.mockResolvedValue('[["processed"]]');
    getBase64Data.mockResolvedValue("source-workbook-base64");
    getFileTextData.mockResolvedValue("");
    (extractWorkbookFormatting as jest.Mock).mockResolvedValue(
      "formatting-metadata",
    );

    const actions = await gatherUserUploadedFileActions({
      experiment: new File(["workbook"], "experiment.xlsx"),
      blockFiles: [],
    } as any);

    expect(actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          file_path: ".easyeyes/workbook-formatting.json",
          content: "formatting-metadata",
          encoding: "text",
        }),
      ]),
    );
  });

  it("continues compilation when formatting metadata cannot be extracted", async () => {
    const { readXLSXFile, getBase64Data } = jest.requireMock(
      "../preprocess/fileUtils",
    );
    readXLSXFile.mockResolvedValue('[["processed"]]');
    getBase64Data.mockResolvedValue("unsupported-workbook-base64");
    (extractWorkbookFormatting as jest.Mock).mockRejectedValue(
      new Error("unsupported workbook feature"),
    );

    await expect(
      gatherUserUploadedFileActions({
        experiment: new File(["workbook"], "experiment.xlsx"),
        blockFiles: [],
      } as any),
    ).resolves.toEqual([
      expect.objectContaining({
        file_path: "experiment.xlsx",
        content: '[["processed"]]',
      }),
    ]);
  });

  it("rebuilds the exported XLSX from processed values and source formatting", async () => {
    mockSearch.mockResolvedValue({ id: "42", name: "myExp" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));
    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockImplementation((path: string) => {
      if (path.includes("path=%2E"))
        return Promise.resolve([
          { json: jest.fn().mockResolvedValue([{ name: "experiment.xlsx" }]) },
        ]);
      return Promise.resolve([{ json: jest.fn().mockResolvedValue([]) }]);
    });
    const { getTextFileDataFromGitLab, getBase64FileDataFromGitLab } =
      jest.requireMock("../preprocess/fileUtils");
    getTextFileDataFromGitLab.mockImplementation(
      (_projectId: number, path: string) =>
        Promise.resolve(
          path.includes("workbook-formatting")
            ? "formatting-metadata"
            : '[["processed"]]',
        ),
    );
    getBase64FileDataFromGitLab.mockResolvedValue("");
    (rebuildStyledWorkbook as jest.Mock).mockResolvedValue(
      "styled-export-base64",
    );

    await downloadCommonResources(makeUser(), "42", "myExp");

    expect(rebuildStyledWorkbook).toHaveBeenCalledWith(
      '[["processed"]]',
      "formatting-metadata",
    );
    const JSZip = jest.requireMock("jszip") as jest.MockedClass<any>;
    expect(JSZip.mock.results[0].value.file).toHaveBeenCalledWith(
      "experiment.xlsx",
      "styled-export-base64",
      { base64: true },
    );
  });
});

// ─── Cycle 15: downloadCommonResources — all 9 folder listings fire ───────────

describe("downloadCommonResources — all folder listings fire concurrently", () => {
  beforeEach(setupDownloadMocks);
  afterEach(teardownDownloadMocks);

  it("downloads pretranslated Numbers phrases from the compiled study", async () => {
    (jest.requireMock("../preprocess/constants") as any).resourcesFileTypes = [
      "phrases",
    ];
    mockSearch.mockImplementation(async (_user, name) =>
      name === "EasyEyesResources" ? { id: "7" } : { id: "42" },
    );
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));
    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockImplementation(async (path: string) => {
      let entries = [];
      if (path.includes("path=%2E")) entries = [{ name: "study.csv" }];
      else if (path.includes(encodeURIComponent("phrases/")))
        entries = path.startsWith("/projects/42/")
          ? [{ name: "Study.phrases.numbers" }, { name: "Latest.phrases.xlsx" }]
          : [
              { name: "Latest.phrases.xlsx" },
              { name: "Unrelated.phrases.xlsx" },
              { name: "Unrelated.phrases.numbers" },
            ];
      return [{ json: async () => entries }];
    });
    const { getBase64FileDataFromGitLab } = jest.requireMock(
      "../preprocess/fileUtils",
    );
    getBase64FileDataFromGitLab.mockImplementation(
      async (_repoId: number, filePath: string) =>
        filePath === "study.csv"
          ? Buffer.from(
              "_languagePhrasesSpreadsheet,Study.phrases.numbers\n" +
                "_phrasesSpreadsheet,Latest.phrases.xlsx\n",
            ).toString("base64")
          : "dGVzdA==",
    );

    await downloadCommonResources(makeUser(), "42", "myExp");

    expect(getBase64FileDataFromGitLab).toHaveBeenCalledWith(
      42,
      "phrases/Study.phrases.numbers",
      expect.anything(),
    );
    expect(getBase64FileDataFromGitLab).toHaveBeenCalledWith(
      7,
      "phrases/Latest.phrases.xlsx",
      expect.anything(),
    );
    expect(getBase64FileDataFromGitLab).not.toHaveBeenCalledWith(
      7,
      expect.stringContaining("Unrelated"),
      expect.anything(),
    );
  });

  it("excludes phrase spreadsheets that the compiled study does not request", async () => {
    (jest.requireMock("../preprocess/constants") as any).resourcesFileTypes = [
      "phrases",
    ];
    mockSearch.mockImplementation(async (_user, name) =>
      name === "EasyEyesResources" ? { id: "7" } : { id: "42" },
    );
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));
    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockImplementation(async (path: string) => {
      let entries = [];
      if (path.includes("path=%2E")) entries = [{ name: "study.csv" }];
      else if (path.includes(encodeURIComponent("phrases/")))
        entries = path.startsWith("/projects/42/")
          ? [{ name: "RsvpAndSound.phrases.xlsx" }]
          : [
              { name: "RsvpAndSound.phrases.xlsx" },
              { name: "Acuity2026.phrases.xlsx" },
              { name: "Acuity24Fonts.phrases.xlsx" },
              { name: "Compare3Languages.phrases.xlsx" },
              { name: "test-questionAndAnswer.phrases.xlsx" },
              { name: "Test4Languages.phrases.xlsx" },
            ];
      return [{ json: async () => entries }];
    });
    const { getBase64FileDataFromGitLab } = jest.requireMock(
      "../preprocess/fileUtils",
    );
    getBase64FileDataFromGitLab.mockImplementation(
      async (_repoId: number, filePath: string) =>
        filePath === "study.csv"
          ? Buffer.from(
              "_phrasesSpreadsheet,RsvpAndSound.phrases.xlsx\n",
            ).toString("base64")
          : "dGVzdA==",
    );

    await downloadCommonResources(makeUser(), "42", "myExp");

    const downloadedPhrasePaths = getBase64FileDataFromGitLab.mock.calls
      .map(([, filePath]) => filePath)
      .filter((filePath) => filePath.startsWith("phrases/"));
    expect(downloadedPhrasePaths).toEqual([
      "phrases/RsvpAndSound.phrases.xlsx",
    ]);
  });

  it("excludes a stale compiled phrase sheet not named by the experiment table", async () => {
    (jest.requireMock("../preprocess/constants") as any).resourcesFileTypes = [
      "phrases",
    ];
    mockSearch.mockImplementation(async (_user, name) =>
      name === "EasyEyesResources" ? { id: "7" } : { id: "42" },
    );
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));
    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockImplementation(async (path: string) => {
      let entries = [];
      if (path.includes("path=%2E")) entries = [{ name: "study.csv" }];
      else if (path.includes(encodeURIComponent("phrases/")))
        entries = [
          { name: "RsvpAndSound.phrases.xlsx" },
          { name: "Stale.phrases.xlsx" },
        ];
      return [{ json: async () => entries }];
    });
    const { getBase64FileDataFromGitLab } = jest.requireMock(
      "../preprocess/fileUtils",
    );
    getBase64FileDataFromGitLab.mockImplementation(
      async (_repoId: number, filePath: string) =>
        filePath === "study.csv"
          ? Buffer.from(
              "_phrasesSpreadsheet,RsvpAndSound.phrases.xlsx\n",
            ).toString("base64")
          : "dGVzdA==",
    );

    await downloadCommonResources(makeUser(), "42", "myExp");

    const downloadedPhrasePaths = getBase64FileDataFromGitLab.mock.calls
      .map(([, filePath]) => filePath)
      .filter((filePath) => filePath.startsWith("phrases/"));
    expect(downloadedPhrasePaths).toEqual([
      "phrases/RsvpAndSound.phrases.xlsx",
    ]);
  });

  it("includes a required phrase sheet absent from a legacy compiled project", async () => {
    (jest.requireMock("../preprocess/constants") as any).resourcesFileTypes = [
      "phrases",
    ];
    mockSearch.mockImplementation(async (_user, name) =>
      name === "EasyEyesResources" ? { id: "7" } : { id: "42" },
    );
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));
    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockImplementation(async (path: string) => {
      let entries = [];
      if (path.includes("path=%2E")) entries = [{ name: "study.csv" }];
      else if (path.includes(encodeURIComponent("phrases/")))
        entries = path.startsWith("/projects/42/")
          ? []
          : [
              { name: "RsvpAndSound.phrases.xlsx" },
              { name: "Unrelated.phrases.xlsx" },
            ];
      return [{ json: async () => entries }];
    });
    const { getBase64FileDataFromGitLab } = jest.requireMock(
      "../preprocess/fileUtils",
    );
    getBase64FileDataFromGitLab.mockImplementation(
      async (_repoId: number, filePath: string) =>
        filePath === "study.csv"
          ? Buffer.from(
              "_phrasesSpreadsheet,RsvpAndSound.phrases.xlsx\n",
            ).toString("base64")
          : "dGVzdA==",
    );

    await downloadCommonResources(makeUser(), "42", "myExp");

    const downloadedPhrasePaths = getBase64FileDataFromGitLab.mock.calls
      .map(([, filePath]) => filePath)
      .filter((filePath) => filePath.startsWith("phrases/"));
    expect(downloadedPhrasePaths).toEqual([
      "phrases/RsvpAndSound.phrases.xlsx",
    ]);
  });

  it("reads exact phrase requests from an XLSX experiment table", async () => {
    (jest.requireMock("../preprocess/constants") as any).resourcesFileTypes = [
      "phrases",
    ];
    mockSearch.mockImplementation(async (_user, name) =>
      name === "EasyEyesResources" ? { id: "7" } : { id: "42" },
    );
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));
    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockImplementation(async (path: string) => {
      let entries = [];
      if (path.includes("path=%2E")) entries = [{ name: "study.xlsx" }];
      else if (path.includes(encodeURIComponent("phrases/")))
        entries = path.startsWith("/projects/42/")
          ? []
          : [
              { name: "RsvpAndSound.phrases.xlsx" },
              { name: "Language.phrases.xlsx" },
              { name: "Unrelated.phrases.xlsx" },
            ];
      return [{ json: async () => entries }];
    });
    const { getBase64FileDataFromGitLab, getTextFileDataFromGitLab } =
      jest.requireMock("../preprocess/fileUtils");
    getTextFileDataFromGitLab.mockImplementation(
      async (_repoId: number, filePath: string) =>
        filePath === "study.xlsx"
          ? JSON.stringify([
              ["_phrasesSpreadsheet", "RsvpAndSound.phrases.xlsx"],
              ["_languagePhrasesSpreadsheet", "Language.phrases.xlsx"],
            ])
          : "",
    );
    getBase64FileDataFromGitLab.mockResolvedValue("dGVzdA==");

    await downloadCommonResources(makeUser(), "42", "myExp");

    const downloadedPhrasePaths = getBase64FileDataFromGitLab.mock.calls
      .map(([, filePath]) => filePath)
      .filter((filePath) => filePath.startsWith("phrases/"))
      .sort();
    expect(downloadedPhrasePaths).toEqual([
      "phrases/Language.phrases.xlsx",
      "phrases/RsvpAndSound.phrases.xlsx",
    ]);
  });

  it("exports no phrase sheets when the experiment table requests none", async () => {
    (jest.requireMock("../preprocess/constants") as any).resourcesFileTypes = [
      "phrases",
    ];
    mockSearch.mockImplementation(async (_user, name) =>
      name === "EasyEyesResources" ? { id: "7" } : { id: "42" },
    );
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));
    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockImplementation(async (path: string) => {
      let entries = [];
      if (path.includes("path=%2E")) entries = [{ name: "study.csv" }];
      else if (path.includes(encodeURIComponent("phrases/")))
        entries = [{ name: "Stale.phrases.xlsx" }];
      return [{ json: async () => entries }];
    });
    const { getBase64FileDataFromGitLab } = jest.requireMock(
      "../preprocess/fileUtils",
    );
    getBase64FileDataFromGitLab.mockImplementation(
      async (_repoId: number, filePath: string) =>
        filePath === "study.csv"
          ? Buffer.from("_about,No phrase resources\n").toString("base64")
          : "dGVzdA==",
    );

    await downloadCommonResources(makeUser(), "42", "myExp");

    const downloadedPhrasePaths = getBase64FileDataFromGitLab.mock.calls
      .map(([, filePath]) => filePath)
      .filter((filePath) => filePath.startsWith("phrases/"));
    expect(downloadedPhrasePaths).toEqual([]);
  });

  it("continues export when an optional resource directory is missing", async () => {
    mockSearch.mockResolvedValue({ id: "42", name: "myExp" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));

    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockImplementation((path: string) => {
      if (path.includes("path=%2E"))
        return Promise.resolve([
          { json: jest.fn().mockResolvedValue([{ name: "experiment.csv" }]) },
        ]);
      if (path.includes(encodeURIComponent("images/")))
        return Promise.reject(
          Object.assign(new Error("Not Found"), { status: 404 }),
        );
      return Promise.resolve([{ json: jest.fn().mockResolvedValue([]) }]);
    });

    await downloadCommonResources(makeUser(), "42", "myExp");

    const JSZip = jest.requireMock("jszip") as jest.MockedClass<any>;
    const zip = JSZip.mock.results[JSZip.mock.results.length - 1].value;
    expect(zip.generateAsync).toHaveBeenCalledWith({ type: "blob" });
  });

  it("still aborts export when a resource directory request fails for another reason", async () => {
    mockSearch.mockResolvedValue({ id: "42", name: "myExp" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));

    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockImplementation((path: string) => {
      if (path.includes("path=%2E"))
        return Promise.resolve([
          { json: jest.fn().mockResolvedValue([{ name: "experiment.csv" }]) },
        ]);
      if (path.includes(encodeURIComponent("images/")))
        return Promise.reject(
          Object.assign(new Error("Forbidden"), { status: 403 }),
        );
      return Promise.resolve([{ json: jest.fn().mockResolvedValue([]) }]);
    });

    await downloadCommonResources(makeUser(), "42", "myExp");

    const JSZip = jest.requireMock("jszip") as jest.MockedClass<any>;
    const zip = JSZip.mock.results[JSZip.mock.results.length - 1].value;
    expect(zip.generateAsync).not.toHaveBeenCalled();
  });

  it("issues fetchAllPages once per resource type with all 9 types present", async () => {
    mockSearch.mockResolvedValue({ id: "42", name: "myExp" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));

    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );

    const folderFetchPaths: string[] = [];
    mockFetchAllPages.mockImplementation((path: string) => {
      if (path.includes("path=%2E"))
        return Promise.resolve([
          { json: jest.fn().mockResolvedValue([{ name: "experiment.csv" }]) },
        ]);
      folderFetchPaths.push(path);
      return Promise.resolve([{ json: jest.fn().mockResolvedValue([]) }]);
    });

    const { getBase64FileDataFromGitLab } = jest.requireMock(
      "../preprocess/fileUtils",
    );
    (getBase64FileDataFromGitLab as jest.Mock).mockResolvedValue("");

    await downloadCommonResources(makeUser(), "42", "myExp");

    expect(folderFetchPaths).toHaveLength(allResourceTypes.length);
    for (const type of allResourceTypes) {
      expect(
        folderFetchPaths.some((p) =>
          p.includes(encodeURIComponent(`${type}/`)),
        ),
      ).toBe(true);
    }
  });

  it("a slow type does not prevent other types from being fetched", async () => {
    mockSearch.mockResolvedValue({ id: "42", name: "myExp" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));

    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );

    const resolvedTypes: string[] = [];
    mockFetchAllPages.mockImplementation((path: string) => {
      if (path.includes("path=%2E"))
        return Promise.resolve([
          { json: jest.fn().mockResolvedValue([{ name: "experiment.csv" }]) },
        ]);
      const type = allResourceTypes.find((t) =>
        path.includes(encodeURIComponent(`${t}/`)),
      );
      return new Promise<any[]>((resolve) => {
        // fonts resolves last; all others resolve immediately
        const delay = type === "fonts" ? 20 : 0;
        setTimeout(() => {
          resolvedTypes.push(type ?? "unknown");
          resolve([{ json: jest.fn().mockResolvedValue([]) }]);
        }, delay);
      });
    });

    const { getBase64FileDataFromGitLab } = jest.requireMock(
      "../preprocess/fileUtils",
    );
    (getBase64FileDataFromGitLab as jest.Mock).mockResolvedValue("");

    await downloadCommonResources(makeUser(), "42", "myExp");

    expect(resolvedTypes).toHaveLength(allResourceTypes.length);
    // fonts resolved last only if outer loop is concurrent; serial would put it first
    expect(resolvedTypes[resolvedTypes.length - 1]).toBe("fonts");
  });
});

// ─── Cycle 16: downloadCommonResources — inner file downloads fire concurrently

describe("downloadCommonResources — inner file downloads fire concurrently", () => {
  beforeEach(setupDownloadMocks);
  afterEach(teardownDownloadMocks);

  it("a slow first file does not block later files within the same type", async () => {
    (jest.requireMock("../preprocess/constants") as any).resourcesFileTypes = [
      "images",
    ];

    mockSearch.mockResolvedValue({ id: "42", name: "myExp" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));

    const { fetchAllPages: mockFetchAllPages } = jest.requireMock(
      "../preprocess/fetchAllPages",
    );
    mockFetchAllPages.mockImplementation((path: string) => {
      if (path.includes("path=%2E"))
        return Promise.resolve([
          { json: jest.fn().mockResolvedValue([{ name: "experiment.csv" }]) },
        ]);
      return Promise.resolve([
        {
          json: jest
            .fn()
            .mockResolvedValue([{ name: "slow.png" }, { name: "fast.png" }]),
        },
      ]);
    });

    const resolvedFiles: string[] = [];
    const { getBase64FileDataFromGitLab } = jest.requireMock(
      "../preprocess/fileUtils",
    );
    (getBase64FileDataFromGitLab as jest.Mock).mockImplementation(
      (_projectId: number, filePath: string) =>
        new Promise<string>((resolve) => {
          // CSV fetch for the original file; don't track it
          if (!filePath.includes("/")) {
            resolve("data");
            return;
          }
          const delay = filePath.includes("slow") ? 20 : 0;
          setTimeout(() => {
            resolvedFiles.push(filePath);
            resolve("data");
          }, delay);
        }),
    );

    await downloadCommonResources(makeUser(), "42", "myExp");

    expect(resolvedFiles).toHaveLength(2);
    // slow.png resolves last only if inner loop is concurrent; serial puts it first
    expect(resolvedFiles[resolvedFiles.length - 1]).toContain("slow");
  });
});

// ─── Cycle 18: gatherRequestedResourceActions — retryWithCondition uses searchProjectByName ───

describe("gatherRequestedResourceActions — retryWithCondition uses searchProjectByName", () => {
  let savedUserRepoFiles: any;

  beforeEach(() => {
    const constants = jest.requireMock("../preprocess/constants") as any;
    savedUserRepoFiles = constants.userRepoFiles;
    constants.userRepoFiles = {
      requestedFonts: ["arial.woff"],
      requestedForms: [],
      requestedTexts: [],
      requestedFolders: [],
      requestedImages: [],
      requestedCode: [],
      requestedImpulseResponses: [],
      requestedFrequencyResponses: [],
      blockFiles: [],
    };
    const { getBase64FileDataFromGitLab } = jest.requireMock(
      "../preprocess/fileUtils",
    );
    (getBase64FileDataFromGitLab as jest.Mock).mockResolvedValue("base64font");
  });

  afterEach(() => {
    (jest.requireMock("../preprocess/constants") as any).userRepoFiles =
      savedUserRepoFiles;
  });

  it("retryWithCondition succeeds on first attempt by calling searchProjectByName after createResourcesRepo", async () => {
    const createdRepo = { id: "99", name: "EasyEyesResources" };

    // Call 1: initial easyEyesResourcesRepo lookup → null (triggers retry block)
    // Call 2: createResourcesRepo pre-flight check → null (repo still absent, so createEmptyRepo runs)
    // Call 3: retry test callback after createEmptyRepo succeeds → repo now visible on Pavlovia
    // Call 4: post-retry easyEyesResourcesRepo re-fetch → createdRepo
    mockSearch
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(createdRepo)
      .mockResolvedValueOnce(createdRepo);

    mockLoadFromStorage.mockReturnValue(makeApiClient(createdRepo, 201));

    const user = makeUser();

    await gatherRequestedResourceActions(user, false, null);

    // searchProjectByName must have been called four times: initial + createResourcesRepo pre-flight + retry test + post-retry re-fetch
    expect(mockSearch).toHaveBeenCalledTimes(4);
    expect(mockSearch).toHaveBeenNthCalledWith(3, user, "EasyEyesResources");
  });
});

// ─── Cycle 19: gatherRequestedResourceActions — no user.projectList ──────────

describe("gatherRequestedResourceActions — does not await user.projectList", () => {
  let savedUserRepoFiles: any;

  beforeEach(() => {
    const constants = jest.requireMock("../preprocess/constants") as any;
    savedUserRepoFiles = constants.userRepoFiles;
    constants.userRepoFiles = {
      requestedFonts: [],
      requestedForms: [],
      requestedTexts: [],
      requestedFolders: [],
      requestedImages: [],
      requestedCode: [],
      requestedImpulseResponses: [],
      requestedFrequencyResponses: [],
      blockFiles: [],
    };
  });

  afterEach(() => {
    (jest.requireMock("../preprocess/constants") as any).userRepoFiles =
      savedUserRepoFiles;
  });

  it("resolves without throwing even when user.projectList rejects", async () => {
    // If the function awaits user.projectList, the rejection propagates and the test fails.
    // The .catch() prevents an unhandled-rejection crash in Node; awaiting the promise still throws.
    const projectList = Promise.reject(
      new Error("should not await projectList"),
    );
    projectList.catch(() => {});
    const user = makeUser({ projectList });

    mockSearch.mockResolvedValue({ id: "42", name: "EasyEyesResources" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));

    await expect(
      gatherRequestedResourceActions(user, false, null),
    ).resolves.toBeDefined();
  });
});

// ─── Cycle 17: gatherRequestedResourceActions — repo found via searchProjectByName ───

describe("gatherRequestedResourceActions — uses searchProjectByName to find repo", () => {
  let savedUserRepoFiles: any;

  beforeEach(() => {
    const constants = jest.requireMock("../preprocess/constants") as any;
    savedUserRepoFiles = constants.userRepoFiles;
    // One font so the loop body executes and getBase64FileDataFromGitLab is called
    constants.userRepoFiles = {
      requestedFonts: ["arial.woff"],
      requestedForms: [],
      requestedTexts: [],
      requestedFolders: [],
      requestedImages: [],
      requestedCode: [],
      requestedImpulseResponses: [],
      requestedFrequencyResponses: [],
      blockFiles: [],
    };
    const { getBase64FileDataFromGitLab } = jest.requireMock(
      "../preprocess/fileUtils",
    );
    (getBase64FileDataFromGitLab as jest.Mock).mockResolvedValue("base64font");
  });

  afterEach(() => {
    (jest.requireMock("../preprocess/constants") as any).userRepoFiles =
      savedUserRepoFiles;
  });

  it("returns commit actions using the repo found by searchProjectByName", async () => {
    const user = makeUser();

    mockSearch.mockResolvedValue({ id: "42", name: "EasyEyesResources" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));

    const result = await gatherRequestedResourceActions(user, false, null);

    expect(Array.isArray(result)).toBe(true);
    // Verify the repo id was used (parseInt("42") = 42)
    const { getBase64FileDataFromGitLab } = jest.requireMock(
      "../preprocess/fileUtils",
    );
    expect(getBase64FileDataFromGitLab).toHaveBeenCalledWith(
      42,
      expect.any(String),
      expect.anything(),
    );
  });

  it("fetches a requested loose sound into the study's sounds directory", async () => {
    const constants = jest.requireMock("../preprocess/constants") as any;
    constants.userRepoFiles.requestedSounds = ["siren.wav"];
    const user = makeUser();
    mockSearch.mockResolvedValue({ id: "42", name: "EasyEyesResources" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));

    const result = await gatherRequestedResourceActions(user, false, null);

    expect(result).toContainEqual({
      action: "create",
      file_path: "sounds/siren.wav",
      content: "base64font",
      encoding: "base64",
    });
    const { getBase64FileDataFromGitLab } = jest.requireMock(
      "../preprocess/fileUtils",
    );
    expect(getBase64FileDataFromGitLab).toHaveBeenCalledWith(
      42,
      expect.stringContaining("sounds/siren.wav"),
      expect.anything(),
    );
  });
});

// ─── gatherRequestedResourceActions — archive re-zipped inside a wrapping folder ───
describe("gatherRequestedResourceActions — nested export archive", () => {
  let savedUserRepoFiles: any;

  beforeEach(() => {
    const constants = jest.requireMock("../preprocess/constants") as any;
    savedUserRepoFiles = constants.userRepoFiles;
    constants.userRepoFiles = {
      requestedFonts: ["Sloan.woff2"],
      requestedForms: [],
      requestedTexts: [],
      requestedFolders: [],
      requestedImages: [],
      requestedCode: [],
      requestedImpulseResponses: [],
      requestedFrequencyResponses: [],
      blockFiles: [],
    };
  });

  afterEach(() => {
    (jest.requireMock("../preprocess/constants") as any).userRepoFiles =
      savedUserRepoFiles;
  });

  it("matches requested files despite a wrapping directory", async () => {
    const user = makeUser();
    mockSearch.mockResolvedValue({ id: "42", name: "EasyEyesResources" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));

    // Zip layout produced by unzipping an export, editing, and re-zipping
    // the enclosing folder. (mockImplementationOnce: other suites in this
    // file install their own persistent JSZip constructor implementations.)
    const JSZip = jest.requireMock("jszip") as jest.MockedClass<any>;
    JSZip.mockImplementationOnce(() => ({
      loadAsync: jest.fn().mockResolvedValue({
        files: {
          "study.export/": { dir: true },
          "study.export/Sloan.woff2": {
            dir: false,
            async: jest.fn().mockResolvedValue(new ArrayBuffer(4)),
          },
          "__MACOSX/study.export/._Sloan.woff2": {
            dir: false,
            async: jest.fn().mockResolvedValue(new ArrayBuffer(4)),
          },
        },
      }),
    }));

    const { getBase64Data, getBase64FileDataFromGitLab } = jest.requireMock(
      "../preprocess/fileUtils",
    );
    (getBase64Data as jest.Mock).mockResolvedValue("QkFTRTY0");

    const result = await gatherRequestedResourceActions(
      user,
      true,
      new File(["zip"], "study.export.zip"),
    );

    // The font was found inside the wrapping folder, with non-empty content
    expect(result).toEqual([
      {
        action: "create",
        file_path: "fonts/Sloan.woff2",
        content: "QkFTRTY0",
        encoding: "base64",
      },
    ]);
    // Content came from the archive, and the extracted file kept its bare name
    expect(getBase64FileDataFromGitLab).not.toHaveBeenCalled();
    expect((getBase64Data as jest.Mock).mock.calls[0][0].name).toBe(
      "Sloan.woff2",
    );
  });

  it("throws, naming every requested file absent from the archive", async () => {
    (
      jest.requireMock("../preprocess/constants") as any
    ).userRepoFiles.requestedTexts = ["missing.txt"];
    const user = makeUser();
    mockSearch.mockResolvedValue({ id: "42", name: "EasyEyesResources" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));

    const JSZip = jest.requireMock("jszip") as jest.MockedClass<any>;
    JSZip.mockImplementationOnce(() => ({
      loadAsync: jest.fn().mockResolvedValue({
        files: {
          "Sloan.woff2": {
            dir: false,
            async: jest.fn().mockResolvedValue(new ArrayBuffer(4)),
          },
        },
      }),
    }));
    const { getBase64Data } = jest.requireMock("../preprocess/fileUtils");
    (getBase64Data as jest.Mock).mockResolvedValue("QkFTRTY0");

    await expect(
      gatherRequestedResourceActions(
        user,
        true,
        new File(["zip"], "study.export.zip"),
      ),
    ).rejects.toThrow(/texts\/missing\.txt/);
  });
});

describe("gatherRequestedResourceActions — non-archive missing resource", () => {
  let savedUserRepoFiles: any;

  beforeEach(() => {
    const constants = jest.requireMock("../preprocess/constants") as any;
    savedUserRepoFiles = constants.userRepoFiles;
    constants.userRepoFiles = {
      requestedFonts: ["Sloan.woff2"],
      requestedForms: [],
      requestedTexts: [],
      requestedFolders: [],
      requestedImages: [],
      requestedCode: [],
      requestedImpulseResponses: [],
      requestedFrequencyResponses: [],
      blockFiles: [],
    };
  });

  afterEach(() => {
    (jest.requireMock("../preprocess/constants") as any).userRepoFiles =
      savedUserRepoFiles;
  });

  it("throws instead of silently skipping a resource the repo no longer has", async () => {
    const user = makeUser();
    mockSearch.mockResolvedValue({ id: "42", name: "EasyEyesResources" });
    mockLoadFromStorage.mockReturnValue(makeApiClient({}));

    // EasyEyesAnswers returns GitLab's 404 body: the file was deleted after
    // the compile-time presence check validated it.
    const { getBase64FileDataFromGitLab } = jest.requireMock(
      "../preprocess/fileUtils",
    );
    (getBase64FileDataFromGitLab as jest.Mock).mockResolvedValue(
      `{"message":"404 File Not Found"}`,
    );

    await expect(
      gatherRequestedResourceActions(user, false, null),
    ).rejects.toThrow(/fonts\/Sloan\.woff2/);
  });
});

// ─── Cycle 21: _createExperimentTask_checkStartingState no longer blocks on duplicate name ───

describe("createPavloviaExperiment — no duplicate-name guard in starting state", () => {
  let savedUserRepoFiles: any;

  beforeEach(() => {
    const constants = jest.requireMock("../preprocess/constants") as any;
    savedUserRepoFiles = constants.userRepoFiles;
    constants.userRepoFiles = {
      requestedFonts: [],
      requestedForms: [],
      requestedTexts: [],
      requestedFolders: [],
      requestedImages: [],
      requestedCode: [],
      blockFiles: ["block.csv"],
    };
  });

  afterEach(() => {
    (jest.requireMock("../preprocess/constants") as any).userRepoFiles =
      savedUserRepoFiles;
  });

  it("does not show 'starting state invalid' dialog even when project name is already taken", async () => {
    const user = makeUser({
      currentExperiment: { _pavloviaNewStudyBool: true },
    });
    // searchProjectByName returns an existing project — old guard would block here
    mockSearch.mockResolvedValue({ id: "1", name: "existingRepo" });
    const Swal = jest.requireMock("sweetalert2").default;

    await createPavloviaExperiment(
      user,
      "existingRepo",
      jest.fn(),
      false,
      null,
    );

    const startingStateError = Swal.fire.mock.calls.some(
      (args: any[]) =>
        typeof args[0] === "object" &&
        typeof args[0].title === "string" &&
        args[0].title.includes("starting state invalid"),
    );
    expect(startingStateError).toBe(false);
  });

  it("does not await user.projectList during starting-state check", async () => {
    const projectList = Promise.reject(
      new Error("should not await projectList"),
    );
    projectList.catch(() => {});
    const user = makeUser({
      projectList,
      currentExperiment: { _pavloviaNewStudyBool: true },
    });
    mockSearch.mockResolvedValue({ id: "1", name: "dupeProject" });

    await expect(
      createPavloviaExperiment(user, "dupeProject", jest.fn(), false, null),
    ).resolves.toBe(false);
  });
});
