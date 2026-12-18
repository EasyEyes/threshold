import {
  OUTCOME_STAGES,
  attemptEndTimeMs,
  attemptStartTimeMs,
  easyEyesCodeForDisplay,
  orderAttemptsForTimeline,
  readCompilerEstimateSec,
  readResultsZip,
  timelineGroup,
  type OutcomeAttempt,
  type OutcomeCode,
  type OutcomeSummary,
} from "./outcomes";
import { isSourceArchiveFileName } from "../../preprocess/zipUtils";

const byId = <T extends Element = HTMLElement>(id: string): T => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as unknown as T;
};

const esc = (value: unknown): string =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const count = (people: number, attempts: number): string =>
  attempts ? `${people} (${attempts})` : "—";

const codeHtml = (code: OutcomeCode): string => {
  const classification =
    code.code === "completed"
      ? "compatible"
      : code.incompatibleAttempts && !code.compatibleAttempts
      ? "incompatible"
      : "";
  return `<span class="code ${classification}">${esc(code.code)} ×${
    code.attempts
  }</span>`;
};

const renderCards = (summary: OutcomeSummary) => {
  const participants = summary.participants;
  const submissions = summary.prolificSubmissions || participants.total;
  const withoutAttempt = Math.max(0, submissions - participants.attempted);
  const withoutCompatible = Math.max(
    0,
    participants.attempted - participants.compatible,
  );
  byId("participantCards").innerHTML = `
    <div class="panel metric submissions">
      <strong>${submissions}</strong>
      <span>Submissions</span>
      <small>Total participants from Prolific</small>
    </div>
    <div class="panel metric attempts">
      <strong>${participants.attempted}</strong>
      <span>Participants with saved data</span>
      <small>${withoutAttempt} participants with no saved EasyEyes data</small>
    </div>
    <div class="panel metric compatible">
      <strong>${participants.compatible}</strong>
      <span>Device-compatible participants</span>
      <small>${withoutCompatible} eliminated by incompatibility</small>
    </div>
    <div class="panel metric completed">
      <strong>${participants.completed}</strong>
      <span>Completed participants</span>
      <small>${
        participants.compatible - participants.completed
      } did not complete</small>
    </div>`;
};

const renderTable = (summary: OutcomeSummary) => {
  byId("outcomeRows").innerHTML = summary.stages
    .filter((stage) => stage.attempts)
    .map(
      (stage) => `<tr>
        <td>${esc(stage.label)}</td>
        <td class="number">${count(
          stage.compatiblePeople,
          stage.compatibleAttempts,
        )}</td>
        <td class="number">${count(
          stage.incompatiblePeople,
          stage.incompatibleAttempts,
        )}</td>
        <td><div class="codes">${stage.codes.map(codeHtml).join("")}</div></td>
      </tr>`,
    )
    .join("");
};

const markerClass = timelineGroup;

const stageLabel = (id: string): string =>
  OUTCOME_STAGES.find((stage) => stage.id === id)?.label ?? id;

const markerLabel = (attempt: OutcomeAttempt): string =>
  `${attempt.id}. ${stageLabel(attempt.stage)}. ${easyEyesCodeForDisplay(
    attempt,
  )}. ${attempt.compatibilityReason}.`;

const attemptsForStage = (attempts: OutcomeAttempt[], stage: string) =>
  orderAttemptsForTimeline(
    attempts.filter((attempt) => attempt.stage === stage),
  );

const dotHtml = (
  attempt: OutcomeAttempt,
  indices: ReadonlyMap<OutcomeAttempt, number>,
  attributes = "",
): string =>
  `<button type="button" class="event-dot ${markerClass(attempt)}${
    attempt.whyQuit ? " feedback" : ""
  }" data-attempt="${indices.get(attempt)}" aria-label="${esc(
    markerLabel(attempt),
  )}" ${attributes}></button>`;

let chronologyClusters = new Map<string, OutcomeAttempt[]>();

const clusterHtml = (
  attempts: OutcomeAttempt[],
  id: string,
  percent: number,
  time: number,
): string => {
  chronologyClusters.set(id, attempts);
  const first = attempts[0];
  const label = `${attempts.length} participants: ${attempts
    .map((attempt) => attempt.id)
    .join(", ")}`;
  return `<span class="cluster-marker" style="left:${percent.toFixed(
    3,
  )}%;top:0"><button type="button" class="event-dot ${markerClass(
    first,
  )}" data-cluster="${id}" data-chronology="true" data-time="${time}" data-count="${
    attempts.length
  }" aria-label="${esc(label)}"></button><span class="cluster-count">×${
    attempts.length
  }</span></span>`;
};

const renderStageAttempts = (
  attempts: OutcomeAttempt[],
  indices: ReadonlyMap<OutcomeAttempt, number>,
): string => {
  const renderedStatuses = new Set<string>();
  return attempts
    .map((attempt) => {
      if (attempt.code !== "Incomplete") return dotHtml(attempt, indices);
      const status = attempt.prolificStatus || "UNKNOWN";
      if (renderedStatuses.has(status)) return "";
      renderedStatuses.add(status);
      const group = attempts.filter(
        (candidate) =>
          candidate.code === "Incomplete" &&
          (candidate.prolificStatus || "UNKNOWN") === status,
      );
      return `<span class="incomplete-group"><span class="incomplete-group-label">${esc(
        status,
      )}</span><span class="incomplete-group-dots">${group
        .map((candidate) => dotHtml(candidate, indices))
        .join("")}</span></span>`;
    })
    .join("");
};

const renderTimeline = (summary: OutcomeSummary) => {
  const indices = new Map(
    summary.participantAttempts.map((attempt, index) => [attempt, index]),
  );
  byId("timeline").innerHTML = summary.stages
    .filter((stage) =>
      summary.participantAttempts.some((attempt) => attempt.stage === stage.id),
    )
    .map((stage) => {
      const attempts = attemptsForStage(summary.participantAttempts, stage.id);
      return `<div class="stage">
        <div class="stage-node"></div>
        <div class="stage-name">${esc(stage.label)}</div>
        <div class="stage-count">${attempts.length} ${
          attempts.length === 1 ? "person" : "people"
        }</div>
        <div class="events">${renderStageAttempts(attempts, indices)}</div>
      </div>`;
    })
    .join("");
};

const attemptDurationMs = (attempt: OutcomeAttempt): number | null => {
  const start = attemptStartTimeMs(attempt);
  const end = attemptEndTimeMs(attempt);
  if (start === null || end === null) return null;
  return Math.max(0, end - start);
};

const chronologyTime = attemptDurationMs;

const formatDuration = (milliseconds: number): string => {
  if (milliseconds < 60_000) return `${Math.round(milliseconds / 1000)}s`;
  if (milliseconds < 3_600_000) return `${Math.round(milliseconds / 60_000)}m`;
  const totalMinutes = Math.round(milliseconds / 60_000);
  return `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`;
};

const formatEstimate = (seconds: number): string => {
  const minutes = seconds / 60;
  return minutes < 60
    ? `${Number(minutes.toFixed(1))}m`
    : formatDuration(seconds * 1000);
};

type ChronologyRow = {
  id: string;
  label: string;
  incomplete: boolean;
  attempts: OutcomeAttempt[];
};

const chronologyRows = (attempts: OutcomeAttempt[]): ChronologyRow[] => {
  const groups = new Map<string, ChronologyRow>();
  for (const attempt of attempts) {
    const timestamp = chronologyTime(attempt);
    const group = timelineGroup(attempt);
    const incomplete = group === "unfinished" || group === "timed-out";
    const id =
      timestamp === null
        ? "missing"
        : incomplete
        ? `incomplete:${attempt.prolificStatus || "UNKNOWN"}`
        : group;
    const label =
      id === "missing"
        ? "No timestamp"
        : incomplete
        ? attempt.prolificStatus || "UNKNOWN"
        : {
            complete: "Completed",
            exit: "Compatible exit",
            incompatible: "Device-incompatible",
            ongoing: "Active at export",
            "no-data": "No EasyEyes data",
          }[group] ?? group;
    const row = groups.get(id) ?? { id, label, incomplete, attempts: [] };
    row.attempts.push(attempt);
    groups.set(id, row);
  }
  const rank = (row: ChronologyRow): number => {
    if (row.id === "complete") return 0;
    if (row.id === "exit") return 1;
    if (row.id === "incompatible") return 2;
    if (row.incomplete) return 3;
    if (row.id === "ongoing") return 4;
    if (row.id === "no-data") return 5;
    return 6;
  };
  return [...groups.values()].sort(
    (a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label),
  );
};

const chronologyTimeLabel = (attempt: OutcomeAttempt): string => {
  const time = chronologyTime(attempt);
  if (time === null) return "No timestamp";
  return formatDuration(time);
};

const renderChronology = (summary: OutcomeSummary) => {
  chronologyClusters.clear();
  byId("chronologyDescription").textContent =
    "Elapsed saved time; first → last recorded event. Prolific-only starts are 0m.";
  const attempts = summary.participantAttempts;
  const indices = new Map(attempts.map((attempt, index) => [attempt, index]));
  const rows = chronologyRows(attempts);
  const times = attempts
    .map(chronologyTime)
    .filter((time): time is number => time !== null)
    .sort((a, b) => a - b);
  if (!times.length) {
    byId("chronologyPlot").innerHTML = rows
      .map(
        (row) =>
          `<div class="chronology-row" data-row="missing"><div class="chronology-row-label">${esc(
            row.label,
          )}</div><div class="chronology-track chronology-missing">${clusterHtml(
            row.attempts,
            `${row.id}-0`,
            0,
            0,
          )}</div></div>`,
      )
      .join("");
    return;
  }
  const min = 0;
  const estimateMarkers = [
    {
      kind: "prolific",
      seconds:
        summary.prolificEstimateMin === null
          ? null
          : summary.prolificEstimateMin * 60,
      label: "Prolific estimate",
    },
    {
      kind: "compiler",
      seconds: summary.compilerEstimateSec,
      label: "Compiler estimate",
    },
  ].filter((marker) => marker.seconds !== null && marker.seconds > 0);
  const max = Math.max(
    1,
    times[times.length - 1],
    ...estimateMarkers.map((marker) => marker.seconds! * 1000),
  );
  const span = max - min || 1;
  const fraction = (time: number) => (time - min) / span;
  const gridlineTimes = Array.from(
    { length: Math.floor(max / 1_800_000) + 1 },
    (_, index) => index * 1_800_000,
  );
  const axis = `<div class="chronology-axis"><div class="chronology-axis-label">Duration</div><div class="chronology-axis-track">${gridlineTimes
    .filter((time) => time % 3_600_000 === 0)
    .map((time) => {
      const portion = fraction(time);
      return `<div class="chronology-tick${
        portion === 1 ? " end" : ""
      }" data-duration-ms="${time}" style="left:${portion * 100}%"><span>${esc(
        time === 0 ? "0m" : `${time / 3_600_000}h`,
      )}</span></div>`;
    })
    .join("")}</div></div>`;
  const body = rows
    .map((row) => {
      if (row.id === "missing")
        return `<div class="chronology-row" data-row="missing"><div class="chronology-row-label">${esc(
          row.label,
        )}</div><div class="chronology-track chronology-missing">${clusterHtml(
          row.attempts,
          `${row.id}-0`,
          0,
          0,
        )}</div></div>`;
      const timed = row.attempts
        .map((attempt) => ({ attempt, time: chronologyTime(attempt) }))
        .filter(
          (item): item is { attempt: OutcomeAttempt; time: number } =>
            item.time !== null,
        )
        .sort((a, b) => a.time - b.time);
      const clusters: Array<{
        attempts: OutcomeAttempt[];
        percent: number;
        time: number;
      }> = [];
      for (const { attempt, time } of timed.filter(
        (item) => !item.attempt.whyQuit,
      )) {
        const percent = fraction(time) * 100;
        let cluster = clusters[clusters.length - 1];
        if (!cluster || Math.abs(percent - cluster.percent) >= 3) {
          cluster = { attempts: [], percent, time };
          clusters.push(cluster);
        }
        const weight = cluster.attempts.length + 1;
        cluster.percent = (cluster.percent * (weight - 1) + percent) / weight;
        cluster.time = (cluster.time * (weight - 1) + time) / weight;
        cluster.attempts.push(attempt);
      }
      const dots = clusters
        .map((cluster, index) => {
          if (cluster.attempts.length === 1) {
            const attempt = cluster.attempts[0];
            const time = chronologyTime(attempt)!;
            return dotHtml(
              attempt,
              indices,
              `data-chronology="true" data-time="${time}" style="left:${cluster.percent.toFixed(
                3,
              )}%;top:0"`,
            );
          }
          return clusterHtml(
            cluster.attempts,
            `${row.id}-${index}`,
            cluster.percent,
            cluster.time,
          );
        })
        .join("");
      const feedbackDots = timed
        .filter((item) => item.attempt.whyQuit)
        .map(({ attempt, time }) =>
          dotHtml(
            attempt,
            indices,
            `data-chronology="true" data-time="${time}" style="left:${(
              fraction(time) * 100
            ).toFixed(3)}%;top:32px"`,
          ),
        )
        .join("");
      const height = timed.some((item) => item.attempt.whyQuit) ? 64 : 32;
      return `<div class="chronology-row${
        row.incomplete ? " incomplete" : ""
      }" data-row="${esc(row.id)}"><div class="chronology-row-label">${esc(
        row.label,
      )}</div><div class="chronology-track" style="height:${height}px">${dots}${feedbackDots}</div></div>`;
    })
    .join("");
  const gridlines = `<div class="chronology-gridlines">${gridlineTimes
    .map(
      (time) =>
        `<div class="chronology-gridline ${
          time % 3_600_000 === 0 ? "major" : "minor"
        }" data-duration-ms="${time}" style="left:${
          fraction(time) * 100
        }%"></div>`,
    )
    .join("")}</div>`;
  const estimateHtml = estimateMarkers
    .map((marker) => {
      const portion = fraction(marker.seconds! * 1000);
      const labelStyle =
        portion < 0.1
          ? "left:0"
          : portion > 0.9
          ? "right:0"
          : "left:50%;transform:translateX(-50%)";
      return `<div class="duration-estimate ${marker.kind}" style="left:${
        portion * 100
      }%"><span class="estimate-label" style="${labelStyle}">${esc(
        `${marker.label} · ${formatEstimate(marker.seconds!)}`,
      )}</span></div>`;
    })
    .join("");
  byId("chronologyPlot").innerHTML =
    `<div class="chronology-scale">${gridlines}${estimateHtml}</div>` +
    axis +
    body;
};

const renderFeedbackCards = (summary: OutcomeSummary) => {
  const indices = new Map(
    summary.participantAttempts.map((attempt, index) => [attempt, index]),
  );
  const feedback = summary.stages
    .filter((stage) => stage.attempts)
    .flatMap((stage) =>
      attemptsForStage(summary.participantAttempts, stage.id).filter(
        (attempt) => attempt.whyQuit,
      ),
    );
  const container = byId("feedbackCards");
  container.hidden = !feedback.length;
  container.innerHTML = feedback
    .map(
      (
        attempt,
      ) => `<button type="button" class="feedback-card" data-attempt="${indices.get(
        attempt,
      )}" aria-label="Link feedback from ${esc(
        attempt.id,
      )} to its timeline attempt">
        <strong>${esc(attempt.id)}</strong>
        <span class="stage">${esc(stageLabel(attempt.stage))} · ${esc(
          attempt.code,
        )}</span>
        <span class="text">${esc(attempt.whyQuit)}</span>
      </button>`,
    )
    .join("");
};

const tooltip = byId("tooltip");
let activeMarker: HTMLButtonElement | null = null;
let currentSummary: OutcomeSummary | null = null;

const hideTooltip = () => {
  tooltip.hidden = true;
  activeMarker?.classList.remove("active");
  activeMarker = null;
};

const positionTooltip = (marker: HTMLButtonElement) => {
  const markerRect = marker.getBoundingClientRect();
  tooltip.style.left = "0px";
  tooltip.style.top = "0px";
  const rect = tooltip.getBoundingClientRect();
  const margin = 8;
  const left = Math.max(
    margin,
    Math.min(
      markerRect.left + markerRect.width / 2 - rect.width / 2,
      window.innerWidth - rect.width - margin,
    ),
  );
  let top = markerRect.top - rect.height - 10;
  if (top < margin) top = markerRect.bottom + 10;
  top = Math.max(
    margin,
    Math.min(top, window.innerHeight - rect.height - margin),
  );
  tooltip.style.left = `${Math.round(left)}px`;
  tooltip.style.top = `${Math.round(top)}px`;
};

let copyStatusTimeout: ReturnType<typeof setTimeout> | undefined;

const showCopyStatus = (text: string) => {
  const element = byId("copyStatus");
  element.textContent = text;
  if (copyStatusTimeout) clearTimeout(copyStatusTimeout);
  copyStatusTimeout = setTimeout(() => {
    element.textContent = "";
  }, 1500);
};

const copyTooltipText = async () => {
  const text = tooltip.innerText.trim();
  let copied = false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      // Fall through to the legacy selection-based copy path.
    }
  }
  if (!copied) {
    const area = document.createElement("textarea");
    area.value = text;
    area.readOnly = true;
    area.style.position = "fixed";
    area.style.left = "-1000px";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.focus();
    area.select();
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    area.remove();
  }
  showCopyStatus(copied ? "Copied" : "Copy failed");
};

const showTooltip = (marker: HTMLButtonElement) => {
  if (!currentSummary) return;
  const cluster = chronologyClusters.get(marker.dataset.cluster ?? "");
  if (cluster) {
    activeMarker?.classList.remove("active");
    activeMarker = marker;
    marker.classList.add("active");
    const codes = [...new Set(cluster.map(easyEyesCodeForDisplay))];
    const statuses = [
      ...new Set(
        cluster.map((attempt) => attempt.prolificStatus).filter(Boolean),
      ),
    ];
    const reasons = [
      ...new Set(cluster.map((attempt) => attempt.compatibilityReason)),
    ];
    tooltip.innerHTML = `
      <h3>${cluster.length} participants</h3>
      <dl>
        <dt>EasyEyes Code</dt><dd>${esc(
          codes.length === 1 ? codes[0] : "Varies",
        )}</dd>
        ${
          statuses.length
            ? `<dt>Prolific status</dt><dd>${esc(statuses.join(", "))}</dd>`
            : ""
        }
        <dt>Compatibility</dt><dd>${esc(
          reasons.length === 1 ? reasons[0] : "Varies",
        )}</dd>
      </dl>
      <ul class="cluster-members">${cluster
        .map(
          (attempt) =>
            `<li><strong>${esc(attempt.id)}</strong> · ${esc(
              chronologyTimeLabel(attempt),
            )}</li>`,
        )
        .join("")}</ul>`;
    tooltip.hidden = false;
    positionTooltip(marker);
    return;
  }
  const attempt =
    currentSummary.participantAttempts[Number(marker.dataset.attempt)];
  if (!attempt) return;
  activeMarker?.classList.remove("active");
  activeMarker = marker;
  marker.classList.add("active");
  const details: Array<[string, string]> = [
    ["Stage", `${stageLabel(attempt.stage)} · ${attempt.rawStage}`],
    ["EasyEyes Code", easyEyesCodeForDisplay(attempt)],
  ];
  if (attempt.prolificStatus)
    details.push(["Prolific status", attempt.prolificStatus]);
  if (attempt.prolificCode)
    details.push(["Prolific Code", attempt.prolificCode]);
  details.push(
    ["Compatibility", attempt.compatibilityReason],
    ["Trials", String(attempt.trials)],
  );
  if (marker.dataset.chronology === "true") {
    const duration = attemptDurationMs(attempt);
    if (duration !== null) details.push(["Duration", formatDuration(duration)]);
  }
  if (attempt.device) details.push(["Device", attempt.device]);
  if (attempt.needs.length)
    details.push([
      attempt.compatibility === "incompatible" ? "Needs" : "Earlier needs",
      attempt.needs.join(", "),
    ]);
  if (attempt.cameraReason) details.push(["Camera", attempt.cameraReason]);
  tooltip.innerHTML = `
    <h3>${esc(
      attempt.easyEyesAttempt ? attempt.id : "No EasyEyes CSV in this archive",
    )}</h3>
    <dl>${details
      .map(([key, value]) => `<dt>${esc(key)}</dt><dd>${esc(value)}</dd>`)
      .join("")}</dl>`;
  tooltip.hidden = false;
  positionTooltip(marker);
};

const bindTimeline = (root: ParentNode = document) => {
  const showMarker = (marker: HTMLButtonElement) => {
    hideFeedbackLink();
    const card = document.querySelector<HTMLButtonElement>(
      `.feedback-card[data-attempt="${marker.dataset.attempt}"]`,
    );
    if (card) showFeedbackLink(card, marker);
    showTooltip(marker);
  };
  const hideMarker = () => {
    hideTooltip();
    hideFeedbackLink();
  };
  root.querySelectorAll<HTMLButtonElement>(".event-dot").forEach((marker) => {
    marker.addEventListener("mouseenter", () => showMarker(marker));
    marker.addEventListener("mouseleave", hideMarker);
    marker.addEventListener("focus", () => showMarker(marker));
    marker.addEventListener("blur", hideMarker);
    marker.addEventListener("click", (event) => {
      event.stopPropagation();
      showMarker(marker);
      void copyTooltipText();
    });
  });
};

const feedbackLink = byId<SVGSVGElement>("feedbackLink");
let linkedCard: HTMLButtonElement | null = null;
let linkedMarkers: HTMLButtonElement[] = [];

const hideFeedbackLink = () => {
  feedbackLink.setAttribute("hidden", "");
  linkedCard?.classList.remove("active");
  linkedMarkers.forEach((marker) => marker.classList.remove("linked"));
  linkedCard = null;
  linkedMarkers = [];
};

const drawFeedbackLink = () => {
  if (!linkedCard || !linkedMarkers.length) return;
  const cardRect = linkedCard.getBoundingClientRect();
  const lines = feedbackLink.querySelectorAll("line");
  linkedMarkers.forEach((marker, index) => {
    const line = lines[index];
    if (!line) return;
    const markerRect = marker.getBoundingClientRect();
    const feedbackMarkerRect = marker.getBoundingClientRect();
    const markerX = feedbackMarkerRect.left + feedbackMarkerRect.width / 2;
    const markerY = feedbackMarkerRect.top + feedbackMarkerRect.height / 2;
    const cardX = Math.max(
      cardRect.left - 4,
      Math.min(markerX, cardRect.right + 4),
    );
    const cardY = Math.max(
      cardRect.top - 4,
      Math.min(markerY, cardRect.bottom + 4),
    );
    line.setAttribute("x1", String(cardX));
    line.setAttribute("y1", String(cardY));
    line.setAttribute("x2", String(markerRect.left + markerRect.width / 2));
    line.setAttribute("y2", String(markerRect.top + markerRect.height / 2));
  });
};

const showFeedbackLink = (
  card: HTMLButtonElement,
  preferredMarker?: HTMLButtonElement,
) => {
  hideTooltip();
  hideFeedbackLink();
  const preferred =
    preferredMarker ??
    document.querySelector<HTMLButtonElement>(
      `.event-dot[data-attempt="${card.dataset.attempt}"]`,
    );
  const markers = [
    ...document.querySelectorAll<HTMLButtonElement>(
      `.event-dot[data-attempt="${card.dataset.attempt}"]`,
    ),
  ];
  if (!preferred || !markers.length) return;
  linkedCard = card;
  linkedMarkers = markers;
  card.classList.add("active");
  markers.forEach((marker) => marker.classList.add("linked"));
  const scroller = preferred.closest<HTMLElement>(
    "#chronologyScroll, #timelineScroll",
  )!;
  const scrollRect = scroller.getBoundingClientRect();
  const markerRect = preferred.getBoundingClientRect();
  if (markerRect.left < scrollRect.left || markerRect.right > scrollRect.right)
    scroller.scrollLeft +=
      markerRect.left +
      markerRect.width / 2 -
      (scrollRect.left + scrollRect.width / 2);
  feedbackLink.removeAttribute("hidden");
  drawFeedbackLink();
};

const bindFeedbackCards = () => {
  document
    .querySelectorAll<HTMLButtonElement>(".feedback-card")
    .forEach((card) => {
      card.addEventListener("mouseenter", () => showFeedbackLink(card));
      card.addEventListener("mouseleave", hideFeedbackLink);
      card.addEventListener("focus", () => showFeedbackLink(card));
      card.addEventListener("blur", hideFeedbackLink);
      card.addEventListener("click", (event) => {
        event.stopPropagation();
        showFeedbackLink(card);
      });
    });
};

const render = (summary: OutcomeSummary) => {
  currentSummary = summary;
  byId("experimentName").textContent = summary.experimentName;
  const feedback = summary.participantAttempts.filter(
    (attempt) => attempt.whyQuit,
  ).length;
  byId("archiveMeta").textContent = feedback
    ? `${feedback} feedback responses`
    : "";
  renderCards(summary);
  renderTable(summary);
  renderTimeline(summary);
  renderFeedbackCards(summary);
  renderChronology(summary);
  bindTimeline();
  bindFeedbackCards();
  byId("report").hidden = false;
};

const status = byId("status");
const report = byId("report");
const input = byId<HTMLInputElement>("file");
const drop = byId("drop");
let loadGeneration = 0;

const loadArchive = async (files: File[]) => {
  const file = files.find((candidate) =>
    /\.results\.zip$/i.test(candidate.name),
  );
  if (!file) {
    status.classList.add("error");
    status.textContent = "Choose a .results.zip archive.";
    return;
  }
  const sourceFile = files.find((candidate) =>
    isSourceArchiveFileName(candidate.name),
  );
  input.value = "";
  const generation = ++loadGeneration;
  hideTooltip();
  hideFeedbackLink();
  byId("copyStatus").textContent = "";
  report.hidden = true;
  status.classList.remove("error");
  drop.classList.add("loaded");
  drop.querySelector("strong")!.textContent = `Processing ${file.name}…`;
  drop.querySelector(".button")!.textContent = "Choose another archive";
  status.textContent = "";
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  try {
    const summary = await readResultsZip(file);
    if (sourceFile)
      summary.compilerEstimateSec = await readCompilerEstimateSec(sourceFile);
    if (generation !== loadGeneration) return;
    if (!summary.attempts.length)
      throw new Error("No participant submissions or result CSVs found.");
    render(summary);
    drop.querySelector("strong")!.textContent = "Results archive loaded";
    status.textContent = `Analyzed ${file.name}.`;
  } catch (error) {
    if (generation !== loadGeneration) return;
    currentSummary = null;
    drop.querySelector("strong")!.textContent = "Archive processing failed";
    status.classList.add("error");
    status.textContent = `Could not read this archive: ${
      error instanceof Error ? error.message : String(error)
    }`;
  }
};

input.addEventListener("change", () => loadArchive([...(input.files ?? [])]));
drop.addEventListener("dragover", (event) => {
  event.preventDefault();
  drop.classList.add("over");
});
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (event) => {
  event.preventDefault();
  drop.classList.remove("over");
  loadArchive([...(event.dataTransfer?.files ?? [])]);
});
document.addEventListener("click", () => {
  hideTooltip();
  hideFeedbackLink();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    hideTooltip();
    hideFeedbackLink();
  }
});
document.addEventListener(
  "scroll",
  () => {
    if (activeMarker) positionTooltip(activeMarker);
    drawFeedbackLink();
  },
  true,
);
window.addEventListener("resize", () => {
  hideTooltip();
  hideFeedbackLink();
});
