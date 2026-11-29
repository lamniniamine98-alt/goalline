/* ==========================================================================
   GOAL ALERTS
   Shared by the homepage live ticker and the live scores page.
   Load after i18n.js, utils.js and live-data.js.
   ========================================================================== */

const GOAL_TOAST_MS = 12000;

/* Keeps the score seen on the previous poll and returns the goals scored
   since. The first call only records a baseline, so page loads never fire
   alerts for goals that were already there. */
function createGoalWatcher() {
  let snapshot = null;

  return function watch(matches) {
    const next = new Map();
    matches.forEach((match) => {
      next.set(match.id, {
        home: Number(match.score.home) || 0,
        away: Number(match.score.away) || 0,
        status: match.status
      });
    });

    const scored = [];
    if (snapshot) {
      matches.forEach((match) => {
        const prev = snapshot.get(match.id);
        if (!prev) return;
        if (prev.status !== "live" && prev.status !== "ht") return;
        if (match.status === "upcoming" || match.status === "postponed") return;

        const now = next.get(match.id);
        if (now.home > prev.home) scored.push({ match, side: "home" });
        if (now.away > prev.away) scored.push({ match, side: "away" });
      });
    }

    snapshot = next;
    return scored;
  };
}

function goalLabel(event) {
  if (event.type === "own") return event.player + " (" + t("goalOwn") + ")";
  if (event.type === "pen") return event.player + " (" + t("goalPen") + ")";
  return event.player;
}

function latestGoal(match, side) {
  const goals = (match.events || [])
    .filter((event) => event.side === side && ["goal", "pen", "own"].includes(event.type));
  return goals.length ? goals[goals.length - 1] : null;
}

function goalToastMeta(match, side, goal) {
  const comp = competitionById(match.compId);
  const team = side === "home" ? match.home : match.away;
  const bits = [];
  if (comp) bits.push(comp.short);
  if (goal) bits.push(goal.minute + "'");
  else if (match.minuteLabel) bits.push(match.minuteLabel);
  bits.push(goal ? goalLabel(goal) : team.name);
  return bits.filter(Boolean).join(" \u00B7 ");
}

function goalToastHtml(match, side, goal) {
  const score = match.home.name + " " + match.score.home
    + " \u2013 " + match.score.away + " " + match.away.name;

  return `<span class="gt-badge">${escapeHtml(t("goalAlert"))}</span>
    <span class="gt-body">
      <b>${escapeHtml(score)}</b>
      <small class="gt-meta">${escapeHtml(goalToastMeta(match, side, goal))}</small>
    </span>
    <button class="gt-close" type="button" aria-label="${escapeHtml(t("dismiss"))}">&times;</button>`;
}

function dismissGoalToast(el) {
  if (!el || el.classList.contains("is-out")) return;
  clearTimeout(el._timer);
  el.classList.add("is-out");
  setTimeout(() => el.remove(), 220);
}

function showGoalToast(match, side, goal) {
  const wrap = document.getElementById("goal-toasts");
  if (!wrap) return null;

  const el = document.createElement("div");
  el.className = "goal-toast";
  el.innerHTML = goalToastHtml(match, side, goal);
  const close = el.querySelector(".gt-close");
  if (close) close.addEventListener("click", () => dismissGoalToast(el));
  wrap.appendChild(el);
  el._timer = setTimeout(() => dismissGoalToast(el), GOAL_TOAST_MS);
  return el;
}

function updateGoalToast(el, match, side, goal) {
  if (!el || !el.isConnected) return;
  const meta = el.querySelector(".gt-meta");
  if (meta) meta.textContent = goalToastMeta(match, side, goal);
}

/* The alert shows the new score straight away; the scorer name is filled in
   from the match detail endpoint, which is one extra request per goal. */
async function announceGoal(match, side, onScorer) {
  const el = showGoalToast(match, side, null);
  if (!match.apiMode) return;

  try {
    await loadMatchDetail(match, true);
    const goal = latestGoal(match, side);
    if (!goal) return;
    updateGoalToast(el, match, side, goal);
    if (onScorer) onScorer(goal);
  } catch (error) {
    console.warn("Could not load the scorer:", error);
  }
}

function announceGoals(scored) {
  scored.forEach(({ match, side }) => announceGoal(match, side));
}
