/* ==========================================================================
   STANDINGS & TOP SCORERS PAGE
   League tables and leading goalscorers from live-data.js (365Scores).
   ========================================================================== */

const TABLES_REFRESH_MS = 5 * 60 * 1000;

/* Cup competitions have no league table, so they are left out of this page. */
const TABLE_COMPETITIONS = LIVE_COMPETITIONS.filter((comp) => !comp.cup);

const tables = {
  compId: "pl",
  data: null,
  loading: false
};

let tablesToken = 0;

const byId = (id) => document.getElementById(id);

/* ------------------------------- helpers -------------------------------- */

function relativeTime(date) {
  const secs = Math.max(0, Math.round((Date.now() - date) / 1000));
  if (secs < 5) return t("justNow");
  if (secs < 60) return t("secondsAgo", { n: secs });
  return t("minutesAgo", { n: Math.floor(secs / 60) });
}

function seasonLabel() {
  const now = new Date();
  const start = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  return start + "/" + String(start + 1).slice(-2);
}

function teamCrest(team) {
  const abbr = `<span>${escapeHtml(team.short || "")}</span>`;
  const img = team.logo
    ? `<img src="${escapeHtml(team.logo)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">`
    : "";
  return `<span class="t-crest">${abbr}${img}</span>`;
}

function playerInitials(name) {
  return String(name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

/* ------------------------------- render --------------------------------- */

function renderTabs() {
  byId("comp-tabs").innerHTML = TABLE_COMPETITIONS.map((comp) => {
    const active = comp.id === tables.compId;
    const logo = competitionLogoUrl(comp.providerId, 48);
    return `<button class="comp-tab${active ? " active" : ""}" type="button"
      role="tab" aria-selected="${active}" data-comp="${comp.id}">
      ${logo ? `<img src="${escapeHtml(logo)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : ""}
      <span>${escapeHtml(comp.name)}</span>
      <span class="tab-code">${escapeHtml(comp.short)}</span>
    </button>`;
  }).join("");
}

function renderMeta(data) {
  const comp = data.competition;
  const teamCount = data.standings.length;
  const scoringCount = data.scorers.length;

  byId("standings-sub").textContent = comp.name + " \u00B7 " + t("seasonLabel") + " " + seasonLabel();
  byId("scorers-sub").textContent = comp.name;
  byId("standings-season").textContent = t("teamsCount", { n: teamCount });
  byId("standings-caption").textContent = comp.name + " " + t("standingsTitle");
  byId("scorers-heading").textContent = t("scorersTitle");
  byId("standings-heading").textContent = t("standingsTitle");
  byId("tables-updated").textContent =
    t("updated", { time: relativeTime(data.updatedAt) }) + " \u00B7 365Scores";

  if (scoringCount) {
    byId("scorers-sub").textContent = comp.name + " \u00B7 " + t("topN", { n: scoringCount });
  }
}

function renderStandings(data) {
  const body = byId("standings-body");
  const empty = byId("standings-empty");

  if (!data.standings.length) {
    body.innerHTML = "";
    empty.hidden = false;
    empty.textContent = t("noStandings");
    byId("standings-legend").hidden = true;
    return;
  }

  empty.hidden = true;
  const qualify = data.compId === "ucl" ? 8 : 4;
  const total = data.standings.length;
  const relegation = data.compId === "ucl" ? 0 : (total >= 18 ? 3 : 2);

  body.innerHTML = data.standings.map((row) => {
    let zone = "";
    if (row.position <= qualify) zone = " is-top";
    else if (row.position > total - relegation) zone = " is-relegation";
    const diff = row.diff > 0 ? "+" + row.diff : String(row.diff);

    return `<tr>
      <td class="pos${zone}">${row.position}</td>
      <td class="cell-team">
        <span class="table-team">${teamCrest(row.team)}<span class="t-name">${escapeHtml(row.team.name)}</span></span>
      </td>
      <td>${row.played}</td>
      <td class="col-optional">${row.won}</td>
      <td class="col-optional">${row.drawn}</td>
      <td class="col-optional">${row.lost}</td>
      <td class="col-optional">${row.goalsFor}</td>
      <td class="col-optional">${row.goalsAgainst}</td>
      <td>${diff}</td>
      <td class="pts">${row.points}</td>
    </tr>`;
  }).join("");

  /* Keep the accessible table caption in sync with the number of rows. */
  byId("standings-caption").textContent =
    data.competition.name + " " + t("standingsTitle") + " \u00B7 " + t("teamsCount", { n: total });

  const legend = byId("standings-legend");
  legend.hidden = false;
  byId("legend-top").textContent = data.compId === "ucl"
    ? t("legendR16")
    : t("legendQualify");
  byId("legend-drop-wrap").hidden = data.compId === "ucl";
  byId("legend-drop").textContent = t("legendRelegation");
}

function renderScorers(data) {
  const list = byId("scorers");
  const empty = byId("scorers-empty");

  if (!data.scorers.length) {
    list.innerHTML = "";
    empty.hidden = false;
    empty.textContent = t("noScorers");
    return;
  }

  empty.hidden = true;
  list.innerHTML = data.scorers.map((scorer) => {
    const photo = scorer.player.photo
      ? `<img src="${escapeHtml(scorer.player.photo)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">`
      : "";
    const team = scorer.team
      ? teamCrest(scorer.team) + escapeHtml(scorer.team.name)
      : "";
    const assists = scorer.assists
      ? " \u00B7 " + escapeHtml(t("assistsLabel", { n: scorer.assists }))
      : "";

    return `<li class="scorer">
      <span class="rank">${scorer.rank}</span>
      <span class="p-photo">${escapeHtml(playerInitials(scorer.player.name))}${photo}</span>
      <span class="scorer-info">
        <b>${escapeHtml(scorer.player.name)}</b>
        <small>${team}${assists}</small>
      </span>
      <span class="scorer-goals">
        <b>${scorer.goals}</b>
        <small>${escapeHtml(t("goalsLabel"))}</small>
      </span>
    </li>`;
  }).join("");
}

function renderNote(message, retry) {
  const note = byId("tables-note");
  note.hidden = false;
  note.className = "tables-note is-error";
  note.innerHTML = `<span>${escapeHtml(message)}</span>`
    + (retry ? `<button class="note-action" type="button" data-action="retry">${escapeHtml(t("retry"))}</button>` : "");
}

function clearNote() {
  const note = byId("tables-note");
  note.hidden = true;
  note.className = "tables-note";
  note.innerHTML = "";
}

/* -------------------------------- loading ------------------------------- */

function showLoading() {
  byId("standings-body").innerHTML =
    `<tr class="is-loading"><td colspan="10">${escapeHtml(t("loadingTables"))}</td></tr>`;
  byId("standings-empty").hidden = true;
  byId("standings-legend").hidden = true;
  byId("scorers").innerHTML = "";
  byId("scorers-empty").hidden = false;
  byId("scorers-empty").textContent = t("loadingTables");
  byId("tables-refresh").classList.add("is-loading");
  clearNote();
}

async function load() {
  const token = ++tablesToken;
  tables.loading = true;
  showLoading();

  try {
    const data = await getLeagueData(tables.compId);
    if (token !== tablesToken) return;

    tables.data = data;
    tables.loading = false;
    byId("tables-refresh").classList.remove("is-loading");
    renderMeta(data);
    renderStandings(data);
    renderScorers(data);
  } catch (error) {
    if (token !== tablesToken) return;
    console.warn("Could not load league table:", error);
    tables.loading = false;
    byId("tables-refresh").classList.remove("is-loading");
    byId("standings-body").innerHTML = "";
    byId("standings-empty").hidden = false;
    byId("standings-empty").textContent = t("tablesError");
    byId("standings-legend").hidden = true;
    byId("scorers").innerHTML = "";
    byId("scorers-empty").hidden = false;
    byId("scorers-empty").textContent = t("tablesError");
    renderNote(t("tablesError"), true);
  }
}

function setCompetition(compId) {
  if (!compId || compId === tables.compId) return;
  tables.compId = compId;
  tables.data = null;
  renderTabs();

  const url = new URL(window.location.href);
  url.searchParams.set("comp", compId);
  try {
    history.replaceState(null, "", url);
  } catch (e) {}

  load();
}

/* --------------------------------- init --------------------------------- */

function init() {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get("comp");
  if (fromUrl && TABLE_COMPETITIONS.some((comp) => comp.id === fromUrl)) {
    tables.compId = fromUrl;
  } else if (fromUrl) {
    /* Old links may point at a cup, which has no table: fall back to the
       league and fix the address bar so a refresh stays on the right page. */
    const url = new URL(window.location.href);
    url.searchParams.set("comp", tables.compId);
    try {
      history.replaceState(null, "", url);
    } catch (e) {}
  }

  setText("tagline", t("tagline"));
  setText("today", todayLabel());
  setText("year", new Date().getFullYear());
  setText("footer-tagline", t("footerTagline"));
  setText("footer-rights", t("footerRights"));
  setText("footer-home", t("home"));
  setText("footer-top", t("footerTop"));
  setText("tables-title", t("tablesTitle"));
  setText("tables-intro", t("tablesIntro"));
  setText("tables-refresh-label", t("refresh"));
  setText("standings-heading", t("standingsTitle"));
  setText("scorers-heading", t("scorersTitle"));
  setText("th-pos", t("tablePos"));
  setText("th-team", t("tableTeam"));
  setText("th-played", t("tablePlayed"));
  setText("th-won", t("tableWon"));
  setText("th-drawn", t("tableDrawn"));
  setText("th-lost", t("tableLost"));
  setText("th-gf", t("tableGoalsFor"));
  setText("th-ga", t("tableGoalsAgainst"));
  setText("th-gd", t("tableGoalDiff"));
  setText("th-points", t("tablePoints"));

  document.title = t("tablesMetaTitle");

  initTheme(byId("theme"));
  renderTabs();

  byId("comp-tabs").addEventListener("click", (event) => {
    const tab = event.target.closest(".comp-tab");
    if (tab) setCompetition(tab.dataset.comp);
  });

  byId("tables-refresh").addEventListener("click", () => load());

  byId("tables-note").addEventListener("click", (event) => {
    if (event.target.closest('[data-action="retry"]')) load();
  });

  load();

  setInterval(() => {
    if (!document.hidden) load();
  }, TABLES_REFRESH_MS);
}

init();
