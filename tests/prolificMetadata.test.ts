jest.mock("../preprocess/prolificRequest", () => ({
  prolificRequest: jest.fn(),
}));
import {
  getProlificParticipantGroups,
  resolveProlificParticipantGroups,
  getProlificGroupResolution,
  setProlificGroupResolution,
  clearProlificGroupResolution,
} from "../preprocess/prolificMetadata";
import { prolificRequest } from "../preprocess/prolificRequest";
const respond = (data: any, status = 200) => ({
  ok: status === 200,
  status,
  json: async () => data,
});
beforeEach(() => jest.clearAllMocks());

describe("compilation-scoped Prolific group metadata", () => {
  it("G1/G15 scopes each fresh attempt to the opaque selected project", async () => {
    (prolificRequest as jest.Mock).mockImplementation(async () =>
      respond({ results: [{ id: "group", name: "testGroup" }] }),
    );
    await getProlificParticipantGroups("token", "project / opaque");
    await getProlificParticipantGroups("token", "project / opaque");
    expect(prolificRequest).toHaveBeenCalledTimes(2);
    expect((prolificRequest as jest.Mock).mock.calls[0][0]).toBe(
      "/.netlify/functions/prolific/participant-groups/?project_id=project%20%2F%20opaque",
    );
  });
  it("G11 makes no group request when neither name is configured", async () => {
    await expect(
      resolveProlificParticipantGroups("token", "project", "", ""),
    ).resolves.toEqual({});
    expect(prolificRequest).not.toHaveBeenCalled();
  });
  it("G1 resolves both case-insensitive names in one read", async () => {
    (prolificRequest as jest.Mock).mockResolvedValue(
      respond({ results: [{ id: "shared", name: " testGroup " }] }),
    );
    await expect(
      resolveProlificParticipantGroups(
        "token",
        "project",
        "TESTGROUP",
        "testGroup",
      ),
    ).resolves.toEqual({ completionId: "shared", abortedId: "shared" });
    expect(prolificRequest).toHaveBeenCalledTimes(1);
  });
  it.each([
    {},
    { results: null },
    { results: [{ name: "testGroup" }] },
    { results: [{ id: "x", name: "testGroup", deleted: true }] },
    { results: [], next: "page2" },
    { results: [], count: 2 },
  ])("G5 rejects malformed, deleted or incomplete roster %j", async (data) => {
    (prolificRequest as jest.Mock).mockResolvedValue(respond(data));
    await expect(getProlificParticipantGroups("token")).rejects.toThrow();
  });
  it("G5 rejects ambiguous normalized names", async () => {
    (prolificRequest as jest.Mock).mockResolvedValue(
      respond({
        results: [
          { id: "one", name: "Test" },
          { id: "two", name: "test" },
        ],
      }),
    );
    await expect(
      resolveProlificParticipantGroups("token", "project", "test", ""),
    ).rejects.toMatchObject({ category: "invalid_data" });
  });
  it("G4 only a complete valid empty roster establishes absence", async () => {
    (prolificRequest as jest.Mock).mockResolvedValue(respond({ results: [] }));
    await expect(
      resolveProlificParticipantGroups("token", "project", "test", ""),
    ).rejects.toMatchObject({
      category: "not_found",
      parameters: ["_prolific2CompletionPathAddToGroup"],
    });
  });
  it("G14 preserves rejected status without raw upstream details", async () => {
    (prolificRequest as jest.Mock).mockResolvedValue(
      respond({ error: "secret raw provider reason" }, 400),
    );
    await expect(getProlificParticipantGroups("token")).rejects.toMatchObject({
      status: 400,
      category: "rejected",
    });
    await expect(
      getProlificParticipantGroups("token"),
    ).rejects.not.toHaveProperty("responseMessage");
  });
  it("G7 retains only same-context transient IDs without serializing them", () => {
    const experiment = {
      prolificWorkspaceProjectId: "project",
      _prolific2CompletionPathAddToGroup: "Test",
    };
    setProlificGroupResolution(experiment, "token", { completionId: "group" });
    expect(getProlificGroupResolution(experiment, "token")).toEqual({
      completionId: "group",
    });
    expect(
      getProlificGroupResolution(experiment, "other-token"),
    ).toBeUndefined();
    expect(JSON.stringify(experiment)).not.toContain("group");
    experiment.prolificWorkspaceProjectId = "other";
    expect(getProlificGroupResolution(experiment, "token")).toBeUndefined();
    clearProlificGroupResolution(experiment);
    expect(getProlificGroupResolution(experiment, "token")).toBeUndefined();
  });
});
it("G5 rejects duplicate normalized roster names before matching any configured group", async () => {
  (prolificRequest as jest.Mock).mockResolvedValue(
    respond({
      results: [
        { id: "one", name: "other" },
        { id: "two", name: "OTHER" },
        { id: "wanted", name: "test" },
      ],
    }),
  );
  await expect(
    resolveProlificParticipantGroups("token", "project", "test", ""),
  ).rejects.toMatchObject({ category: "invalid_data" });
});
it("G14 preserves only a safe upstream stage in support details", async () => {
  (prolificRequest as jest.Mock).mockResolvedValue(
    respond({ stage: "project", error: "private upstream body" }, 403),
  );
  await expect(
    getProlificParticipantGroups("token", "project"),
  ).rejects.toMatchObject({ status: 403, stage: "project" });
  (prolificRequest as jest.Mock).mockResolvedValue(
    respond(
      { stage: "private-token-value", error: "private upstream body" },
      400,
    ),
  );
  try {
    await getProlificParticipantGroups("token");
  } catch (error: any) {
    expect(error.stage).toBe("groups");
    expect(error.message).not.toContain("private");
  }
});
it.each([
  { results: [], next: false },
  { results: [], next: 0 },
  { results: [{ id: "x", name: "test", deleted: "false" }] },
  { results: [{ id: "x", name: "test", is_deleted: 0 }] },
])("G5 rejects malformed pagination or deletion flags %j", async (data) => {
  (prolificRequest as jest.Mock).mockResolvedValue(respond(data));
  await expect(getProlificParticipantGroups("token")).rejects.toMatchObject({
    category: "invalid_data",
  });
});
it("G5 rejects duplicate IDs that cannot establish a complete roster", async () => {
  (prolificRequest as jest.Mock).mockResolvedValue(
    respond({
      results: [
        { id: "one", name: "first" },
        { id: "one", name: "second" },
      ],
      count: 2,
    }),
  );
  await expect(getProlificParticipantGroups("token")).rejects.toMatchObject({
    category: "invalid_data",
  });
});
