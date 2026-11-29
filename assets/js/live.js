/* ==========================================================================
   LIVE SCORES PAGE
   Rendering, filters, favourites and auto-refresh for live.html.
   Data comes from live-data.js (365Scores, refreshed every 30 seconds).
   ========================================================================== */

const LIVE_REFRESH_MS = 30000;
const LIVE_FAV_KEY = "gl-live-favourites";
const LIVE_AUTO_KEY = "gl-live-auto";
const LIVE_GOAL_FLASH_MS = 20000;

const byId = (id) => document.getElementById(id);

const live = {
  dateKey: todayKey(),
  status: "all",
  comp: "all",
  query: "",
  favourites: loadFavourites(),
  collapsed: new Set(),
  openId: null,
  auto: loadAutoPref(),
  matches: [],
  source: "live",
  updatedAt: null,
  loading: false,
  autoJump: true,
  notice: null,
  goalFlash: new Map()
};

let fetchToken = 0;

/* ------------------------------- storage -------------------------------- */

function loadFavourites() {
  try {
    const raw = JSON.parse(localStorage.getItem(LIVE_FAV_KEY) || "[]");
    return new Set(Array.isArray(raw) ? raw : []);
  } catch (e) {
    return new Set();
  }
}

function saveFavourites() {
  try {
    localStorage.setItem(LIVE_FAV_KEY, JSON.stringify(Array.from(live.favourites)));
  } catch (e) {}
}

function loadAutoPref() {
  try {
    return localStorage.getItem(LIVE_AUTO_KEY) !== "off";
  } catch (e) {
    return true;
  }
}

function saveAutoPref() {
  try {
    localStorage.setItem(LIVE_AUTO_KEY, live.auto ? "on" : "off");
  } catch (e) {}
}

/* ------------------------------- helpers -------------------------------- */

function statusGroup(match) {
  if (match.status === "live" || match.status === "ht") return "live";
  if (match.status === "ft") return "finished";
  if (match.status === "postponed") return "postponed";
  return "upcoming";
}

function relativeTime(date) {
  const secs = Math.max(0, Math.round((Date.now() - date) / 1000));
  if (secs < 5) return t("justNow");
  if (secs < 60) return t("secondsAgo", { n: secs });
  const mins = Math.floor(secs / 60);
  return t("minutesAgo", { n: mins });
}

function crestHtml(team) {
  const abbr = `<span class="crest-abbr">${escapeHtml(team.short)}</span>`;
  if (team.logo) {
    return `<span class="crest has-img" style="--c:${escapeHtml(team.color || "#334155")}">
      ${abbr}
      <img src="${escapeHtml(team.logo)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">
    </span>`;
  }
  return `<span class="crest" style="--c:${escapeHtml(team.color || "#334155")}" aria-hidden="true">${abbr}</span>`;
}

function statusHtml(match) {
  if (match.status === "live") {
    return `<span class="live-minute">${escapeHtml(match.minuteLabel || t("filterLive"))}</span>`;
  }
  if (match.status === "ht") return `<span class="status-tag">HT</span>`;
  if (match.status === "ft") return `<span class="status-tag">FT</span>`;
  if (match.status === "postponed") return `<span class="status-tag">Postp.</span>`;
  return `<span class="kickoff">${escapeHtml(timeLabel(match.kickoff))}</span>`;
}

function scoreHtml(match) {
  if (match.status === "upcoming") return `<span class="vs-label">${escapeHtml(t("versus"))}</span>`;
  if (match.status === "postponed") return `<span class="vs-label">\u2013</span>`;
  return `<b>${match.score.home}</b><span class="dash">\u2013</span><b>${match.score.away}</b>`;
}

/* ------------------------------- date strip ----------------------------- */

function buildDates() {
  const strip = byId("dates");
  const base = new Date(live.dateKey + "T12:00:00");
  const today = todayKey();

  const buttons = [];
  for (let i = -3; i <= 6; i++) {
    const date = new Date(base);
    date.setDate(date.getDate() + i);
    const key = dateKeyOf(date);
    const dow = key === today ? t("today")
      : key === addDays(today, -1) ? t("yesterday")
      : key === addDays(today, 1) ? t("tomorrow")
      : date.toLocaleDateString(LOCALE, { weekday: "short" });
    const dom = date.toLocaleDateString(LOCALE, { day: "2-digit", month: "short" });
    const active = key === live.dateKey;
    buttons.push(`<button class="date-btn${active ? " active" : ""}" type="button"
      data-date="${key}" role="tab" aria-selected="${active}">
      <span class="dow">${escapeHtml(dow)}</span>
      <span class="dom">${escapeHtml(dom)}</span>
    </button>`);
  }
  strip.innerHTML = buttons.join("");
}

function syncUrl() {
  const url = new URL(window.location.href);
  url.searchParams.set("date", live.dateKey);
  try {
    history.replaceState(null, "", url);
  } catch (e) {}
}

function setDate(key) {
  if (!key || key === live.dateKey) return;
  live.dateKey = key;
  live.autoJump = false;
  live.notice = null;
  live.openId = null;

  syncUrl();
  buildDates();
  load(true, { force: true });
}

/* ------------------------------- filters -------------------------------- */

function renderStatusFilters() {
  const items = [
    ["all", t("filterAll")],
    ["live", t("filterLive")],
    ["finished", t("filterFinished")],
    ["upcoming", t("filterUpcoming")],
    ["favourites", t("filterFavourites")]
  ];
  byId("status-filters").innerHTML = items
    .map(([key, label]) => `<button class="chip" type="button" data-status="${key}" aria-pressed="false">${escapeHtml(label)}</button>`)
    .join("");
}

function renderLeagueFilters() {
  const items = [{ id: "all", name: t("filterAll"), short: "" }]
    .concat(LIVE_COMPETITIONS);
  byId("league-filters").innerHTML = items
    .map((comp) => `<button class="chip" type="button" data-comp="${comp.id}" aria-pressed="false">
      ${comp.short ? `<span class="code">${escapeHtml(comp.short)}</span>` : ""}${escapeHtml(comp.name)}
    </button>`)
    .join("");
}

function renderToolbarState() {
  byId("status-filters").querySelectorAll(".chip").forEach((chip) => {
    const active = chip.dataset.status === live.status;
    chip.classList.toggle("active", active);
    chip.setAttribute("aria-pressed", String(active));
  });
  byId("league-filters").querySelectorAll(".chip").forEach((chip) => {
    const active = chip.dataset.comp === live.comp;
    chip.classList.toggle("active", active);
    chip.setAttribute("aria-pressed", String(active));
  });
  byId("auto").setAttribute("aria-pressed", String(live.auto));
  byId("auto-label").textContent = t("autoRefresh");
  byId("refresh-label").textContent = t("refresh");
}

function matchesFilter(match) {
  if (live.comp !== "all" && match.compId !== live.comp) return false;

  if (live.status === "favourites") {
    if (!live.favourites.has(match.id)) return false;
  } else if (live.status !== "all" && statusGroup(match) !== live.status) {
    return false;
  }

  const query = live.query.trim().toLowerCase();
  if (!query) return true;

  const comp = competitionById(match.compId);
  const haystack = [match.home.name, match.away.name, comp ? comp.name : ""]
    .join(" ").toLowerCase();
  return haystack.includes(query);
}

/* ------------------------------- rendering ------------------------------ */

function matchRowHtml(match) {
  const isLive = statusGroup(match) === "live";
  const favourite = live.favourites.has(match.id);
  const label = escapeHtml(match.home.name + " v " + match.away.name);
  const flashedAt = live.goalFlash.get(match.id);
  const justScored = flashedAt && Date.now() - flashedAt < LIVE_GOAL_FLASH_MS;

  return `<div class="match${isLive ? " is-live" : ""}${justScored ? " just-scored" : ""}" data-id="${escapeHtml(match.id)}" data-status="${match.status}">
    <div class="match-head">
      <button class="match-row" type="button" aria-expanded="false">
        <span class="m-status">${statusHtml(match)}</span>
        <span class="team home">
          <span class="team-name">${escapeHtml(match.home.name)}</span>
          <span class="team-abbr">${escapeHtml(match.home.short)}</span>
          ${crestHtml(match.home)}
        </span>
        <span class="score${match.status === "upcoming" ? " vs" : ""}">${scoreHtml(match)}</span>
        <span class="team away">
          ${crestHtml(match.away)}
          <span class="team-name">${escapeHtml(match.away.name)}</span>
          <span class="team-abbr">${escapeHtml(match.away.short)}</span>
        </span>
      </button>
      <button class="star" type="button" aria-pressed="${favourite}"
        aria-label="${escapeHtml(t("favouriteMatch"))} ${label}"
        title="${escapeHtml(t("favouriteMatch"))}">${favourite ? "\u2605" : "\u2606"}</button>
    </div>
    <div class="match-detail" hidden></div>
  </div>`;
}

function emptyMessage() {
  if (live.source === "error" && !live.matches.length) return t("emptyError");
  if (live.query) return t("emptySearch");
  if (live.status === "live") return t("emptyLive");
  if (live.status === "finished") return t("emptyFinished");
  if (live.status === "favourites") return t("emptyFavourites");
  return t("emptyDate");
}

function renderMatches() {
  const list = live.matches.filter(matchesFilter);
  const container = byId("matches");

  if (!list.length) {
    container.innerHTML = `<div class="empty">${escapeHtml(emptyMessage())}</div>`;
    updateSummary();
    return;
  }

  const groups = [];
  LIVE_COMPETITIONS.forEach((comp) => {
    const group = list.filter((match) => match.compId === comp.id);
    if (!group.length) return;

    const liveCount = group.filter((match) => statusGroup(match) === "live").length;
    const collapsed = live.collapsed.has(comp.id);
    const countLabel = group.length + " " + (group.length === 1 ? t("matchSingular") : t("matchPlural"));

    groups.push(`<section class="league-group" data-comp="${comp.id}" style="--comp:${comp.accent}">
      <button class="league-head" type="button" aria-expanded="${!collapsed}">
        <span class="country">${escapeHtml(comp.short)}</span>
        <span class="league-name">${escapeHtml(comp.name)}</span>
        <span class="league-count">${countLabel}</span>
        ${liveCount ? `<span class="league-live"><span class="live-dot"></span>${liveCount} ${escapeHtml(t("filterLive"))}</span>` : ""}
        <span class="chev" aria-hidden="true">\u25BE</span>
      </button>
      <div class="league-body"${collapsed ? " hidden" : ""}>
        ${group.map(matchRowHtml).join("")}
      </div>
    </section>`);
  });

  container.innerHTML = groups.join("");
  updateSummary();

  /* Re-open the match that was open before the refresh. */
  if (live.openId) {
    const open = container.querySelector('.match[data-id="' + live.openId + '"]');
    if (!open) {
      live.openId = null;
      return;
    }
    open.classList.add("is-open");
    const row = open.querySelector(".match-row");
    if (row) row.setAttribute("aria-expanded", "true");
    const detail = open.querySelector(".match-detail");
    const match = live.matches.find((m) => m.id === live.openId);
    if (detail && match) renderDetail(match, detail);
  }
}

function updateSummary() {
  const liveCount = live.matches.filter((match) => statusGroup(match) === "live").length;
  const badge = byId("live-count");
  const key = liveCount + "|" + live.source;
  if (badge.dataset.key !== key) {
    badge.dataset.key = key;
    badge.classList.toggle("is-idle", liveCount === 0);
    badge.innerHTML = liveCount
      ? `<span class="live-dot"></span>${liveCount} ${escapeHtml(t("liveNow"))}`
      : escapeHtml(t("liveNone"));
  }

  byId("updated").textContent = live.updatedAt
    ? t("updated", { time: relativeTime(live.updatedAt) }) + " \u00B7 " + LIVE_PROVIDER.name
    : "";
}

function renderNotice() {
  const el = byId("feed-note");
  const notice = live.notice;

  if (!notice) {
    el.hidden = true;
    el.innerHTML = "";
    return;
  }

  el.hidden = false;
  el.className = "feed-note" + (notice.kind === "error" ? " is-error" : "");

  if (notice.kind === "jump") {
    el.innerHTML = `<span class="note-text">${escapeHtml(t("noMatchesToday"))}</span>
      <button class="note-action" type="button" data-action="today">${escapeHtml(t("backToToday"))}</button>`;
    return;
  }

  if (notice.kind === "nearest") {
    const label = kickoffLabel(notice.to + "T12:00:00");
    el.innerHTML = `<span class="note-text">${escapeHtml(t("noMatchesDate"))}</span>
      <button class="note-action" type="button" data-action="nearest" data-date="${escapeHtml(notice.to)}">
        ${escapeHtml(t("goToDate", { date: label }))}
      </button>`;
    return;
  }

  if (notice.kind === "error") {
    if (live.matches.length) {
      el.innerHTML = `<span class="note-text">${escapeHtml(t("feedStale"))}</span>
        <button class="note-action" type="button" data-action="retry">${escapeHtml(t("retry"))}</button>`;
    } else {
      el.innerHTML = `<span class="note-text">${escapeHtml(t("feedError"))}</span>
        <button class="note-action" type="button" data-action="retry">${escapeHtml(t("retry"))}</button>`;
    }
  }
}

/* ------------------------------ goal alerts ----------------------------- */

const trackGoalChanges = createGoalWatcher();

/* -------------------------------- detail -------------------------------- */

function timelineHtml(event, match) {
  const side = event.side === "home" ? match.home : match.away;
  const label = LIVE_EVENT_LABELS[event.type] || "";
  const extra = event.note ? " \u00B7 " + event.note : "";
  return `<li class="timeline-item ${event.side}">
    <span class="t-min">${event.minute}'</span>
    <span class="t-ico" aria-hidden="true">${LIVE_EVENT_ICONS[event.type] || ""}</span>
    <span class="t-body">
      <b>${escapeHtml(event.player)}</b>
      <small>${escapeHtml(label)} \u00B7 ${escapeHtml(side.name)}${escapeHtml(extra)}</small>
    </span>
  </li>`;
}

function statsHtml(match) {
  const rows = [
    [t("possession"), match.stats.possession, "%"],
    [t("shots"), match.stats.shots, ""],
    [t("shotsOnTarget"), match.stats.onTarget, ""],
    [t("corners"), match.stats.corners, ""],
    [t("fouls"), match.stats.fouls, ""],
    [t("yellowCards"), match.stats.yellow, ""],
    [t("redCards"), match.stats.red, ""]
  ];

  const body = rows.map(([label, pair, suffix]) => {
    const home = pair[0];
    const away = pair[1];
    const total = home + away;
    const percent = total === 0 ? 50 : Math.round((home / total) * 100);
    return `<div class="stat">
      <span class="v">${home}${suffix}</span>
      <span class="label">${escapeHtml(label)}</span>
      <span class="v">${away}${suffix}</span>
      <span class="stat-bar"><i style="width:${percent}%"></i><i class="b" style="width:${100 - percent}%"></i></span>
    </div>`;
  }).join("");

  return `<div class="stats">${body}</div>`;
}

function detailHtml(match) {
  const comp = competitionById(match.compId);
  const title = [comp ? comp.name : "", match.round || ""].filter(Boolean).join(" \u00B7 ");
  const meta = `<div class="detail-meta">
    <span><strong>${escapeHtml(title)}</strong></span>
    <span>${escapeHtml(kickoffLabel(match.kickoff))} \u00B7 ${escapeHtml(timeLabel(match.kickoff))}</span>
    ${match.venue ? `<span>${escapeHtml(match.venue)}</span>` : ""}
  </div>`;

  if (match.status === "upcoming" || match.status === "postponed") {
    return `<div class="detail-inner">${meta}
      <p class="detail-note">${escapeHtml(t("preMatchNote"))}</p>
    </div>`;
  }

  const timeline = match.events.length
    ? `<ul class="timeline">${match.events.map((event) => timelineHtml(event, match)).join("")}</ul>`
    : `<p class="detail-note">${escapeHtml(t("noEvents"))}</p>`;

  const stats = match.stats
    ? `<div class="detail-block">
        <h4 class="detail-head">${escapeHtml(t("matchStats"))}</h4>
        ${statsHtml(match)}
      </div>`
    : "";

  return `<div class="detail-inner">
    ${meta}
    <div class="detail-cols">
      <div class="detail-block">
        <h4 class="detail-head">${escapeHtml(t("matchEvents"))}</h4>
        ${timeline}
      </div>
      ${stats}
    </div>
  </div>`;
}

async function renderDetail(match, container) {
  container.hidden = false;

  if (match.apiMode) {
    const cachedAt = (typeof LIVE_DETAIL_AT !== "undefined" && LIVE_DETAIL_AT.get(match.apiId)) || 0;
    const stale = statusGroup(match) === "live" && Date.now() - cachedAt > LIVE_DETAIL_TTL;

    if (!LIVE_DETAIL_CACHE.has(match.apiId) || stale) {
      if (!LIVE_DETAIL_CACHE.has(match.apiId)) {
        container.innerHTML = `<div class="detail-inner"><p class="detail-note">${escapeHtml(t("loadingEvents"))}</p></div>`;
      }
      await loadMatchDetail(match, stale);
      if (live.openId !== match.id) return;
    }
  }

  container.innerHTML = detailHtml(match);
}

function closeOpen() {
  live.openId = null;
  const open = byId("matches").querySelector(".match.is-open");
  if (!open) return;
  open.classList.remove("is-open");
  const row = open.querySelector(".match-row");
  if (row) row.setAttribute("aria-expanded", "false");
  const detail = open.querySelector(".match-detail");
  if (detail) {
    detail.hidden = true;
    detail.innerHTML = "";
  }
}

function openMatch(matchEl) {
  const id = matchEl.dataset.id;
  if (live.openId === id) {
    closeOpen();
    return;
  }

  closeOpen();
  live.openId = id;
  matchEl.classList.add("is-open");
  const row = matchEl.querySelector(".match-row");
  if (row) row.setAttribute("aria-expanded", "true");

  const detail = matchEl.querySelector(".match-detail");
  const match = live.matches.find((m) => m.id === id);
  if (detail && match) renderDetail(match, detail);
}

/* ------------------------------- favourites ----------------------------- */

function toggleFavourite(id) {
  if (live.favourites.has(id)) live.favourites.delete(id);
  else live.favourites.add(id);
  saveFavourites();

  if (live.status === "favourites") {
    renderMatches();
    return;
  }

  const star = byId("matches").querySelector('.match[data-id="' + id + '"] .star');
  if (!star) return;
  const on = live.favourites.has(id);
  star.setAttribute("aria-pressed", String(on));
  star.textContent = on ? "\u2605" : "\u2606";
}

/* ------------------------------- loading -------------------------------- */

function skeletonHtml() {
  return Array.from({ length: 4 }, () => '<div class="skeleton" aria-hidden="true"></div>').join("");
}

async function load(showSkeleton, options = {}) {
  const token = ++fetchToken;
  const requested = live.dateKey;

  live.loading = true;
  byId("refresh").classList.add("is-loading");
  if (showSkeleton) byId("matches").innerHTML = skeletonHtml();

  let result = await getMatches(requested, { force: options.force });

  if (token !== fetchToken) return;

  /* Nothing on today? Jump once to the nearest matchday so the page is not
     empty, and keep a clear "back to today" notice on screen. */
  if (!result.matches.length && result.nearest && live.autoJump && requested === todayKey()) {
    live.autoJump = false;
    live.dateKey = result.nearest.dateKey;
    live.notice = { kind: "jump", to: result.nearest.dateKey };
    syncUrl();
    buildDates();
    result = await getMatches(live.dateKey, { force: options.force });
    if (token !== fetchToken) return;
  }

  live.loading = false;
  byId("refresh").classList.remove("is-loading");

  live.matches = result.matches;
  live.source = result.source;
  live.updatedAt = result.updatedAt;

  const scoredGoals = result.source === "error" ? [] : trackGoalChanges(result.matches);
  scoredGoals.forEach(({ match }) => live.goalFlash.set(match.id, Date.now()));

  if (result.source === "error") {
    live.notice = { kind: "error" };
  } else if (live.notice && live.notice.kind === "jump" && result.matches.length) {
    /* Keep the jump notice until the visitor navigates elsewhere. */
  } else if (!result.matches.length) {
    live.notice = result.nearest ? { kind: "nearest", to: result.nearest.dateKey } : null;
  } else {
    live.notice = null;
  }

  renderMatches();
  renderNotice();

  if (scoredGoals.length) announceGoals(scoredGoals);
}

/* -------------------------------- events -------------------------------- */

function bindEvents() {
  byId("dates").addEventListener("click", (event) => {
    const button = event.target.closest(".date-btn");
    if (button) setDate(button.dataset.date);
  });

  byId("status-filters").addEventListener("click", (event) => {
    const chip = event.target.closest(".chip");
    if (!chip) return;
    live.status = chip.dataset.status;
    renderToolbarState();
    renderMatches();
  });

  byId("league-filters").addEventListener("click", (event) => {
    const chip = event.target.closest(".chip");
    if (!chip) return;
    live.comp = chip.dataset.comp;
    renderToolbarState();
    renderMatches();
  });

  byId("matches").addEventListener("click", (event) => {
    const star = event.target.closest(".star");
    if (star) {
      const match = star.closest(".match");
      if (match) toggleFavourite(match.dataset.id);
      return;
    }

    const head = event.target.closest(".league-head");
    if (head) {
      const section = head.closest(".league-group");
      const compId = section.dataset.comp;
      const collapsed = live.collapsed.has(compId);
      if (collapsed) live.collapsed.delete(compId);
      else live.collapsed.add(compId);
      head.setAttribute("aria-expanded", String(collapsed));
      const body = section.querySelector(".league-body");
      if (body) body.hidden = !collapsed;
      return;
    }

    const row = event.target.closest(".match-row");
    if (row) {
      const match = row.closest(".match");
      if (match) openMatch(match);
    }
  });

  byId("refresh").addEventListener("click", () => load(false, { force: true }));

  byId("feed-note").addEventListener("click", (event) => {
    const action = event.target.closest(".note-action");
    if (!action) return;

    if (action.dataset.action === "today") {
      setDate(todayKey());
    } else if (action.dataset.action === "nearest") {
      setDate(action.dataset.date);
    } else if (action.dataset.action === "retry") {
      load(false, { force: true });
    }
  });

  byId("auto").addEventListener("click", () => {
    live.auto = !live.auto;
    saveAutoPref();
    renderToolbarState();
    toast(live.auto ? t("autoOn") : t("autoOff"));
  });

  const search = byId("search");
  let timer;
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      live.query = search.value.trim().toLowerCase();
      renderMatches();
    }, 150);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeOpen();
  });
}

/* --------------------------------- init --------------------------------- */

function init() {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get("date");
  if (fromUrl && /^\d{4}-\d{2}-\d{2}$/.test(fromUrl)) {
    live.dateKey = fromUrl;
    live.autoJump = false;
  }

  setText("tagline", t("tagline"));
  setText("today", todayLabel());
  setText("year", new Date().getFullYear());
  setText("footer-tagline", t("footerTagline"));
  setText("footer-rights", t("footerRights"));
  setText("footer-home", t("home"));
  setText("footer-top", t("footerTop"));
  setText("live-title", t("liveTitle"));
  setText("live-intro", t("liveIntro"));

  document.title = t("liveMetaTitle");

  const search = byId("search");
  search.placeholder = t("searchTeam");
  search.setAttribute("aria-label", t("searchTeam"));

  initTheme(byId("theme"));
  buildDates();
  renderStatusFilters();
  renderLeagueFilters();
  renderToolbarState();
  bindEvents();
  load(true);

  setInterval(() => {
    if (live.auto && !document.hidden) load(false);
  }, LIVE_REFRESH_MS);

  setInterval(updateSummary, 1000);
}

init();
