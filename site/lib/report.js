// The finished report: exactly what the page shows, and no list of plays. The page
// draws your own report and a shared one from this same summary.
const MOST_PLACES = 800;

export function toReport(s) {
  const again = s.episodes.filter((e) => e.listens > 1).sort((a, b) => b.listens - a.listens || b.seconds - a.seconds);
  const clip = (x) => String(x ?? "").slice(0, 200);
  const episode = (e) => e && { name: clip(e.name), show: e.show, alias: e.alias, image: e.image, broadcast: e.broadcast, listens: e.listens };
  const at = s.busiestDay && new Date(s.busiestDay.at);
  const two = (x) => String(x).padStart(2, "0");
  return {
    v: 1, year: s.year, onlyNew: s.onlyNew,
    seconds: Math.round(s.seconds), listens: s.listens, sampled: s.sampled, missed: Math.round(s.missed),
    days: s.days, streak: s.streak, trackCount: s.trackCount,
    months: s.months.map(Math.round), hours: s.hours.map(Math.round),
    weekdays: { days: s.weekdays.days, perDay: Math.round(s.weekdays.perDay * 10) / 10 },
    busiestDay: at && { date: `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`, seconds: Math.round(s.busiestDay.seconds) },
    newShare: s.newShare == null ? null : Math.round(s.newShare * 1000) / 1000,
    showCount: s.shows.length, episodeCount: s.episodes.length, replayCount: again.length,
    oldest: episode(s.oldest) || null, replayed: episode(again[0]) || null,
    shows: s.shows.slice(0, 10).map((x) => ({ alias: x.alias, name: clip(x.name), image: x.image, seconds: Math.round(x.seconds), listens: x.listens, episodes: x.episodes })),
    genres: s.genres.slice(0, 12).map((g) => ({ key: clip(g.key), seconds: Math.round(g.seconds), listens: g.listens })),
    mood: s.moods[0] ? clip(s.moods[0].key) : null,
    artists: s.artists.slice(0, 10).map((a) => ({ ...a, name: clip(a.name) })),
    places: s.places.slice(0, MOST_PLACES).map((p, i) => ({ key: clip(p.key), seconds: Math.round(p.seconds), listens: p.listens, shows: p.shows, top: i < 5 ? clip(p.topShow.name) : "" })),
  };
}

// Anyone can make a link, so nothing in a shared report is trusted before this.
export function parseReport(raw) {
  const bad = () => { throw new Error("That link does not hold a report"); };
  const num = (x) => (typeof x === "number" && Number.isFinite(x) && x >= 0 && x < 1e10 ? x : bad());
  const text = (x) => (typeof x === "string" && x.length <= 300 ? x : bad());
  const alias = (x) => (typeof x === "string" && /^[a-z0-9][a-z0-9._-]{0,300}$/i.test(x) ? x : bad());
  const image = (x) => (typeof x === "string" && /^https:\/\/media\d*\.ntslive\.co\.uk\/[\w./-]+$/.test(x) ? x : "");
  const day = (x) => (typeof x === "string" && /^\d{4}-\d\d-\d\d/.test(x) && !Number.isNaN(Date.parse(x)) ? x.slice(0, 40) : bad());
  const list = (x, most, fn) => (Array.isArray(x) && x.length <= most ? x.map((y) => fn(y ?? bad())) : bad());
  const exactly = (x, size) => (x?.length === size ? list(x, size, num) : bad());
  const maybe = (x, fn) => (x == null ? null : fn(x));
  const episode = (e) => ({ name: text(e.name), show: alias(e.show), alias: alias(e.alias), image: image(e.image), broadcast: maybe(e.broadcast, day), listens: num(e.listens) });
  if (raw?.v !== 1 || !Number.isInteger(raw.year) || raw.year < 2000 || raw.year > 2100) bad();
  const r = {
    v: 1, year: raw.year, onlyNew: raw.onlyNew === true,
    ...Object.fromEntries(["seconds", "listens", "sampled", "missed", "days", "streak", "trackCount", "showCount", "episodeCount", "replayCount"].map((k) => [k, num(raw[k])])),
    months: exactly(raw.months, 12), hours: exactly(raw.hours, 24),
    weekdays: { days: num(raw.weekdays?.days), perDay: num(raw.weekdays?.perDay) },
    busiestDay: maybe(raw.busiestDay, (d) => ({ date: day(d.date), seconds: num(d.seconds) })),
    newShare: maybe(raw.newShare, (x) => (num(x) <= 1 ? x : bad())),
    oldest: maybe(raw.oldest, (e) => { const o = episode(e); return o.broadcast ? o : bad(); }), replayed: maybe(raw.replayed, episode),
    shows: list(raw.shows, 10, (x) => ({ alias: alias(x.alias), name: text(x.name), image: image(x.image), seconds: num(x.seconds), listens: num(x.listens), episodes: num(x.episodes) })),
    genres: list(raw.genres, 12, (g) => ({ key: text(g.key), seconds: num(g.seconds), listens: num(g.listens) })),
    mood: maybe(raw.mood, text),
    artists: list(raw.artists, 10, (a) => ({ name: text(a.name), episodes: num(a.episodes), shows: num(a.shows), tracks: num(a.tracks) })),
    places: list(raw.places, MOST_PLACES, (p) => ({ key: text(p.key), seconds: num(p.seconds), listens: num(p.listens), shows: num(p.shows), top: text(p.top) })),
  };
  if (!r.listens || !r.shows.length || (r.seconds > 0 && !r.busiestDay)) bad();
  return r;
}
