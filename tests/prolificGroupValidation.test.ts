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
  let release!: () => void;
  let finished = false;
  const expectedFailure = jest
    .spyOn(console, "error")
    .mockImplementation(() => {});
  const pending = preprocessExperimentFile(
    new File(["block,,1"], "study.csv"),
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
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(finished).toBe(false);
  release();
  await pending;
  expectedFailure.mockRestore();
  expect(finished).toBe(true);
});
