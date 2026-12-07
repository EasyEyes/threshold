jest.mock("papaparse", () => ({ parse: jest.fn() }));

import Papa from "papaparse";
import {
  prepareExperimentFileForThreshold,
  preprocessExperimentFile,
} from "../preprocess/main";
const userFor = () => ({
  currentExperiment: {
    prolificWorkspaceProjectId: "old-project",
    _prolific2CompletionPathAddToGroup: "testGroup",
    _prolific2AbortedAddToGroup: "testGroup",
  },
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
