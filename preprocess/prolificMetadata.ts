import { prolificRequest } from "./prolificRequest";

export interface ProlificParticipantGroup {
  id: string;
  name: string;
}
export interface ProlificGroupResolution {
  completionId?: string;
  abortedId?: string;
}
const normalize = (value: unknown): string =>
  typeof value === "string" ? value.trim().toLowerCase() : "";
const metadataError = (message: string, category: string, status?: number) =>
  Object.assign(new Error(message), { category, status });

/** Every call is a fresh logical lookup. Incomplete rosters cannot prove absence. */
export const getProlificParticipantGroups = async (
  token: string,
  projectId = "",
): Promise<ProlificParticipantGroup[]> => {
  if (!token)
    throw metadataError(
      "Update your Prolific API token and retry.",
      "invalid_token",
      401,
    );
  const url =
    "/.netlify/functions/prolific/participant-groups/" +
    (projectId ? `?project_id=${encodeURIComponent(projectId)}` : "");
  let response: Response;
  try {
    response = await prolificRequest(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        authorization: `Token ${token}`,
      },
    });
  } catch {
    throw metadataError(
      "Prolific group verification is unavailable. Please retry.",
      "unavailable",
    );
  }
  if (response.ok === false) {
    const status = response.status;
    let stage = "groups";
    try {
      const details = await response.json();
      if (["project", "workspace", "groups"].includes(details?.stage))
        stage = details.stage;
    } catch {
      // Only a whitelisted stage is retained; provider bodies are never surfaced.
    }
    const category =
      status === 401
        ? "invalid_token"
        : status === 403 || status === 404
        ? "project_access"
        : status === 400
        ? "rejected"
        : status === 429
        ? "throttled"
        : "unavailable";
    const message =
      status === 401
        ? "Update your Prolific API token and retry."
        : status === 403 || status === 404
        ? "The selected Prolific project cannot be accessed or verified."
        : status === 400
        ? "Prolific rejected the group lookup. Please retry or contact support."
        : "Prolific group verification is unavailable. Please retry.";
    throw Object.assign(
      metadataError(`${message} (${stage} HTTP ${status})`, category, status),
      { stage },
    );
  }
  let data: any;
  try {
    data = await response.json();
  } catch {
    throw metadataError(
      "Prolific returned invalid group data. Please retry.",
      "invalid_data",
    );
  }
  if (
    !data ||
    !Array.isArray(data.results) ||
    (data.next !== undefined && data.next !== null && data.next !== "") ||
    (data.count !== undefined && data.count !== data.results.length) ||
    data.results.some(
      (group: any) =>
        !group ||
        typeof group.id !== "string" ||
        !group.id.trim() ||
        typeof group.name !== "string" ||
        !group.name.trim() ||
        (group.deleted !== undefined && typeof group.deleted !== "boolean") ||
        (group.is_deleted !== undefined &&
          typeof group.is_deleted !== "boolean") ||
        (group.deleted_at !== undefined &&
          group.deleted_at !== null &&
          typeof group.deleted_at !== "string") ||
        group.deleted === true ||
        group.is_deleted === true ||
        group.deleted_at,
    )
  ) {
    throw metadataError(
      "Prolific returned invalid or incomplete group data. Please retry.",
      "invalid_data",
    );
  }
  const uniqueIds = new Set(data.results.map((group: any) => group.id));
  if (uniqueIds.size !== data.results.length)
    throw metadataError(
      "Prolific returned duplicate group IDs. Please retry.",
      "invalid_data",
    );
  const normalizedNames = data.results.map((group: any) =>
    normalize(group.name),
  );
  if (new Set(normalizedNames).size !== normalizedNames.length)
    throw metadataError(
      "Prolific group names are ambiguous. Rename duplicate groups and retry.",
      "invalid_data",
    );
  return data.results.map((group: any) => ({ id: group.id, name: group.name }));
};

export const resolveProlificParticipantGroups = async (
  token: string,
  projectId: string,
  completionName?: string,
  abortedName?: string,
): Promise<ProlificGroupResolution> => {
  const names = [normalize(completionName), normalize(abortedName)];
  if (!names.some(Boolean)) return {};
  const groups = await getProlificParticipantGroups(token, projectId);
  const ids = names.map((name) => {
    if (!name) return undefined;
    const matches = groups.filter((group) => normalize(group.name) === name);
    if (matches.length > 1)
      throw metadataError(
        "Prolific group names are ambiguous. Rename duplicate groups and retry.",
        "invalid_data",
      );
    return matches[0]?.id;
  });
  const parameters = [
    "_prolific2CompletionPathAddToGroup",
    "_prolific2AbortedAddToGroup",
  ].filter((_, index) => names[index] && !ids[index]);
  if (parameters.length)
    throw Object.assign(
      metadataError(
        "Configured Prolific participant group was not found.",
        "not_found",
      ),
      { parameters },
    );
  return {
    ...(ids[0] ? { completionId: ids[0] } : {}),
    ...(ids[1] ? { abortedId: ids[1] } : {}),
  };
};

// Keep credentials and resolved IDs outside serializable experiment configuration.
const resolutions = new WeakMap<
  object,
  { token: string; context: string; ids: ProlificGroupResolution }
>();
const contextOf = (experiment: any) =>
  JSON.stringify([
    experiment.prolificWorkspaceProjectId || "",
    normalize(experiment._prolific2CompletionPathAddToGroup),
    normalize(experiment._prolific2AbortedAddToGroup),
  ]);
export const setProlificGroupResolution = (
  experiment: object,
  token: string,
  ids: ProlificGroupResolution,
): void => {
  resolutions.set(experiment, {
    token,
    context: contextOf(experiment),
    ids: { ...ids },
  });
};
export const getProlificGroupResolution = (
  experiment: object,
  token: string,
): ProlificGroupResolution | undefined => {
  const saved = resolutions.get(experiment);
  return saved?.token === token && saved.context === contextOf(experiment)
    ? { ...saved.ids }
    : undefined;
};
export const clearProlificGroupResolution = (experiment: object): void => {
  resolutions.delete(experiment);
};
