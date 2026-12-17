import JSZip from "jszip";
import { flattenZipEntries } from "../../preprocess/zipUtils";
import { parseSessionDate } from "../../preprocess/sessionDate";
import { parseCsv } from "../repair/engine";
import { parseSpreadsheetBytes } from "../../preprocess/spreadsheet/spreadsheet";
import { filterDisabledConditionsFromParsed } from "../../preprocess/disabledConditions";
import { EstimateDurationForScientistPage } from "../../preprocess/getDuration";

export type Compatibility = "compatible" | "incompatible" | "unknown";

export interface OutcomeFile {
  name: string;
  text: string;
}

export interface OutcomeAttempt {
  id: string;
  file: string;
  participantId: string;
  prolificSessionId: string;
  stage: string;
  rawStage: string;
  code: string;
  codeDetail: string;
  compatibility: Compatibility;
  compatibilityReason: string;
  complete: boolean;
  trials: number;
  whyQuit: string;
  needs: string[];
  cameraReason: string;
  device: string;
  start: string;
  end: string;
  prolificStatus: string;
  prolificCode: string;
  prolificEstimateMin: number | null;
  easyEyesAttempt: boolean;
}

export const easyEyesCodeForDisplay = (
  attempt: Pick<OutcomeAttempt, "code" | "codeDetail">,
): string =>
  attempt.code === "Incomplete" ||
  attempt.code === "Active at export" ||
  attempt.code === "No EasyEyes CSV"
    ? "-"
    : attempt.codeDetail;

export type TimelineGroup =
  | "complete"
  | "incompatible"
  | "no-data"
  | "unfinished"
  | "timed-out"
  | "ongoing"
  | "exit";

export const timelineGroup = (attempt: OutcomeAttempt): TimelineGroup => {
  if (attempt.complete) return "complete";
  if (attempt.compatibility === "incompatible") return "incompatible";
  if (attempt.code === "Active at export") return "ongoing";
  if (!attempt.easyEyesAttempt) return "no-data";
  if (attempt.code === "Incomplete")
    return attempt.prolificStatus === "TIMED-OUT" ? "timed-out" : "unfinished";
  return "exit";
};

export const orderAttemptsForTimeline = (
  attempts: readonly OutcomeAttempt[],
): OutcomeAttempt[] => {
  const rank: Record<TimelineGroup, number> = {
    incompatible: 0,
    "no-data": 1,
    unfinished: 2,
    "timed-out": 3,
    ongoing: 4,
    complete: 5,
    exit: 6,
  };
  return attempts
    .map((attempt, index) => ({ attempt, index }))
    .sort(
      (a, b) =>
        rank[timelineGroup(a.attempt)] - rank[timelineGroup(b.attempt)] ||
        Number(Boolean(a.attempt.whyQuit)) -
          Number(Boolean(b.attempt.whyQuit)) ||
        a.index - b.index,
    )
    .map(({ attempt }) => attempt);
};

export interface OutcomeCode {
  code: string;
  attempts: number;
  people: number;
  compatibleAttempts: number;
  incompatibleAttempts: number;
  unknownAttempts: number;
}

export interface OutcomeStage {
  id: string;
  label: string;
  people: number;
  attempts: number;
  compatiblePeople: number;
  compatibleAttempts: number;
  incompatiblePeople: number;
  incompatibleAttempts: number;
  unknownPeople: number;
  unknownAttempts: number;
  codes: OutcomeCode[];
}

export interface OutcomeSummary {
  archiveName: string;
  experimentName: string;
  attempts: OutcomeAttempt[];
  participantAttempts: OutcomeAttempt[];
  stages: OutcomeStage[];
  participants: {
    total: number;
    attempted: number;
    compatible: number;
    incompatible: number;
    unknown: number;
    completed: number;
  };
  prolificSubmissions: number;
  prolificEstimateMin: number | null;
  compilerEstimateSec: number | null;
}

export const OUTCOME_STAGES = [
  { id: "before", label: "Before EasyEyes" },
  { id: "loading", label: "No EasyEyes data" },
  { id: "device", label: "Device check" },
  { id: "title", label: "Title" },
  { id: "camera", label: "Camera" },
  { id: "consent", label: "Consent" },
  { id: "screen", label: "Screen size" },
  { id: "distance", label: "Distance" },
  { id: "precision", label: "Display precision" },
  { id: "sound", label: "Sound" },
  { id: "trials", label: "Trials" },
  { id: "debrief", label: "Debrief / save" },
  { id: "complete", label: "Complete" },
  { id: "other", label: "Other" },
] as const;

const TRUE = (value: string): boolean => value.trim().toUpperCase() === "TRUE";
const nonempty = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

const records = (file: OutcomeFile): Record<string, string>[] => {
  const parsed = parseCsv(file.text);
  return parsed.rows.map((row) =>
    Object.fromEntries(
      parsed.header.map((name, index) => [name, row[index] ?? ""]),
    ),
  );
};

const lastValue = (rows: Record<string, string>[], column: string): string => {
  for (let index = rows.length - 1; index >= 0; index--) {
    const value = rows[index][column];
    if (nonempty(value)) return value.trim();
  }
  return "";
};

const firstValue = (
  rows: Record<string, string>[],
  ...columns: string[]
): string => {
  for (const column of columns) {
    for (const row of rows) {
      const value = row[column];
      if (nonempty(value)) return value.trim();
    }
  }
  return "";
};

const baseName = (path: string): string => path.split("/").pop() ?? path;

const directIncompatibilityCode = (error: string): string =>
  error.match(/^(?:incompatible|compatibilityNotMet)(?=$|[\s(:])/i)?.[0] ?? "";

const codeFor = (error: string, complete: boolean, completionCode: string) => {
  if (complete)
    return { code: "completed", detail: completionCode || "completed" };
  if (error.startsWith("participant:tabClosed"))
    return { code: "participant:tabClosed", detail: error };
  if (error.startsWith("fullscreenQuit") || error.startsWith("fullscreenExit"))
    return { code: "fullscreenQuit", detail: error };
  if (error.startsWith("_crash:")) return { code: "_crash", detail: error };
  const incompatibility = directIncompatibilityCode(error);
  if (incompatibility) return { code: incompatibility, detail: error };
  if (error.startsWith("{")) {
    try {
      const parsed = JSON.parse(error);
      const detail = String(parsed.error ?? parsed.message ?? error).split(
        "\n",
      )[0];
      return { code: "Runtime error", detail };
    } catch {
      return { code: "Runtime error", detail: error.split("\n")[0] };
    }
  }
  if (error) return { code: error.split("\n")[0], detail: error };
  if (completionCode && completionCode !== "completed")
    return { code: completionCode, detail: completionCode };
  return {
    code: "Incomplete",
    detail:
      "Saved EasyEyes data ends without a termination or completion record.",
  };
};

const stageFor = (rawStage: string, complete: boolean): string => {
  if (complete) return "complete";
  const value = rawStage.toLowerCase();
  if (!value) return "other";
  if (value.includes("compatibility") || value === "displayneedspage")
    return "device";
  if (value.includes("titlepage")) return "title";
  if (value.includes("camera") || value.includes("choosecamera"))
    return "camera";
  if (value.includes("consent")) return "consent";
  if (value.includes("screensize")) return "screen";
  if (
    value.includes("trackdistance") ||
    value.includes("distancecalibration") ||
    value.includes("objecttest")
  )
    return "distance";
  if (value.includes("displayprecision") || value.includes("colorpipeline"))
    return "precision";
  if (
    value.includes("sound") ||
    value.includes("headphone") ||
    value.includes("volume")
  )
    return "sound";
  if (
    value.includes("debrief") ||
    value.includes("finalsave") ||
    value.includes("quit")
  )
    return "debrief";
  if (
    value.includes("trial") ||
    value.includes("instruction") ||
    value.includes("filterroutine") ||
    value.includes("blocksloop") ||
    value.includes("popup:") ||
    value.includes("questionandanswer")
  )
    return "trials";
  return "other";
};

interface CameraFacts {
  reason: string;
  eligible: boolean;
  selected: boolean;
}

const cameraFacts = (rows: Record<string, string>[]): CameraFacts => {
  const facts: CameraFacts = { reason: "", eligible: false, selected: false };
  for (const row of rows) {
    const raw = row.cameraAttemptJSON;
    if (!nonempty(raw)) continue;
    try {
      const attempt = JSON.parse(raw);
      const reason = String(
        attempt.unavailableReason ?? attempt.outcome?.reason ?? "",
      );
      const eligible =
        Array.isArray(attempt.eligibleCameras) &&
        attempt.eligibleCameras.length > 0;
      const selected = Boolean(attempt.selectedCamera);
      if (eligible || selected) facts.reason = "";
      else if (reason) facts.reason = reason;
      if (eligible) facts.eligible = true;
      if (selected) facts.selected = true;
    } catch {
      // Older attempts may lack telemetry or carry a truncated record.
    }
  }
  return facts;
};

const requirementNeeds = (rows: Record<string, string>[]): string[] => {
  const needs = new Set<string>();
  for (const row of rows) {
    for (const column of ["unmetNeeds", "compatibilityUnmetNeeds"]) {
      const raw = row[column];
      if (!nonempty(raw)) continue;
      const matches = raw.match(
        /_(?:need[A-Za-z0-9]+|screenFloat16Bool|screenColor[A-Za-z0-9]*|screenWidth[A-Za-z0-9]*|screenHeight[A-Za-z0-9]*)/g,
      );
      matches?.forEach((need) => needs.add(need));
    }
  }
  return [...needs];
};

const currentRequirementNeeds = (rows: Record<string, string>[]): string[] => {
  let latestIndex = -1;
  let latestNeeds: string[] = [];
  rows.forEach((row, index) => {
    const needs = requirementNeeds([row]);
    if (needs.length) {
      latestIndex = index;
      latestNeeds = needs;
    }
  });
  if (latestIndex < 0) return [];
  const latestStage = stageFor(rows[latestIndex].currentFunction ?? "", false);
  for (let index = latestIndex + 1; index < rows.length; index++) {
    const row = rows[index];
    const fn = row.currentFunction?.trim() ?? "";
    if (fn && stageFor(fn, false) !== latestStage) return [];
    const camera = cameraFacts([row]);
    if (camera.eligible || camera.selected) return [];
  }
  return latestNeeds;
};

const cameraRequirementFailure = (reason: string): boolean =>
  /^(?:external-only|no-devices|no-device|no-camera|no-camera-detected|no-built-in-camera)$/i.test(
    reason,
  );

const cameraPermissionIssue = (reason: string): boolean =>
  /permission|not-granted|denied|dismissed/i.test(reason);

const compatibilityFor = (
  complete: boolean,
  error: string,
  completionCode: string,
  needs: string[],
  camera: CameraFacts,
  hasProgress: boolean,
): { compatibility: Compatibility; reason: string } => {
  if (complete)
    return {
      compatibility: "compatible",
      reason: "Completed an EasyEyes attempt",
    };
  if (needs.length)
    return {
      compatibility: "incompatible",
      reason: `Failed requirements: ${needs.join(", ")}`,
    };
  if (cameraRequirementFailure(camera.reason))
    return {
      compatibility: "incompatible",
      reason: `Camera requirement: ${camera.reason}`,
    };
  if (cameraPermissionIssue(camera.reason))
    return {
      compatibility: "compatible",
      reason: `Camera access issue, not a device failure: ${camera.reason}`,
    };
  if (directIncompatibilityCode(error))
    return {
      compatibility: "incompatible",
      reason: "Recorded device-compatibility rejection",
    };
  if (/^rc:(?:noCameraDetected|noBuiltInCamera)/i.test(error))
    return {
      compatibility: "incompatible",
      reason: "Required camera unavailable",
    };
  if (completionCode === "deviceIncompatible")
    return {
      compatibility: "incompatible",
      reason: "Recorded deviceIncompatible completion",
    };
  if (/^compatibility:unclassifiedRejection/i.test(error))
    return {
      compatibility: "unknown",
      reason: "Unclassified compatibility rejection",
    };
  if (hasProgress)
    return {
      compatibility: "compatible",
      reason: "No unmet device requirement recorded",
    };
  return {
    compatibility: "unknown",
    reason: "No compatibility evidence recorded",
  };
};

const prolificIdFromFilename = (
  fileName: string,
  easyEyesId: string,
): string => {
  if (!easyEyesId) return "";
  const base = baseName(fileName).replace(/\.csv$/i, "");
  const prefix = `${easyEyesId}_`;
  if (!base.startsWith(prefix)) return "";
  const candidate = base.slice(prefix.length).split("_")[0];
  return /^[0-9a-f]{24}$/i.test(candidate) ? candidate : "";
};

const auxiliaryResultFile = (file: OutcomeFile): boolean => {
  const segments = file.name.toLowerCase().split(/[\\/]/);
  return (
    segments.some((segment) => segment === "cursor" || segment === "pretest") ||
    /^pretest[._-]/i.test(baseName(file.name))
  );
};

const parseAttempt = (file: OutcomeFile): OutcomeAttempt | null => {
  const rows = records(file);
  if (!rows.length) return null;
  const complete = rows.some((row) => TRUE(row.experimentCompleteBool ?? ""));
  const errorRow = [...rows].reverse().find((row) => nonempty(row.error));
  const error = errorRow?.error.trim() ?? "";
  const legacyTerminationRow = error
    ? undefined
    : [...rows]
        .reverse()
        .find((row) => /^participant:tabClosed/i.test(row.unmetNeeds ?? ""));
  const lastFunction = lastValue(rows, "currentFunction");
  const rawStage =
    (errorRow ?? legacyTerminationRow)?.currentFunction?.trim() || lastFunction;
  const completionCode = lastValue(rows, "completionCodeEnglish");
  const camera = cameraFacts(rows);
  const needs = requirementNeeds(rows);
  const currentNeeds = currentRequirementNeeds(rows);
  const stage = stageFor(rawStage, complete);
  const trials = rows.reduce(
    (count, row) => count + (nonempty(row["trials.thisN"]) ? 1 : 0),
    0,
  );
  const hasProgress = Boolean(rawStage || trials || complete);
  const verdict = compatibilityFor(
    complete,
    error,
    completionCode,
    currentNeeds,
    camera,
    hasProgress,
  );
  const coded = codeFor(
    error || legacyTerminationRow?.unmetNeeds.trim() || "",
    complete,
    completionCode,
  );
  const easyEyesId = firstValue(rows, "EasyEyesID", "PavloviaSessionID");
  const estimateValue = Number(firstValue(rows, "_online2Minutes"));
  const prolificEstimateMin =
    Number.isFinite(estimateValue) && estimateValue > 0 ? estimateValue : null;
  const participantId =
    firstValue(rows, "ProlificParticipantID") ||
    prolificIdFromFilename(file.name, easyEyesId) ||
    firstValue(rows, "participant", "EasyEyesID");
  const device = [
    firstValue(rows, "deviceType"),
    firstValue(rows, "deviceSystem"),
    firstValue(rows, "deviceBrowser"),
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    id: easyEyesId || baseName(file.name).replace(/\.csv$/i, ""),
    file: file.name,
    participantId: participantId || `file:${file.name}`,
    prolificSessionId: firstValue(rows, "ProlificSessionID"),
    stage,
    rawStage: rawStage || "No recorded stage",
    code: coded.code,
    codeDetail: coded.detail,
    compatibility: verdict.compatibility,
    compatibilityReason: verdict.reason,
    complete,
    trials,
    whyQuit: lastValue(rows, "whyQuit"),
    needs,
    cameraReason: camera.reason,
    device,
    start: firstValue(rows, "date"),
    end: lastValue(rows, "date"),
    prolificStatus: "",
    prolificCode: "",
    prolificEstimateMin,
    easyEyesAttempt: true,
  };
};

interface ProlificSubmission {
  submissionId: string;
  participantId: string;
  status: string;
  started: string;
  completed: string;
  code: string;
}

const prolificSubmissions = (file?: OutcomeFile): ProlificSubmission[] => {
  if (!file) return [];
  return records(file).map((row) => ({
    submissionId: row["Submission id"]?.trim() ?? "",
    participantId: row["Participant id"]?.trim() ?? "",
    status: row.Status?.trim() ?? "",
    started: row["Started at"]?.trim() ?? "",
    completed: row["Completed at"]?.trim() ?? "",
    code: row["Completion code"]?.trim() ?? "",
  }));
};

const syntheticAttempt = (submission: ProlificSubmission): OutcomeAttempt => ({
  id: submission.submissionId || submission.participantId,
  file: "Prolific report",
  participantId:
    submission.participantId || `submission:${submission.submissionId}`,
  prolificSessionId: submission.submissionId,
  stage: submission.started ? "loading" : "before",
  rawStage: submission.started
    ? "Started on Prolific; no EasyEyes CSV"
    : "Returned without starting",
  code: submission.started
    ? "No EasyEyes CSV"
    : `Prolific ${submission.status || "RETURNED"}`,
  codeDetail: submission.started
    ? "No EasyEyes CSV in this archive"
    : `Prolific status: ${submission.status || "RETURNED"}`,
  compatibility: "unknown",
  compatibilityReason: "No EasyEyes CSV in this archive",
  complete: false,
  trials: 0,
  whyQuit: "",
  needs: [],
  cameraReason: "",
  device: "",
  start: submission.started,
  end: submission.completed,
  prolificStatus: submission.status,
  prolificCode: submission.code,
  prolificEstimateMin: null,
  easyEyesAttempt: false,
});

const demonstratesCompatibility = (attempt: OutcomeAttempt): boolean => {
  if (!attempt.easyEyesAttempt || attempt.compatibility !== "compatible")
    return false;
  if (attempt.complete || attempt.trials > 0) return true;
  if (
    ["screen", "distance", "precision", "sound", "trials", "debrief"].includes(
      attempt.stage,
    )
  )
    return true;
  return attempt.stage === "camera" && !attempt.cameraReason;
};

const stageSummaries = (attempts: OutcomeAttempt[]): OutcomeStage[] =>
  OUTCOME_STAGES.map((definition) => {
    const stageAttempts = attempts.filter(
      (attempt) => attempt.stage === definition.id,
    );
    const codes = new Map<string, OutcomeAttempt[]>();
    for (const attempt of stageAttempts) {
      const group = codes.get(attempt.code) ?? [];
      group.push(attempt);
      codes.set(attempt.code, group);
    }
    return {
      ...definition,
      people: new Set(stageAttempts.map((attempt) => attempt.participantId))
        .size,
      attempts: stageAttempts.length,
      compatiblePeople: new Set(
        stageAttempts
          .filter((attempt) => attempt.compatibility === "compatible")
          .map((attempt) => attempt.participantId),
      ).size,
      compatibleAttempts: stageAttempts.filter(
        (attempt) => attempt.compatibility === "compatible",
      ).length,
      incompatiblePeople: new Set(
        stageAttempts
          .filter((attempt) => attempt.compatibility === "incompatible")
          .map((attempt) => attempt.participantId),
      ).size,
      incompatibleAttempts: stageAttempts.filter(
        (attempt) => attempt.compatibility === "incompatible",
      ).length,
      unknownPeople: new Set(
        stageAttempts
          .filter((attempt) => attempt.compatibility === "unknown")
          .map((attempt) => attempt.participantId),
      ).size,
      unknownAttempts: stageAttempts.filter(
        (attempt) => attempt.compatibility === "unknown",
      ).length,
      codes: [...codes.entries()]
        .map(([code, codeAttempts]) => ({
          code,
          attempts: codeAttempts.length,
          people: new Set(codeAttempts.map((attempt) => attempt.participantId))
            .size,
          compatibleAttempts: codeAttempts.filter(
            (attempt) => attempt.compatibility === "compatible",
          ).length,
          incompatibleAttempts: codeAttempts.filter(
            (attempt) => attempt.compatibility === "incompatible",
          ).length,
          unknownAttempts: codeAttempts.filter(
            (attempt) => attempt.compatibility === "unknown",
          ).length,
        }))
        .sort(
          (a, b) => b.attempts - a.attempts || a.code.localeCompare(b.code),
        ),
    };
  });

const participantSummary = (attempts: OutcomeAttempt[]) => {
  const groups = new Map<string, OutcomeAttempt[]>();
  for (const attempt of attempts) {
    const group = groups.get(attempt.participantId) ?? [];
    group.push(attempt);
    groups.set(attempt.participantId, group);
  }
  let compatible = 0;
  let incompatible = 0;
  let unknown = 0;
  let completed = 0;
  for (const group of groups.values()) {
    if (group.some((attempt) => attempt.complete)) {
      compatible++;
      completed++;
    } else if (group.some(demonstratesCompatibility)) compatible++;
    else if (group.some((attempt) => attempt.compatibility === "incompatible"))
      incompatible++;
    else if (group.some((attempt) => attempt.compatibility === "compatible"))
      compatible++;
    else unknown++;
  }
  return {
    total: groups.size,
    attempted: [...groups.values()].filter((group) =>
      group.some((attempt) => attempt.easyEyesAttempt),
    ).length,
    compatible,
    incompatible,
    unknown,
    completed,
  };
};

const describeUnfinishedAttempt = (attempt: OutcomeAttempt): void => {
  if (attempt.code !== "Incomplete") return;
  if (attempt.prolificStatus === "ACTIVE") {
    attempt.code = "Active at export";
    attempt.codeDetail =
      "Prolific status was ACTIVE at export; no EasyEyes exit was recorded.";
  } else if (attempt.prolificStatus) {
    attempt.codeDetail = `Prolific status was ${attempt.prolificStatus}; no EasyEyes exit was recorded.`;
  }
};

const outcomeTimeMs = (text: string): number | null => {
  const sessionDate = parseSessionDate(text);
  if (sessionDate) return sessionDate.date.getTime();
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? parsed : null;
};

export const attemptStartTimeMs = (
  attempt: Pick<OutcomeAttempt, "start">,
): number | null => outcomeTimeMs(attempt.start);

export const attemptEndTimeMs = (
  attempt: Pick<OutcomeAttempt, "end" | "start">,
): number | null => outcomeTimeMs(attempt.end || attempt.start);

const attemptTimestamp = (attempt: OutcomeAttempt): number =>
  attemptEndTimeMs(attempt) ?? 0;

const latestAttempt = (attempts: OutcomeAttempt[]): OutcomeAttempt =>
  attempts.reduce((latest, attempt) =>
    attemptTimestamp(attempt) >= attemptTimestamp(latest) ? attempt : latest,
  );

const bestAttempt = (attempts: OutcomeAttempt[]): OutcomeAttempt => {
  const completed = attempts.filter((attempt) => attempt.complete);
  if (completed.length) return latestAttempt(completed);
  const demonstrated = attempts.filter(demonstratesCompatibility);
  if (demonstrated.length) return latestAttempt(demonstrated);
  const incompatible = attempts.filter(
    (attempt) => attempt.compatibility === "incompatible",
  );
  if (incompatible.length) return latestAttempt(incompatible);
  const compatible = attempts.filter(
    (attempt) => attempt.compatibility === "compatible",
  );
  if (compatible.length) return latestAttempt(compatible);
  return latestAttempt(attempts);
};

const selectParticipantAttempts = (
  attempts: OutcomeAttempt[],
): OutcomeAttempt[] => {
  const groups = new Map<string, OutcomeAttempt[]>();
  for (const attempt of attempts) {
    const group = groups.get(attempt.participantId) ?? [];
    group.push(attempt);
    groups.set(attempt.participantId, group);
  }
  return [...groups.values()].map(bestAttempt);
};

export const analyzeResultsFiles = (files: OutcomeFile[]): OutcomeSummary => {
  const prolificFile = files.find((file) =>
    /\.prolific\.csv$/i.test(baseName(file.name)),
  );
  const submissions = prolificSubmissions(prolificFile);
  const bySubmission = new Map(
    submissions.map((submission) => [submission.submissionId, submission]),
  );
  const byParticipant = new Map<string, ProlificSubmission[]>();
  for (const submission of submissions) {
    const group = byParticipant.get(submission.participantId) ?? [];
    group.push(submission);
    byParticipant.set(submission.participantId, group);
  }
  const resultFiles = files.filter(
    (file) =>
      /\.csv$/i.test(baseName(file.name)) &&
      !/\.prolific\.csv$/i.test(baseName(file.name)) &&
      !auxiliaryResultFile(file),
  );
  const attempts = resultFiles
    .map(parseAttempt)
    .filter((attempt): attempt is OutcomeAttempt => attempt !== null);
  const matchedSubmissions = new Set<string>();
  for (const attempt of attempts) {
    const submission =
      (attempt.prolificSessionId
        ? bySubmission.get(attempt.prolificSessionId)
        : undefined) ??
      (byParticipant.get(attempt.participantId)?.length === 1
        ? byParticipant.get(attempt.participantId)?.[0]
        : undefined);
    if (!submission) continue;
    attempt.prolificStatus = submission.status;
    attempt.prolificCode = submission.code;
    matchedSubmissions.add(submission.submissionId);
  }
  const participantsWithAttempts = new Set(
    attempts.map((attempt) => attempt.participantId),
  );
  attempts.forEach(describeUnfinishedAttempt);
  for (const submission of submissions) {
    if (
      !matchedSubmissions.has(submission.submissionId) &&
      !participantsWithAttempts.has(submission.participantId)
    )
      attempts.push(syntheticAttempt(submission));
  }
  let experimentName = baseName(prolificFile?.name ?? "").replace(
    /\.prolific\.csv$/i,
    "",
  );
  if (!experimentName) {
    for (const file of resultFiles) {
      experimentName = firstValue(records(file), "experiment", "expName");
      if (experimentName) break;
    }
  }
  if (!experimentName) experimentName = "Results";
  return {
    archiveName: "",
    experimentName,
    attempts,
    participantAttempts: selectParticipantAttempts(attempts),
    stages: stageSummaries(attempts),
    participants: participantSummary(attempts),
    prolificSubmissions: submissions.length,
    prolificEstimateMin:
      attempts.find((attempt) => attempt.prolificEstimateMin !== null)
        ?.prolificEstimateMin ?? null,
    compilerEstimateSec: null,
  };
};

export const readResultsZip = async (source: {
  name?: string;
  arrayBuffer: () => Promise<ArrayBuffer>;
}): Promise<OutcomeSummary> => {
  const zip = await JSZip.loadAsync(await source.arrayBuffer());
  const entries = flattenZipEntries(zip).filter(({ name }) =>
    /\.csv$/i.test(name),
  );
  const files: OutcomeFile[] = [];
  for (const { entry } of entries)
    files.push({ name: entry.name, text: await entry.async("string") });
  const summary = analyzeResultsFiles(files);
  summary.archiveName = source.name ?? "Results archive";
  return summary;
};

export const readCompilerEstimateSec = async (source: {
  arrayBuffer: () => Promise<ArrayBuffer>;
}): Promise<number | null> => {
  const zip = await JSZip.loadAsync(await source.arrayBuffer());
  const entries = flattenZipEntries(zip).filter(
    ({ name, entry }) => /\.xlsx$/i.test(name) && !/phrases/i.test(entry.name),
  );
  for (const { name, entry } of entries) {
    const parsed = parseSpreadsheetBytes(name, await entry.async("uint8array"));
    const filtered = filterDisabledConditionsFromParsed(parsed.rows);
    return EstimateDurationForScientistPage({ data: filtered.data });
  }
  return null;
};
