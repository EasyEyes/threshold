import JSZip from "jszip";
import {
  analyzeResultsFiles,
  orderAttemptsForTimeline,
  readResultsZip,
  timelineGroup,
  type OutcomeFile,
} from "../tools/outcomes/outcomes";

const csv = (columns: string[], rows: string[][]): string => {
  const cell = (value: string) =>
    /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  return [columns, ...rows].map((row) => row.map(cell).join(",")).join("\n");
};

const identityColumns = [
  "EasyEyesID",
  "ProlificParticipantID",
  "ProlificSessionID",
  "experiment",
  "date",
];

const resultFile = (
  name: string,
  participant: string,
  rows: Array<Record<string, string>>,
  options: {
    sessionId?: string;
    fileName?: string;
    omitProlificParticipantId?: boolean;
  } = {},
): OutcomeFile => {
  const columns = [
    ...identityColumns,
    ...new Set(rows.flatMap((row) => Object.keys(row))),
  ].filter(
    (column, index, all) =>
      all.indexOf(column) === index &&
      !(
        options.omitProlificParticipantId && column === "ProlificParticipantID"
      ),
  );
  return {
    name: options.fileName ?? `${name}.csv`,
    text: csv(
      columns,
      rows.map((row, index) =>
        columns.map((column) => {
          if (column === "EasyEyesID") return name;
          if (column === "ProlificParticipantID") return participant;
          if (column === "ProlificSessionID")
            return options.sessionId ?? `submission-${name}`;
          if (column === "experiment") return "Study";
          if (column === "date")
            return (
              row.date ?? `2026-12-09T00:00:${String(index).padStart(2, "0")}Z`
            );
          return row[column] ?? "";
        }),
      ),
    ),
  };
};

const prolificFile = (rows: string[][]): OutcomeFile => ({
  name: "Study.prolific.csv",
  text: csv(
    [
      "Submission id",
      "Participant id",
      "Status",
      "Started at",
      "Completed at",
      "Completion code",
    ],
    rows,
  ),
});

describe("participant outcome analysis", () => {
  test("separates requirement failures from compatible friction, including camera telemetry", () => {
    const summary = analyzeResultsFiles([
      resultFile("DistanceQuit", "person-compatible", [
        {
          currentFunction: "rcCalibration:trackDistance",
          error: "participant:tabClosed:rcCalibration:trackDistance",
          experimentCompleteBool: "FALSE",
        },
      ]),
      resultFile("WrongBrowser", "person-browser", [
        {
          currentFunction: "compatibilityFlow",
          error: "incompatible",
          unmetNeeds: "_needBrowser",
          completionCodeEnglish: "deviceIncompatible",
          experimentCompleteBool: "FALSE",
        },
      ]),
      resultFile("NoCamera", "person-camera", [
        {
          currentFunction: "compatChooseCamera",
          error: "rc:noCameraDetected",
          completionCodeEnglish: "deviceIncompatible",
          experimentCompleteBool: "FALSE",
        },
      ]),
      resultFile("ExternalClose", "person-external", [
        {
          currentFunction: "compatChooseCamera",
          error: "participant:tabClosed:compatChooseCamera",
          cameraAttemptJSON: JSON.stringify({
            unavailableReason: "external-only",
            eligibleCameras: [],
          }),
          experimentCompleteBool: "FALSE",
        },
      ]),
      resultFile("PermissionClose", "person-permission", [
        {
          currentFunction: "compatChooseCamera",
          error: "participant:tabClosed:compatChooseCamera",
          cameraAttemptJSON: JSON.stringify({
            unavailableReason: "permission-denied",
            eligibleCameras: [],
          }),
          experimentCompleteBool: "FALSE",
        },
      ]),
    ]);

    expect(summary.attempts.map((attempt) => attempt.compatibility)).toEqual([
      "compatible",
      "incompatible",
      "incompatible",
      "incompatible",
      "compatible",
    ]);
    expect(summary.attempts[3].compatibilityReason).toContain("external-only");
    expect(
      summary.stages.find((stage) => stage.id === "distance"),
    ).toMatchObject({
      people: 1,
      attempts: 1,
      compatiblePeople: 1,
      compatibleAttempts: 1,
      incompatiblePeople: 0,
      incompatibleAttempts: 0,
    });
    expect(summary.stages.find((stage) => stage.id === "camera")).toMatchObject(
      {
        people: 3,
        attempts: 3,
        compatiblePeople: 1,
        compatibleAttempts: 1,
        incompatiblePeople: 2,
        incompatibleAttempts: 2,
      },
    );
  });

  test("resolved early needs do not override later compatible progress", () => {
    const summary = analyzeResultsFiles([
      resultFile("RecoveredScreen", "person", [
        {
          currentFunction: "compatibilityFlow",
          unmetNeeds: "_needScreenHeightPx",
        },
        {
          currentFunction: "rcCalibration:trackDistance",
          error: "participant:tabClosed:rcCalibration:trackDistance",
        },
      ]),
    ]);
    expect(summary.attempts[0].compatibility).toBe("compatible");
    expect(summary.participants.incompatible).toBe(0);
  });

  test("a later eligible camera clears an earlier external-only camera failure", () => {
    const summary = analyzeResultsFiles([
      resultFile("CameraRecovered", "person", [
        {
          currentFunction: "compatChooseCamera",
          cameraAttemptJSON: JSON.stringify({
            unavailableReason: "external-only",
            eligibleCameras: [],
          }),
        },
        {
          currentFunction: "rcCalibration:trackDistance",
          error: "participant:tabClosed:rcCalibration:trackDistance",
          cameraAttemptJSON: JSON.stringify({
            unavailableReason: null,
            eligibleCameras: [{ name: "Built-in" }],
            selectedCamera: { name: "Built-in" },
          }),
        },
      ]),
    ]);
    expect(summary.attempts[0].compatibility).toBe("compatible");
    expect(summary.attempts[0].cameraReason).toBe("");
  });

  test("current runtime unload data preserves incompatibility after a later tab close", () => {
    const summary = analyzeResultsFiles([
      resultFile("FutureClose", "person", [
        {
          currentFunction: "compatibilityFlow",
          error: "incompatible",
          unmetNeeds: "_needBrowser",
          completionCodeEnglish: "deviceIncompatible",
        },
        {
          currentFunction: "titlePage",
          error: "participant:tabClosed:titlePage",
          unmetNeeds: "_needBrowser",
          completionCodeEnglish: "deviceIncompatible",
        },
      ]),
    ]);
    expect(summary.attempts[0].compatibility).toBe("incompatible");
  });

  test("needs remain decisive at participant-assisted and terminal stages", () => {
    const terminal = analyzeResultsFiles([
      resultFile("CameraNeed", "person", [
        {
          currentFunction: "compatChooseCamera",
          error: "participant:tabClosed:compatChooseCamera",
          unmetNeeds: "_needCamera",
        },
      ]),
    ]);
    expect(terminal.attempts[0].compatibility).toBe("incompatible");

    const sameStage = analyzeResultsFiles([
      resultFile("CameraNeedEarlier", "person", [
        {
          currentFunction: "compatChooseCamera",
          unmetNeeds: "_needCamera",
        },
        {
          currentFunction: "compatChooseCamera",
          error: "participant:tabClosed:compatChooseCamera",
        },
      ]),
    ]);
    expect(sameStage.attempts[0].compatibility).toBe("incompatible");
  });

  test("incompatible termination codes tolerate progress suffixes", () => {
    const summary = analyzeResultsFiles([
      resultFile("Suffix", "person", [
        {
          currentFunction: "compatibilityFlow",
          error: "incompatible (block 0/24)",
        },
      ]),
    ]);
    expect(summary.attempts[0].compatibility).toBe("incompatible");
    expect(summary.attempts[0].code).toBe("incompatible");
    expect(summary.attempts[0].codeDetail).toBe("incompatible (block 0/24)");
  });

  test("a completion makes the person compatible despite an earlier incompatible retry", () => {
    const summary = analyzeResultsFiles([
      resultFile("FirstWrongBrowser", "same-person", [
        {
          currentFunction: "compatibilityFlow",
          error: "incompatible",
          unmetNeeds: "_needBrowser",
        },
      ]),
      resultFile("LaterComplete", "same-person", [
        {
          currentFunction: "blocksLoopEnd",
          experimentCompleteBool: "TRUE",
          completionCodeEnglish: "completed",
        },
      ]),
    ]);

    expect(summary.participants).toMatchObject({
      compatible: 1,
      incompatible: 0,
      completed: 1,
      attempted: 1,
    });
    expect(
      summary.stages.find((stage) => stage.id === "complete"),
    ).toMatchObject({
      people: 1,
      attempts: 1,
    });
  });

  test("post-camera success establishes compatibility, but an early close does not erase a camera failure", () => {
    const recovered = analyzeResultsFiles([
      resultFile("ExternalFirst", "recovered-person", [
        {
          currentFunction: "compatChooseCamera",
          error: "rc:noCameraDetected",
        },
      ]),
      resultFile("DistanceLater", "recovered-person", [
        {
          currentFunction: "rcCalibration:trackDistance",
          error: "participant:tabClosed:rcCalibration:trackDistance",
        },
      ]),
    ]);
    expect(recovered.participants.compatible).toBe(1);
    expect(recovered.participants.incompatible).toBe(0);

    const unresolved = analyzeResultsFiles([
      resultFile("TitleFirst", "unresolved-person", [
        {
          currentFunction: "titlePage",
          error: "participant:tabClosed:titlePage",
        },
      ]),
      resultFile("ExternalLater", "unresolved-person", [
        {
          currentFunction: "compatChooseCamera",
          error: "participant:tabClosed:compatChooseCamera",
          cameraAttemptJSON: JSON.stringify({
            unavailableReason: "external-only",
          }),
        },
      ]),
    ]);
    expect(unresolved.participants.compatible).toBe(0);
    expect(unresolved.participants.incompatible).toBe(1);
  });

  test("counts unique people and retries independently at each stage", () => {
    const summary = analyzeResultsFiles([
      resultFile("WrongOne", "one", [
        { currentFunction: "compatibilityFlow", error: "incompatible" },
      ]),
      resultFile("WrongTwo", "one", [
        { currentFunction: "compatibilityFlow", error: "incompatible" },
      ]),
      resultFile("WrongThree", "two", [
        { currentFunction: "compatibilityFlow", error: "incompatible" },
      ]),
    ]);
    const stage = summary.stages.find((candidate) => candidate.id === "device");
    expect(stage).toMatchObject({ people: 2, attempts: 3 });
    expect(stage?.codes).toEqual([
      expect.objectContaining({ code: "incompatible", attempts: 3 }),
    ]);
  });

  test("retains whyQuit feedback and uses the existing trial-count convention", () => {
    const summary = analyzeResultsFiles([
      resultFile("LongRun", "person", [
        {
          currentFunction: "trialRoutineEnd",
          trials: "",
          "trials.thisN": "1",
          block: "1",
        },
        {
          currentFunction: "trialsLoopEnd",
          "trials.thisN": "1",
          block: "1",
        },
        {
          currentFunction: "popup:threshold",
          error: "fullscreenQuit (block 1/2, trial 1/2)",
          whyQuit: "Too difficult",
          "trials.thisN": "",
        },
      ]),
    ]);
    expect(summary.attempts[0]).toMatchObject({
      trials: 2,
      whyQuit: "Too difficult",
      stage: "trials",
    });
  });

  test("ambiguous submission IDs do not create false no-CSV records", () => {
    const summary = analyzeResultsFiles([
      resultFile(
        "RealAttempt",
        "same-person",
        [
          {
            currentFunction: "titlePage",
            error: "participant:tabClosed:titlePage",
          },
        ],
        { sessionId: "" },
      ),
      prolificFile([
        [
          "submission-1",
          "same-person",
          "RETURNED",
          "2026-12-09T00:00:00Z",
          "",
          "",
        ],
        [
          "submission-2",
          "same-person",
          "RETURNED",
          "2026-12-09T00:00:00Z",
          "",
          "",
        ],
      ]),
    ]);
    expect(summary.participants.attempted).toBe(1);
    expect(
      summary.stages.find((stage) => stage.id === "loading")?.attempts ?? 0,
    ).toBe(0);
    expect(summary.stages.find((stage) => stage.id === "title")?.attempts).toBe(
      1,
    );
  });

  test("recovers participant identity from standard filenames when the column is absent", () => {
    const prolificId = "0123456789abcdef01234567";
    const summary = analyzeResultsFiles([
      resultFile(
        "FirstAttempt",
        "",
        [
          {
            currentFunction: "titlePage",
            error: "participant:tabClosed:titlePage",
          },
        ],
        {
          fileName: `FirstAttempt_${prolificId}_Study_0001_2026-12-09.csv`,
          omitProlificParticipantId: true,
        },
      ),
      resultFile(
        "SecondAttempt",
        "",
        [
          {
            currentFunction: "titlePage",
            error: "participant:tabClosed:titlePage",
          },
        ],
        {
          fileName: `SecondAttempt_${prolificId}_Study_0001_2026-12-10.csv`,
          omitProlificParticipantId: true,
        },
      ),
    ]);
    expect(summary.participants.total).toBe(1);
    expect(summary.participants.attempted).toBe(1);
    expect(summary.attempts.map((attempt) => attempt.participantId)).toEqual([
      prolificId,
      prolificId,
    ]);
  });

  test("accounts for Prolific submissions with no EasyEyes attempt", () => {
    const summary = analyzeResultsFiles([
      resultFile("Complete", "present", [
        { currentFunction: "blocksLoopEnd", experimentCompleteBool: "TRUE" },
      ]),
      prolificFile([
        ["returned-never-started", "absent-1", "RETURNED", "", "", ""],
        [
          "started-no-csv",
          "absent-2",
          "RETURNED",
          "2026-12-09T00:00:00Z",
          "",
          "",
        ],
        [
          "submission-Complete",
          "present",
          "APPROVED",
          "2026-12-09T00:00:00Z",
          "2026-12-09T01:00:00Z",
          "123",
        ],
      ]),
    ]);
    expect(summary.stages.find((stage) => stage.id === "before")).toMatchObject(
      {
        people: 1,
        attempts: 1,
      },
    );
    expect(
      summary.stages.find((stage) => stage.id === "loading"),
    ).toMatchObject({
      label: "No EasyEyes data",
      people: 1,
      attempts: 1,
    });
    expect(
      summary.attempts.find((attempt) => attempt.id === "Complete")
        ?.prolificStatus,
    ).toBe("APPROVED");
    expect(summary.participants.attempted).toBe(1);
    expect(
      summary.attempts.find(
        (attempt) => attempt.prolificSessionId === "started-no-csv",
      )?.compatibilityReason,
    ).toBe("No EasyEyes CSV in this archive");
  });

  test("legacy tab-close needs do not masquerade as failed requirements", () => {
    const summary = analyzeResultsFiles([
      resultFile("LegacyClose", "person", [
        {
          currentFunction: "titlePage",
          unmetNeeds: "participant:tabClosed:titlePage (block 0/2)",
          experimentCompleteBool: "FALSE",
        },
      ]),
    ]);
    expect(summary.attempts[0].compatibility).toBe("compatible");
    expect(summary.attempts[0].code).toBe("participant:tabClosed");
    expect(summary.attempts[0].codeDetail).toBe(
      "participant:tabClosed:titlePage (block 0/2)",
    );
  });

  test("ignores pretest and cursor CSVs rather than counting them as attempts", () => {
    const auxiliary = resultFile("Auxiliary", "auxiliary-person", [
      { currentFunction: "titlePage" },
    ]);
    const summary = analyzeResultsFiles([
      { ...auxiliary, name: "pretest.csv" },
      { ...auxiliary, name: "cursor/events.csv" },
      { ...auxiliary, name: "nested/pretest/data.csv" },
      resultFile("RealAttempt", "real-person", [
        {
          currentFunction: "titlePage",
          error: "participant:tabClosed:titlePage",
        },
      ]),
    ]);
    expect(summary.attempts.map((attempt) => attempt.id)).toEqual([
      "RealAttempt",
    ]);
    expect(summary.participants.total).toBe(1);
  });

  test("reads results ZIPs through the shared ZIP and CSV utilities", async () => {
    const attempt = resultFile("Complete", "present", [
      { currentFunction: "blocksLoopEnd", experimentCompleteBool: "TRUE" },
    ]);
    const zip = new JSZip();
    zip.file("nested/Complete.csv", attempt.text);
    zip.file("__MACOSX/ignored.csv", "not,a,result\n");
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const summary = await readResultsZip({
      name: "Study.results.zip",
      arrayBuffer: async () =>
        bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength,
        ),
    });
    expect(summary.archiveName).toBe("Study.results.zip");
    expect(summary.attempts).toHaveLength(1);
    expect(summary.participants).toMatchObject({ compatible: 1, completed: 1 });
  });

  test("timeline groups are consistent and compatible exits are always last", () => {
    const summary = analyzeResultsFiles([
      resultFile("CompatibleExit", "one", [
        {
          currentFunction: "titlePage",
          error: "participant:tabClosed:titlePage",
        },
      ]),
      resultFile("NoOutcome", "two", [{ currentFunction: "titlePage" }]),
      resultFile("IncompatibleFeedback", "three-b", [
        {
          currentFunction: "titlePage",
          completionCodeEnglish: "deviceIncompatible",
          whyQuit: "Wrong device",
        },
      ]),
      resultFile("Incompatible", "three", [
        {
          currentFunction: "titlePage",
          completionCodeEnglish: "deviceIncompatible",
        },
      ]),
      resultFile("Complete", "four", [
        { currentFunction: "blocksLoopEnd", experimentCompleteBool: "TRUE" },
      ]),
      resultFile("FeedbackExit", "five", [
        {
          currentFunction: "titlePage",
          error: "fullscreenQuit",
          whyQuit: "Too long",
        },
      ]),
    ]);
    const ordered = orderAttemptsForTimeline(summary.attempts);
    expect(ordered.map((attempt) => attempt.id)).toEqual([
      "Incompatible",
      "IncompatibleFeedback",
      "NoOutcome",
      "Complete",
      "CompatibleExit",
      "FeedbackExit",
    ]);
    expect(ordered.map(timelineGroup)).toEqual([
      "incompatible",
      "incompatible",
      "unknown",
      "complete",
      "exit",
      "exit",
    ]);
  });

  test("completion codes supply outcomes without making completion code alone sufficient", () => {
    const summary = analyzeResultsFiles([
      resultFile("CodeOnlyIncompatible", "one", [
        {
          currentFunction: "compatibilityFlow",
          completionCodeEnglish: "deviceIncompatible",
        },
      ]),
      resultFile("CodeOnlyAborted", "two", [
        {
          currentFunction: "titlePage",
          completionCodeEnglish: "aborted",
        },
      ]),
      resultFile("CodeOnlyCompleted", "three", [
        {
          currentFunction: "blocksLoopEnd",
          completionCodeEnglish: "completed",
        },
      ]),
    ]);
    expect(summary.attempts.map((attempt) => attempt.code)).toEqual([
      "deviceIncompatible",
      "aborted",
      "No outcome recorded",
    ]);
    expect(summary.attempts.map((attempt) => attempt.complete)).toEqual([
      false,
      false,
      false,
    ]);
  });

  test("header-only CSVs are not attempts", () => {
    const summary = analyzeResultsFiles([
      { name: "HeaderOnly.csv", text: "EasyEyesID,experiment,date\n" },
    ]);
    expect(summary.attempts).toEqual([]);
    expect(summary.participants.total).toBe(0);
  });

  test("blank attempts remain uncertain rather than being called compatible", () => {
    const summary = analyzeResultsFiles([
      resultFile("Blank", "person", [{ date: "2026-12-09T00:00:00Z" }]),
    ]);
    expect(summary.attempts[0].compatibility).toBe("unknown");
    expect(summary.participants.unknown).toBe(1);
  });
});
