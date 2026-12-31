// Episode details and tracklists from NTS's public API, kept in this browser
// so that a second visit does not ask for them again.
const API = "https://www.nts.live/api/v2/shows";
const CACHE_KEY = "nts-wrapped:episodes:v1";
const AT_ONCE = 6;
const MOST = 5000; // episodes in one go, more than anyone plays in a year

// When NTS is busy or does not answer, everything stops for a while instead of
// asking again at once. After a few breaks in a row it gives up.
const BREAK = 10; // seconds, then 20, then 30
const IN_A_ROW = 4, IN_ALL = 10;
let quietUntil = 0, inARow = 0, inAll = 0, onBreak = () => {};
const gaveUp = () => inARow > IN_A_ROW || inAll > IN_ALL;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function takeBreak(asked) {
  if (Date.now() < quietUntil) return; // several requests can fail together
  inARow++; inAll++;
  if (gaveUp()) return;
  const seconds = asked > 0 ? Math.min(asked, 60) : BREAK * Math.min(inARow, 3);
  quietUntil = Date.now() + seconds * 1000 * (1 + Math.random() / 5);
  onBreak(quietUntil);
}

const readCache = () => {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch { return {}; }
};
const writeCache = (cache) => {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch { /* full or blocked: only slower next time */ }
};

// Resolves to null for something NTS does not have. `patient` sits out the breaks.
async function getJson(url, patient = true) {
  for (let i = 1; ; i++) {
    if (gaveUp() || (!patient && Date.now() < quietUntil)) throw new Error("NTS is busy");
    while (Date.now() < quietUntil) await wait(quietUntil - Date.now() + Math.random() * 1000);
    const res = await fetch(url).catch(() => null);
    if (res?.ok) { inARow = 0; return res.json(); }
    if (res?.status === 404 || res?.status === 410) return null;
    if (!patient) throw new Error("NTS did not answer");
    if (res?.status === 429 || res?.status === 503) { takeBreak(Number(res.headers.get("retry-after"))); i = 0; continue; }
    if (i < 3) { await wait(600 * i); continue; }
    if (res) throw new Error(`NTS answered ${res.status}`); // only this one is broken
    takeBreak(); // nothing came back at all, three times
    i = 0;
  }
}

const trim = (ep, list) => ({
  name: (ep.name || "").trim(),
  broadcast: ep.broadcast,
  place: ep.location_long || "",
  genres: (ep.genres || []).map((g) => g.value.trim()),
  moods: (ep.moods || []).map((m) => m.value.trim()),
  image: ep.media?.picture_medium || ep.media?.background_medium || "",
  tracks: (list?.results || []).map((t) => ({
    artist: t.artist,
    title: t.title,
    at: t.offset ?? t.offset_estimate ?? null,
    length: t.duration ?? t.duration_estimate ?? null,
  })),
});

// Resolves to a Map of episode id -> details. Episodes that NTS has removed, or
// that could not be loaded, are left out; `failed` counts only the latter, and
// those without the tracklist they should have. `onPause` gets the time a break ends.
export async function loadEpisodes(refs, onProgress = () => {}, onPause = () => {}) {
  const cache = readCache();
  quietUntil = inARow = inAll = 0;
  onBreak = (until) => { writeCache(cache); onPause(until); }; // a reload then goes on from here
  const queue = [...new Map(refs.map((r) => [r.id, r])).values()].slice(0, MOST);
  const total = queue.length;
  const out = new Map();
  let done = 0, failed = 0;
  const worker = async () => {
    for (let ref; (ref = queue.shift()); ) {
      try {
        if (!(ref.id in cache)) {
          const url = `${API}/${ref.show}/episodes/${ref.alias}`;
          const [ep, list] = await Promise.all([getJson(url), getJson(`${url}/tracklist`).catch(() => "failed")]);
          if (ep && list === "failed") { out.set(ref.id, trim(ep)); throw new Error("No tracklist"); }
          cache[ref.id] = ep && trim(ep, list);
        }
        if (cache[ref.id]) out.set(ref.id, cache[ref.id]);
      } catch { failed++; }
      onProgress(++done, total);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  writeCache(cache);
  return { episodes: out, failed };
}

// Shows go by many episode titles ("... Best of 2026"), so ask for the real name.
export async function loadShows(aliases) {
  const found = await Promise.all(aliases.map((a) => getJson(`${API}/${a}`, false).catch(() => null)));
  return new Map(aliases.flatMap((a, i) => (found[i]?.name ? [[a, found[i].name.trim()]] : [])));
}
