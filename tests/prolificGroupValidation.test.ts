jest.mock("papaparse", () => ({
  ...jest.requireActual("papaparse"),
  parse: jest.fn(),
}));
import Papa from "papaparse";
jest.mock("../preprocess/gitlabUtils", () => ({
  getProlificToken: jest.fn().mockResolvedValue("scientist-token"),
}));
jest.mock("../preprocess/prolificRequest", () => ({
  prolificRequest: jest.fn(),
}));
import {
  validateProlificParticipantGroupNames,
  prepareExperimentFileForThreshold,
  preprocessExperimentFile,
} from "../preprocess/main";
import { prolificRequest } from "../preprocess/prolificRequest";
import { getProlificGroupResolution } from "../preprocess/prolificMetadata";
const userFor = () => ({
  currentExperiment: {
    prolificWorkspaceProjectId: "opaque-project",
    _prolific2CompletionPathAddToGroup: "testGroup",
    _prolific2AbortedAddToGroup: "TESTGROUP",
  },
});
beforeEach(() => {
  jest.clearAllMocks();
  (prolificRequest as jest.Mock).mockResolvedValue({
    ok: true,
    json: async () => ({ results: [{ id: "group", name: "testGroup" }] }),
  });
});
it("G2 stops group reads when the access boundary is not eligible", async () => {
  const user = userFor();
  const errors: any[] = [];
  await validateProlificParticipantGroupNames(user, errors, {
    beforeProlificGroupLookup: async () => false,
  });
  expect(prolificRequest).not.toHaveBeenCalled();
  expect(errors).toHaveLength(2);
  expect(
    getProlificGroupResolution(user.currentExperiment, "scientist-token"),
  ).toBeUndefined();
});
it("G1 publishes both IDs only after the explicit project access boundary succeeds", async () => {
  const user = userFor();
  const errors: any[] = [];
  let accessChecked = false;
  await validateProlificParticipantGroupNames(user, errors, {
    beforeProlificGroupLookup: async ({ projectId, token }: any) => {
      expect(projectId).toBe("opaque-project");
      expect(token).toBe("scientist-token");
      accessChecked = true;
      return true;
    },
  });
  expect(accessChecked).toBe(true);
  expect(errors).toEqual([]);
  expect(
    getProlificGroupResolution(user.currentExperiment, "scientist-token"),
  ).toEqual({ completionId: "group", abortedId: "group" });
});
it("G8 ignores late lookup results after context replacement", async () => {
  const user = userFor();
  const errors: any[] = [];
  let release!: () => void;
  let current = true;
  (prolificRequest as jest.Mock).mockImplementation(async () => {
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    return {
      ok: true,
      json: async () => ({ results: [{ id: "stale", name: "testGroup" }] }),
    };
  });
  const pending = validateProlificParticipantGroupNames(user, errors, {
    isProlificContextCurrent: () => current,
  });
  await new Promise((resolve) => setImmediate(resolve));
  current = false;
  release();
  await pending;
  expect(
    getProlificGroupResolution(user.currentExperiment, "scientist-token"),
  ).toBeUndefined();
  expect(errors).toEqual([]);
});
it("G6 rejects replaced group inputs even without a UI context callback", async () => {
  const user = userFor();
  const errors: any[] = [];
  let release!: () => void;
  (prolificRequest as jest.Mock).mockImplementation(async () => {
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    return {
      ok: true,
      json: async () => ({ results: [{ id: "stale", name: "testGroup" }] }),
    };
  });
  const pending = validateProlificParticipantGroupNames(user, errors);
  await new Promise((resolve) => setImmediate(resolve));
  user.currentExperiment._prolific2CompletionPathAddToGroup = "newGroup";
  release();
  await pending;
  expect(
    getProlificGroupResolution(user.currentExperiment, "scientist-token"),
  ).toBeUndefined();
});

it("G6 clears copied project and group fields when a new prepare attempt omits them", async () => {
  const user = userFor();
  const errors: any[] = [];
  const callback = jest.fn();
  const expectedFailure = jest
    .spyOn(console, "error")
    .mockImplementation(() => {});
  await prepareExperimentFileForThreshold(
    { data: [], errors: [], meta: {} } as any,
    user,
    errors,
    {},
    callback,
    "web",
    false,
  );
  expectedFailure.mockRestore();
  expect(callback).toHaveBeenCalled();
  expect(user.currentExperiment.prolificWorkspaceProjectId).toBe("");
  expect(user.currentExperiment._prolific2CompletionPathAddToGroup).toBe("");
  expect(user.currentExperiment._prolific2AbortedAddToGroup).toBe("");
  expect(prolificRequest).not.toHaveBeenCalled();
});

it("awaits asynchronous preprocessing completion before settling the compile attempt", async () => {
  (Papa.parse as jest.Mock).mockImplementation((_file, options) =>
    options.complete({ data: [], errors: [], meta: {} }),
  );
  let release!: () => void;
  let finished = false;
  const expectedFailure = jest
    .spyOn(console, "error")
    .mockImplementation(() => {});
  const pending = preprocessExperimentFile(
    { name: "study.csv" } as File,
    userFor(),
    [],
    {},
    false,
    async () => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    },
  ).then(() => {
    finished = true;
  });
  await new Promise((resolve) => setImmediate(resolve));
  expect(finished).toBe(false);
  release();
  await pending;
  expectedFailure.mockRestore();
  expect(finished).toBe(true);
});
