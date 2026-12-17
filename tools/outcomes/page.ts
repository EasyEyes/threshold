import {
  OUTCOME_STAGES,
  orderAttemptsForTimeline,
  readResultsZip,
  timelineGroup,
  type OutcomeAttempt,
  type OutcomeCode,
  type OutcomeSummary,
} from "./outcomes";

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
  const attempts = summary.attempts.filter(
    (attempt) => attempt.easyEyesAttempt,
  ).length;
  const withoutAttempt = Math.max(0, submissions - participants.attempted);
  const withoutCompatible = Math.max(
    0,
    participants.attempted - participants.compatible,
  );
  byId("participantCards").innerHTML = `
    <div class="panel metric submissions">
      <strong>${submissions}</strong>
      <span>Submissions</span>
      <small>All recruited</small>
    </div>
    <div class="panel metric attempts">
      <strong>${participants.attempted}</strong>
      <span>With saved data</span>
      <small>${attempts} saved attempts · ${withoutAttempt} without saved data</small>
    </div>
    <div class="panel metric compatible">
      <strong>${participants.compatible}</strong>
      <span>Device compatible</span>
      <small>${withoutCompatible} without a compatible attempt</small>
    </div>
    <div class="panel metric completed">
      <strong>${participants.completed}</strong>
      <span>Completed</span>
      <small>${
        participants.compatible - participants.completed
      } compatible, not completed</small>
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

const markerLabel = (attempt: OutcomeAttempt): string => {
  const feedback = attempt.whyQuit ? ` Feedback: ${attempt.whyQuit}` : "";
  return `${attempt.id}. ${stageLabel(attempt.stage)}. ${attempt.codeDetail}. ${
    attempt.compatibilityReason
  }.${feedback}`;
};

const attemptsForStage = (summary: OutcomeSummary, stage: string) =>
  orderAttemptsForTimeline(
    summary.attempts.filter((attempt) => attempt.stage === stage),
  );

const renderTimeline = (summary: OutcomeSummary) => {
  const indices = new Map(
    summary.attempts.map((attempt, index) => [attempt, index]),
  );
  byId("timeline").innerHTML = summary.stages
    .filter((stage) => stage.attempts)
    .map((stage) => {
      const attempts = attemptsForStage(summary, stage.id);
      return `<div class="stage">
        <div class="stage-node"></div>
        <div class="stage-name">${esc(stage.label)}</div>
        <div class="stage-count">${stage.attempts} ${
          stage.attempts === 1 ? "record" : "records"
        }</div>
        <div class="events">${attempts
          .map(
            (attempt) =>
              `<button type="button" class="event-dot ${markerClass(attempt)}${
                attempt.whyQuit ? " feedback" : ""
              }" data-attempt="${indices.get(attempt)}" aria-label="${esc(
                markerLabel(attempt),
              )}"></button>`,
          )
          .join("")}</div>
      </div>`;
    })
    .join("");
};

const renderFeedbackCards = (summary: OutcomeSummary) => {
  const indices = new Map(
    summary.attempts.map((attempt, index) => [attempt, index]),
  );
  const feedback = summary.stages
    .filter((stage) => stage.attempts)
    .flatMap((stage) =>
      attemptsForStage(summary, stage.id).filter((attempt) => attempt.whyQuit),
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

const showTooltip = (marker: HTMLButtonElement) => {
  if (!currentSummary) return;
  const attempt = currentSummary.attempts[Number(marker.dataset.attempt)];
  if (!attempt) return;
  activeMarker?.classList.remove("active");
  activeMarker = marker;
  marker.classList.add("active");
  const details: Array<[string, string]> = [
    ["Stage", `${stageLabel(attempt.stage)} · ${attempt.rawStage}`],
    ["Code", attempt.codeDetail],
    ["Compatibility", attempt.compatibilityReason],
    ["Trials", String(attempt.trials)],
  ];
  if (attempt.device) details.push(["Device", attempt.device]);
  if (attempt.needs.length)
    details.push([
      attempt.compatibility === "incompatible" ? "Needs" : "Earlier needs",
      attempt.needs.join(", "),
    ]);
  if (attempt.cameraReason) details.push(["Camera", attempt.cameraReason]);
  if (attempt.prolificStatus)
    details.push([
      "Prolific",
      `${attempt.prolificStatus}${
        attempt.prolificCode ? ` · ${attempt.prolificCode}` : ""
      }`,
    ]);
  tooltip.innerHTML = `
    <h3>${esc(
      attempt.easyEyesAttempt ? attempt.id : "No EasyEyes CSV in this archive",
    )}</h3>
    <dl>${details
      .map(([key, value]) => `<dt>${esc(key)}</dt><dd>${esc(value)}</dd>`)
      .join("")}</dl>
    ${
      attempt.whyQuit
        ? `<div class="feedback"><strong>Why they quit</strong>${esc(
            attempt.whyQuit,
          )}</div>`
        : ""
    }`;
  tooltip.hidden = false;
  positionTooltip(marker);
};

const bindTimeline = () => {
  document
    .querySelectorAll<HTMLButtonElement>(".event-dot")
    .forEach((marker) => {
      marker.addEventListener("mouseenter", () => {
        hideFeedbackLink();
        showTooltip(marker);
      });
      marker.addEventListener("mouseleave", hideTooltip);
      marker.addEventListener("focus", () => {
        hideFeedbackLink();
        showTooltip(marker);
      });
      marker.addEventListener("blur", hideTooltip);
      marker.addEventListener("click", (event) => {
        event.stopPropagation();
        hideFeedbackLink();
        showTooltip(marker);
      });
    });
};

const feedbackLink = byId<SVGSVGElement>("feedbackLink");
let linkedCard: HTMLButtonElement | null = null;
let linkedMarker: HTMLButtonElement | null = null;

const hideFeedbackLink = () => {
  feedbackLink.setAttribute("hidden", "");
  linkedCard?.classList.remove("active");
  linkedMarker?.classList.remove("linked");
  linkedCard = null;
  linkedMarker = null;
};

const drawFeedbackLink = () => {
  if (!linkedCard || !linkedMarker) return;
  const cardRect = linkedCard.getBoundingClientRect();
  const markerRect = linkedMarker.getBoundingClientRect();
  const line = feedbackLink.querySelector("line")!;
  line.setAttribute("x1", String(cardRect.left + cardRect.width / 2));
  line.setAttribute("y1", String(cardRect.top));
  line.setAttribute("x2", String(markerRect.left + markerRect.width / 2));
  line.setAttribute("y2", String(markerRect.top + markerRect.height / 2));
};

const showFeedbackLink = (card: HTMLButtonElement) => {
  hideTooltip();
  hideFeedbackLink();
  const marker = document.querySelector<HTMLButtonElement>(
    `.event-dot[data-attempt="${card.dataset.attempt}"]`,
  );
  if (!marker) return;
  linkedCard = card;
  linkedMarker = marker;
  card.classList.add("active");
  marker.classList.add("linked");
  const scroller = byId("timelineScroll");
  const scrollRect = scroller.getBoundingClientRect();
  const markerRect = marker.getBoundingClientRect();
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
  const feedback = summary.attempts.filter((attempt) => attempt.whyQuit).length;
  byId("archiveMeta").textContent = feedback
    ? `${feedback} feedback responses`
    : "";
  renderCards(summary);
  renderTable(summary);
  renderTimeline(summary);
  renderFeedbackCards(summary);
  bindTimeline();
  bindFeedbackCards();
  byId("report").hidden = false;
};

const status = byId("status");
const report = byId("report");
const input = byId<HTMLInputElement>("file");
const drop = byId("drop");
let loadGeneration = 0;

const loadArchive = async (file?: File) => {
  if (!file) return;
  input.value = "";
  const generation = ++loadGeneration;
  hideTooltip();
  hideFeedbackLink();
  report.hidden = true;
  status.classList.remove("error");
  drop.classList.add("loaded");
  drop.querySelector("strong")!.textContent = `Processing ${file.name}…`;
  drop.querySelector(".button")!.textContent = "Choose another archive";
  status.textContent = "";
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  try {
    const summary = await readResultsZip(file);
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

input.addEventListener("change", () => loadArchive(input.files?.[0]));
drop.addEventListener("dragover", (event) => {
  event.preventDefault();
  drop.classList.add("over");
});
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (event) => {
  event.preventDefault();
  drop.classList.remove("over");
  loadArchive(event.dataTransfer?.files?.[0]);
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
