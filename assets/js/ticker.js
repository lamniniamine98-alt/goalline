/* ==========================================================================
   HOMEPAGE LIVE TICKER
   Shows live scores and pops a goal alert when a score changes.
   Data comes from live-data.js (365Scores), goals from goal-alerts.js.
   ========================================================================== */

const TICKER_REFRESH_MS = 30000;
const TICKER_MAX_ALERTS = 3;
const TICKER_ALERT_TTL = 10 * 60 * 1000;

const ticker = {
  matches: [],
  alerts: [],
  source: "live"
};

const trackTickerGoals = createGoalWatcher();
let tickerToken = 0;

const tickerNode = (id) => document.getElementById(id);

/* -------------------------------- helpers -------------------------------- */

function tickerLiveMatches() {
  return ticker.matches.filter((match) => match.status === "live" || match.status === "ht");
}

function tickerMinute(match) {
  if (match.status === "ht") return "HT";
  return match.minuteLabel || "";
}

function alertMeta(alert) {
  const comp = competitionById(alert.compId);
  return [comp ? comp.short : "", alert.minute, alert.scorer]
    .filter(Boolean)
    .join(" \u00B7 ");
}

function alertItemHtml(alert) {
  const spot = spotlightFor(alert.homeName) || spotlightFor(alert.awayName);
  return `<a class="gs-item is-goal${spot ? ` is-spotlight spot-${spot.id}` : ""}${alert.fresh ? " is-new" : ""}" href="live.html"
      title="${escapeHtml(alert.homeName + " v " + alert.awayName)}">
      <span class="gs-tag">${escapeHtml(t("goalAlert"))}</span>
      <b>${escapeHtml(alert.homeName)} ${alert.homeScore} \u2013 ${alert.awayScore} ${escapeHtml(alert.awayName)}</b>
      <small>${escapeHtml(alertMeta(alert))}</small>
    </a>`;
}

function liveItemHtml(match) {
  const comp = competitionById(match.compId);
  const spot = spotlightFor(match.home) || spotlightFor(match.away);
  return `<a class="gs-item${spot ? ` is-spotlight spot-${spot.id}` : ""}" href="live.html"
      title="${escapeHtml(match.home.name + " v " + match.away.name + " \u00B7 " + tickerMinute(match))}">
      ${comp ? `<span class="gs-comp">${escapeHtml(comp.short)}</span>` : ""}
      <b>${escapeHtml(match.home.short)} ${match.score.home} \u2013 ${match.score.away} ${escapeHtml(match.away.short)}</b>
      <small>${escapeHtml(tickerMinute(match))}</small>
    </a>`;
}

/* -------------------------------- render --------------------------------- */

function renderTicker() {
  const strip = tickerNode("goal-strip");
  const track = tickerNode("goal-strip-track");
  if (!strip || !track) return;

  ticker.alerts = ticker.alerts.filter((alert) => Date.now() - alert.at < TICKER_ALERT_TTL);

  const live = tickerLiveMatches();
  if (!live.length && !ticker.alerts.length) {
    strip.hidden = true;
    track.innerHTML = "";
    return;
  }

  strip.hidden = false;
  track.innerHTML = ticker.alerts.map(alertItemHtml)
    .concat(live.slice(0, 8).map(liveItemHtml))
    .join("");
}

/* -------------------------------- alerts --------------------------------- */

async function addTickerAlert(match, side) {
  const alert = {
    compId: match.compId,
    homeName: match.home.name,
    awayName: match.away.name,
    homeScore: match.score.home,
    awayScore: match.score.away,
    minute: match.minuteLabel || "",
    scorer: "",
    fresh: true,
    at: Date.now()
  };

  ticker.alerts.unshift(alert);
  ticker.alerts = ticker.alerts.slice(0, TICKER_MAX_ALERTS);
  renderTicker();

  const live = tickerNode("goal-strip-live");
  if (live) {
    live.textContent = t("goalAlert") + ": " + alert.homeName + " " + alert.homeScore
      + "\u2013" + alert.awayScore + " " + alert.awayName;
  }

  setTimeout(() => { alert.fresh = false; }, 4000);

  /* Fill in the scorer once the match detail arrives. */
  await announceGoal(match, side, (goal) => {
    alert.fresh = false;
    alert.minute = goal.minute + "'";
    alert.scorer = goalLabel(goal);
    renderTicker();
  });
}

/* -------------------------------- loading -------------------------------- */

async function tickerLoad() {
  const token = ++tickerToken;

  try {
    const result = await getMatches(todayKey());
    if (token !== tickerToken) return;

    if (result.source === "error") {
      ticker.source = "error";
      if (!ticker.matches.length) {
        const strip = tickerNode("goal-strip");
        if (strip) strip.hidden = true;
      }
      return;
    }

    const scored = trackTickerGoals(result.matches);
    ticker.matches = result.matches;
    ticker.source = result.source;
    renderTicker();

    scored.forEach(({ match, side }) => addTickerAlert(match, side));
  } catch (error) {
    console.warn("Live ticker unavailable:", error);
  }
}

/* --------------------------------- init ---------------------------------- */

function initTicker() {
  if (!tickerNode("goal-strip")) return;

  setText("gs-label-text", t("liveShort"));
  setText("gs-more", t("allScores"));

  tickerLoad();

  setInterval(() => {
    if (!document.hidden) tickerLoad();
  }, TICKER_REFRESH_MS);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) tickerLoad();
  });
}

initTicker();
