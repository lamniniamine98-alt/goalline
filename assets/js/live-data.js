/* ==========================================================================
   LIVE MATCH DATA
   --------------------------------------------------------------------------
   Real scores, fixtures and match events from the public 365Scores web API.

   No key is needed and the endpoint sends `Access-Control-Allow-Origin: *`,
   so it works straight from the browser.

   Competitions covered: top five European leagues, the Eredivisie, their
   domestic cups (EFL Cup, Copa del Rey, Coppa Italia, DFB-Pokal), Botola
   Pro, the CAF Champions League, the CAF Confederation Cup and the UEFA
   Champions League. Requests are batched: one call loads a 25-day window,
   then the selected date (plus one day either side) is refreshed in the
   background.
   ========================================================================== */

const LIVE_COMPETITIONS = [
  { id: "pl", name: "Premier League", short: "ENG", accent: "#5b2c83", providerId: 7 },
  { id: "eflcup", name: "EFL Cup", short: "EFL", accent: "#7c3aed", providerId: 9, cup: true },
  { id: "laliga", name: "La Liga", short: "ESP", accent: "#c8102e", providerId: 11 },
  { id: "copadelrey", name: "Copa del Rey", short: "CDR", accent: "#e11d48", providerId: 13, cup: true },
  { id: "seriea", name: "Serie A", short: "ITA", accent: "#0066b2", providerId: 17 },
  { id: "coppaitalia", name: "Coppa Italia", short: "CI", accent: "#2563eb", providerId: 20, cup: true },
  { id: "bundesliga", name: "Bundesliga", short: "GER", accent: "#d20515", providerId: 25 },
  { id: "dfbpokal", name: "DFB-Pokal", short: "DFB", accent: "#f59e0b", providerId: 28, cup: true },
  { id: "ligue1", name: "Ligue 1", short: "FRA", accent: "#0f4c81", providerId: 35 },
  { id: "eredivisie", name: "Eredivisie", short: "NED", accent: "#f97316", providerId: 57 },
  { id: "botola", name: "Botola Pro", short: "MAR", accent: "#c1272d", providerId: 557 },
  { id: "cafcl", name: "CAF Champions League", short: "CAF", accent: "#0f766e", providerId: 624, cup: true },
  { id: "cafconfed", name: "CAF Confederation Cup", short: "CAF", accent: "#0e7490", providerId: 627, cup: true },
  { id: "ucl", name: "UEFA Champions League", short: "UEFA", accent: "#1e3a8a", providerId: 572 }
];

const LIVE_PROVIDER = {
  name: "365Scores",
  base: "https://webws.365scores.com/web",
  competitionIds: LIVE_COMPETITIONS.map((c) => c.providerId).join(",")
};

/* ------------------------------- helpers -------------------------------- */

function pad2(n) {
  return String(n).padStart(2, "0");
}

function dateKeyOf(date) {
  return date.getFullYear() + "-" + pad2(date.getMonth() + 1) + "-" + pad2(date.getDate());
}

function todayKey() {
  return dateKeyOf(new Date());
}

function addDays(dateKey, amount) {
  const date = new Date(dateKey + "T12:00:00");
  date.setDate(date.getDate() + amount);
  return dateKeyOf(date);
}

function dayNumber(dateKey) {
  return Math.round(new Date(dateKey + "T12:00:00").getTime() / 86400000);
}

function utcDayNumber(iso) {
  const date = new Date(iso);
  return Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / 86400000);
}

/* 365Scores expects DD/MM/YYYY. */
function apiDate(dateKey) {
  const parts = dateKey.split("-");
  return parts[2] + "/" + parts[1] + "/" + parts[0];
}

function kickoffLabel(iso) {
  return new Date(iso).toLocaleDateString(LOCALE, {
    weekday: "short", day: "numeric", month: "short"
  });
}

function timeLabel(iso) {
  return new Date(iso).toLocaleTimeString(LOCALE, {
    hour: "2-digit", minute: "2-digit"
  });
}

const LIVE_EVENT_ICONS = {
  goal: "\u26BD", pen: "\u26BD", own: "\u26BD",
  yellow: "\uD83D\uDFE8", red: "\uD83D\uDFE5", sub: "\uD83D\uDD01"
};

const LIVE_EVENT_LABELS = {
  goal: "Goal", pen: "Penalty", own: "Own goal",
  yellow: "Yellow card", red: "Red card", sub: "Substitution"
};

function competitionByProviderId(id) {
  return LIVE_COMPETITIONS.find((c) => c.providerId === Number(id));
}

function competitionById(id) {
  return LIVE_COMPETITIONS.find((c) => c.id === id);
}

/* ------------------------------ images ---------------------------------- */

const LIVE_IMAGE_BASE = "https://imagecache.365scores.com/image/upload/";

function crestUrl(id, size) {
  if (!id) return "";
  const px = size || 64;
  return LIVE_IMAGE_BASE + "f_auto,q_auto,w_" + px + ",h_" + px + "/v1/competitors/" + id;
}

function playerPhotoUrl(id, size) {
  if (!id) return "";
  const px = size || 96;
  return LIVE_IMAGE_BASE + "f_auto,q_auto,w_" + px + ",h_" + px + ",c_fill,g_face/v1/athletes/" + id;
}

function competitionLogoUrl(id, size) {
  if (!id) return "";
  const px = size || 48;
  return LIVE_IMAGE_BASE + "f_auto,q_auto,w_" + px + ",h_" + px + "/v1/competitions/" + id;
}

/* ------------------------------ provider -------------------------------- */

function teamFrom(team) {
  const name = (team && (team.name || team.shortName)) || "TBD";
  const short = String((team && team.symbolicName) || name.slice(0, 3))
    .toUpperCase()
    .slice(0, 4);
  const light = !team || !team.color || team.color.toUpperCase() === "#FFFFFF";
  return {
    name,
    short,
    slug: (team && team.nameForURL) || "",
    color: light ? (team && team.awayColor) || "#334155" : team.color,
    stadium: "",
    providerId: team ? team.id : null,
    logo: team && team.id ? crestUrl(team.id) : ""
  };
}

function scoreOrNull(value) {
  return typeof value === "number" && value >= 0 ? value : null;
}

/* Two clubs people always look for get their own colours in the lists so
   their matches stand out from the rest. Matching uses the provider slug
   (with the readable name as a fallback) so similar names never collide. */
const SPOTLIGHT_TEAMS = [
  {
    id: "barca",
    slugs: ["barcelona"],
    names: ["fc barcelona", "barcelona"]
  },
  {
    id: "mas",
    slugs: ["maghreb-fes", "maghreb-fez", "moghreb-fes"],
    names: [
      "maghreb fes",
      "maghreb as de fes",
      "maghreb de fes",
      "moghreb fes",
      "moghreb de fes",
      "mas fes"
    ]
  }
];

function teamKey(name) {
  return String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/* Accepts a team object or a plain team name. */
function spotlightFor(team) {
  if (!team) return null;
  const slug = String(typeof team === "string" ? "" : team.slug || "").toLowerCase();
  const name = teamKey(typeof team === "string" ? team : team.name);
  return SPOTLIGHT_TEAMS.find(
    (spot) => spot.slugs.includes(slug) || spot.names.includes(name)
  ) || null;
}

function statusOf(game) {
  const text = String(game.statusText || "").toLowerCase();
  const group = Number(game.statusGroup);

  if (/postpon|cancel|abandon|suspend|awarded|interrupt/.test(text)) {
    return { status: "postponed", minute: null };
  }
  if (group === 4 || /ended|final result|full.?time|after penalties|after extra/.test(text)) {
    return { status: "ft", minute: 90 };
  }
  if (group === 3) {
    const display = String(game.gameTimeDisplay || "").toUpperCase();
    if (/half.?time|^ht$/.test(text) || display === "HT") {
      return { status: "ht", minute: 45 };
    }
    const minute = Number(game.gameTime);
    return { status: "live", minute: minute > 0 ? minute : null };
  }
  return { status: "upcoming", minute: null };
}

function mapGame(game) {
  const comp = competitionByProviderId(game.competitionId);
  if (!comp) return null;

  const info = statusOf(game);
  const kickoff = game.startTime;

  return {
    id: "365-" + game.id,
    apiId: game.id,
    apiMode: true,
    compId: comp.id,
    kickoff,
    dateKey: dateKeyOf(new Date(kickoff)),
    status: info.status,
    minute: info.minute,
    minuteLabel: info.status === "live"
      ? (game.gameTimeDisplay || (info.minute ? info.minute + "'" : ""))
      : "",
    statusText: game.statusText || "",
    round: game.roundName
      ? (game.roundName + (game.roundNum ? " " + game.roundNum : "")).trim()
      : "",
    venue: "",
    score: {
      home: scoreOrNull(game.homeCompetitor && game.homeCompetitor.score),
      away: scoreOrNull(game.awayCompetitor && game.awayCompetitor.score)
    },
    home: teamFrom(game.homeCompetitor),
    away: teamFrom(game.awayCompetitor),
    events: [],
    stats: null
  };
}

/* ------------------------------- caching -------------------------------- */

const LIVE_CACHE = {
  byId: new Map(),
  byDate: new Map(),
  window: null,
  refreshedAt: 0
};

const LIVE_DETAIL_CACHE = new Map();
const LIVE_DETAIL_AT = new Map();
const LIVE_DETAIL_TTL = 30000;

async function fetchRange(startKey, endKey) {
  const url = LIVE_PROVIDER.base + "/games/"
    + "?appTypeId=5&langId=1&timezoneName=UTC"
    + "&competitions=" + LIVE_PROVIDER.competitionIds
    + "&startDate=" + apiDate(startKey)
    + "&endDate=" + apiDate(endKey);

  const response = await fetch(url);
  if (!response.ok) throw new Error("365Scores responded " + response.status);

  const payload = await response.json();
  const games = Array.isArray(payload.games) ? payload.games : [];
  return games.map(mapGame).filter(Boolean);
}

function rebuildBuckets() {
  LIVE_CACHE.byDate.clear();
  LIVE_CACHE.byId.forEach((match) => {
    let bucket = LIVE_CACHE.byDate.get(match.dateKey);
    if (!bucket) {
      bucket = new Set();
      LIVE_CACHE.byDate.set(match.dateKey, bucket);
    }
    bucket.add(match.id);
  });
}

function replaceRange(startKey, endKey, games) {
  const from = dayNumber(startKey);
  const to = dayNumber(endKey);
  const fetched = new Set(games.map((match) => match.id));

  /* Drop matches that were in this UTC window but are no longer returned
     (postponed, moved, removed). */
  LIVE_CACHE.byId.forEach((match, id) => {
    const day = utcDayNumber(match.kickoff);
    if (day >= from && day <= to && !fetched.has(id)) LIVE_CACHE.byId.delete(id);
  });

  games.forEach((match) => LIVE_CACHE.byId.set(match.id, match));
  rebuildBuckets();
}

function matchesForDate(dateKey) {
  const bucket = LIVE_CACHE.byDate.get(dateKey);
  if (!bucket) return [];
  return Array.from(bucket)
    .map((id) => LIVE_CACHE.byId.get(id))
    .filter(Boolean)
    .sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff));
}

function findNearestMatchday(dateKey) {
  const base = dayNumber(dateKey);
  let best = null;

  LIVE_CACHE.byDate.forEach((bucket, key) => {
    if (!bucket.size) return;
    const diff = dayNumber(key) - base;
    if (!best
      || Math.abs(diff) < Math.abs(best.diff)
      || (Math.abs(diff) === Math.abs(best.diff) && diff > 0 && best.diff < 0)) {
      best = { dateKey: key, diff };
    }
  });

  return best;
}

/* ------------------------------ public API ------------------------------ */

/* Load a date. The first call pulls a wide window so the date strip and the
   "nearest matchday" search are instant; later calls refresh a 3-day slice. */
async function getMatches(dateKey, options) {
  const force = Boolean(options && options.force);
  const window = LIVE_CACHE.window;

  try {
    if (!window || dayNumber(dateKey) < dayNumber(window.start)
      || dayNumber(dateKey) > dayNumber(window.end)) {
      const start = addDays(dateKey, -3);
      const end = addDays(dateKey, 21);
      const games = await fetchRange(start, end);

      LIVE_CACHE.byId.clear();
      LIVE_CACHE.window = { start, end };
      replaceRange(start, end, games);
      LIVE_CACHE.refreshedAt = Date.now();
    } else if (force || Date.now() - LIVE_CACHE.refreshedAt > 20000) {
      const start = addDays(dateKey, -1);
      const end = addDays(dateKey, 1);
      const games = await fetchRange(start, end);
      replaceRange(start, end, games);
      LIVE_CACHE.refreshedAt = Date.now();
    }

    const matches = matchesForDate(dateKey);
    return {
      source: "live",
      matches,
      nearest: matches.length ? null : findNearestMatchday(dateKey),
      updatedAt: new Date(LIVE_CACHE.refreshedAt),
      error: null
    };
  } catch (error) {
    console.warn("Live feed unavailable:", error);
    const matches = matchesForDate(dateKey);
    return {
      source: "error",
      matches,
      nearest: matches.length ? null : findNearestMatchday(dateKey),
      updatedAt: new Date(),
      error
    };
  }
}

/* Events, line-ups and venue live on a second endpoint, so they are only
   requested when a match is opened. Results are cached and re-used for 30
   seconds while live. */

/* A side's line-up: the XI, the bench, the coach and anyone unavailable.
   Player names live in game.members, so they are resolved from there. */
function lineupFrom(lineup, members, team) {
  if (!lineup || !Array.isArray(lineup.members)) return null;

  const players = lineup.members.map((entry) => {
    const member = members.get(entry.id) || {};
    const spot = entry.yardFormation || null;
    const position = (entry.position && entry.position.name) || "";
    let line = spot ? Number(spot.line) || 0 : 0;

    /* Some competitions omit the pitch coordinates; fall back to the
       position name so the line-up still renders as a list. */
    if (!line) {
      if (/goalkeeper/i.test(position)) line = 1;
      else if (/defender/i.test(position)) line = 2;
      else if (/midfielder/i.test(position)) line = 3;
      else if (/attacker|forward/i.test(position)) line = 4;
    }

    const jersey = Number(member.jerseyNumber);

    return {
      id: entry.id,
      name: member.name || member.shortName || "",
      shortName: member.shortName || "",
      jersey: Number.isFinite(jersey) && jersey > 0 ? jersey : null,
      role: entry.statusText || "",
      position,
      line,
      side: spot ? Math.max(0, Math.min(100, Number(spot.fieldSide) || 50)) : 50,
      photo: member.athleteId ? playerPhotoUrl(member.athleteId, 64) : ""
    };
  }).filter((player) => player.name);

  return {
    team,
    status: lineup.status || "",
    formation: lineup.formation || "",
    starting: players.filter((player) => player.role === "Starting"),
    substitutes: players.filter((player) => player.role === "Substitute"),
    missing: players.filter((player) => player.role === "Missing"),
    coaches: players.filter((player) => player.role === "Management")
  };
}

async function loadMatchDetail(match, force) {
  if (!match.apiMode) return match;

  const cachedAt = LIVE_DETAIL_AT.get(match.apiId) || 0;
  const fresh = Date.now() - cachedAt < LIVE_DETAIL_TTL;
  if (LIVE_DETAIL_CACHE.has(match.apiId) && fresh && !force) {
    Object.assign(match, LIVE_DETAIL_CACHE.get(match.apiId));
    return match;
  }

  try {
    const url = LIVE_PROVIDER.base + "/game/?appTypeId=5&langId=1&gameId=" + match.apiId;
    const response = await fetch(url);
    if (!response.ok) throw new Error("365Scores responded " + response.status);

    const payload = await response.json();
    const game = payload.game || {};
    const homeId = game.homeCompetitor && game.homeCompetitor.id;
    const members = new Map();

    (game.members || []).forEach((member) => {
      members.set(member.id, member);
      if (member.athleteId) members.set(member.athleteId, member);
    });

    const nameOf = (id) => {
      const member = members.get(id);
      return member && member.name ? member.name : "";
    };

    const events = (game.events || [])
      .map((event) => {
        const typeName = String((event.eventType && event.eventType.name) || "").toLowerCase();
        const subName = String((event.eventType && event.eventType.subTypeName) || "").toLowerCase();
        let type = null;

        if (typeName.includes("goal")) {
          if (subName.includes("own")) type = "own";
          else if (subName.includes("pen")) type = "pen";
          else type = "goal";
        } else if (typeName.includes("yellow")) {
          type = "yellow";
        } else if (typeName.includes("red")) {
          type = "red";
        } else if (typeName.includes("substitution") || typeName.includes("substitute")) {
          type = "sub";
        }
        if (!type) return null;

        const extras = (event.extraPlayers || []).map(nameOf).filter(Boolean);
        let note = "";
        if (type === "sub" && extras.length) note = "for " + extras.join(", ");
        else if ((type === "goal" || type === "pen") && extras.length) {
          note = "assist " + extras.join(", ");
        }

        return {
          minute: Number(event.gameTime) || 0,
          side: event.competitorId === homeId ? "home" : "away",
          type,
          player: nameOf(event.playerId) || "—",
          note
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.minute - b.minute);

    const patch = {
      events,
      lineups: {
        home: lineupFrom(game.homeCompetitor && game.homeCompetitor.lineups, members, match.home),
        away: lineupFrom(game.awayCompetitor && game.awayCompetitor.lineups, members, match.away)
      },
      venue: (game.venue && game.venue.name) || match.venue || "",
      round: game.roundName
        ? (game.roundName + (game.roundNum ? " " + game.roundNum : "")).trim()
        : match.round
    };

    LIVE_DETAIL_CACHE.set(match.apiId, patch);
    LIVE_DETAIL_AT.set(match.apiId, Date.now());
    Object.assign(match, patch);
  } catch (error) {
    console.warn("Could not load match events:", error);
    if (!match.events.length) match.events = [];
  }

  return match;
}

/* --------------------------- tables & scorers --------------------------- */

const LIVE_COMPETITION_META = new Map();
let LIVE_COMPETITION_META_AT = 0;
const LIVE_LEAGUE_CACHE = new Map();
const LIVE_LEAGUE_TTL = 5 * 60 * 1000;

function numberOrZero(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

async function competitionMeta(providerId) {
  const fresh = Date.now() - LIVE_COMPETITION_META_AT < 6 * 3600 * 1000;
  if (fresh && LIVE_COMPETITION_META.has(providerId)) {
    return LIVE_COMPETITION_META.get(providerId);
  }

  const url = LIVE_PROVIDER.base + "/competitions/"
    + "?appTypeId=5&langId=1&competitions=" + LIVE_PROVIDER.competitionIds;
  const response = await fetch(url);
  if (!response.ok) throw new Error("365Scores responded " + response.status);

  const payload = await response.json();
  (payload.competitions || []).forEach((competition) => {
    LIVE_COMPETITION_META.set(competition.id, {
      seasonNum: competition.currentSeasonNum,
      stageNum: competition.currentStageNum,
      name: competition.name
    });
  });
  LIVE_COMPETITION_META_AT = Date.now();

  if (!LIVE_COMPETITION_META.has(providerId)) {
    throw new Error("Competition metadata unavailable");
  }
  return LIVE_COMPETITION_META.get(providerId);
}

/* Standings and scorer tables for one competition. Both come from the same
   season/stage pair, so they are loaded together and cached for five minutes. */
async function getLeagueData(compId) {
  const competition = competitionById(compId);
  if (!competition) throw new Error("Unknown competition: " + compId);

  const cached = LIVE_LEAGUE_CACHE.get(compId);
  if (cached && Date.now() - cached.at < LIVE_LEAGUE_TTL) return cached.data;

  const meta = await competitionMeta(competition.providerId);
  const query = "appTypeId=5&langId=1"
    + "&competitions=" + competition.providerId
    + "&seasonNum=" + meta.seasonNum
    + "&stageNum=" + meta.stageNum;

  const [standingsResponse, statsResponse] = await Promise.all([
    fetch(LIVE_PROVIDER.base + "/standings/?" + query),
    fetch(LIVE_PROVIDER.base + "/stats/?" + query)
  ]);

  if (!standingsResponse.ok) {
    throw new Error("Standings responded " + standingsResponse.status);
  }

  const standingsPayload = await standingsResponse.json();
  const statsPayload = statsResponse.ok ? await statsResponse.json() : {};
  const table = (standingsPayload.standings || [])[0] || {};
  const teamMap = new Map();

  const standings = (table.rows || []).map((row, index) => {
    const team = teamFrom(row.competitor || {});
    if (row.competitor) teamMap.set(row.competitor.id, team);

    return {
      position: Number(row.position) > 0 ? Number(row.position) : index + 1,
      team,
      played: numberOrZero(row.gamePlayed),
      won: numberOrZero(row.gamesWon),
      drawn: numberOrZero(row.gamesEven),
      lost: numberOrZero(row.gamesLost),
      goalsFor: numberOrZero(row["for"]),
      goalsAgainst: numberOrZero(row["against"]),
      diff: numberOrZero(row.ratio),
      points: numberOrZero(row.points)
    };
  }).sort((a, b) => a.position - b.position);

  /* Some competitions send the tables as a plain array, others wrap them in
     a `tables` property, so accept both shapes. */
  const athleteStats = (statsPayload.stats && statsPayload.stats.athletesStats) || {};
  const statTables = Array.isArray(athleteStats) ? athleteStats : (athleteStats.tables || []);

  /* The stats payload only lists the 20 teams around the leaders, so merge it
     with the full standings map for scorers from smaller clubs. */
  (statsPayload.competitors || []).forEach((competitor) => {
    if (!teamMap.has(competitor.id)) teamMap.set(competitor.id, teamFrom(competitor));
  });

  const goalsTable = statTables.find((t) => /^goals$/i.test(t.name))
    || statTables.find((t) => t.id === 1);
  const assistsTable = statTables.find((t) => /^assists$/i.test(t.name))
    || statTables.find((t) => t.id === 3);

  const assistsByPlayer = new Map();
  (assistsTable ? assistsTable.rows : []).forEach((row) => {
    const entity = row.entity || {};
    const value = row.stats && row.stats[0] ? row.stats[0].value : 0;
    assistsByPlayer.set(entity.id, numberOrZero(value));
  });

  const scorers = (goalsTable ? goalsTable.rows : [])
    .map((row) => {
      const entity = row.entity || {};
      const value = row.stats && row.stats[0] ? row.stats[0].value : 0;
      return {
        player: {
          id: entity.id,
          name: entity.name || entity.shortName || "—",
          shortName: entity.shortName || "",
          position: entity.positionName || "",
          photo: playerPhotoUrl(entity.id)
        },
        team: teamMap.get(entity.competitorId) || null,
        goals: numberOrZero(value),
        assists: assistsByPlayer.get(entity.id) || 0
      };
    })
    .filter((scorer) => scorer.goals > 0)
    .slice(0, 10);

  let previousGoals = null;
  let previousRank = 0;
  scorers.forEach((scorer, index) => {
    if (scorer.goals !== previousGoals) {
      previousGoals = scorer.goals;
      previousRank = index + 1;
    }
    scorer.rank = previousRank;
  });

  const data = {
    compId,
    competition,
    competitionLogo: competitionLogoUrl(competition.providerId, 56),
    seasonNum: meta.seasonNum,
    standings,
    scorers,
    updatedAt: new Date()
  };

  LIVE_LEAGUE_CACHE.set(compId, { data, at: Date.now() });
  return data;
}
