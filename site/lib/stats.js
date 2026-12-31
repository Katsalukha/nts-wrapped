// Everything the wrapped says, worked out from plays and episode details.
const HOUR = 3600_000;
const SAME_SITTING = 6 * HOUR;
const SKIP_BELOW = 60; // seconds
const NOT_AN_ARTIST = /^(unknown( artist)?|various( artists)?|n\/a|\?+|id|-)?$/i;

// NTS stores a new record each time playback stops, so one listen with three
// pauses is four records. Neighbouring records of one episode become one listen.
export function toListens(plays) {
  const listens = [];
  for (const p of [...plays].sort((a, b) => a.at - b.at)) {
    const known = p.seconds != null;
    const seconds = Math.min(p.seconds ?? 0, p.length || 6 * 3600);
    const end = p.at + seconds * 1000;
    const heard = p.position != null && seconds ? [Math.max(0, p.position - seconds), p.position] : null;
    const last = listens[listens.length - 1];
    if (last?.id === p.id && p.at - last.end < SAME_SITTING) {
      // Records can overlap, for example with two devices. Count that time once.
      last.seconds += Math.max(0, end - Math.max(p.at, last.end)) / 1000;
      last.end = Math.max(last.end, end);
      last.known &&= known;
      last.length ||= p.length;
      if (heard) last.heard.push(heard);
    } else {
      listens.push({ id: p.id, show: p.show, alias: p.alias, at: p.at, end, seconds, known, length: p.length, heard: heard ? [heard] : [] });
    }
  }
  return listens.filter((l) => !l.known || l.seconds >= SKIP_BELOW);
}

// NTS loses a play when the tab closes before it stops. If the next play then
// starts further into the episode than the last one ended, the part in between
// was either heard and lost, or skipped. So this is the most that can be missing
// from these episodes, in seconds, and not a measurement.
export function possiblyMissed(plays) {
  const reached = new Map();
  let missed = 0;
  for (const p of [...plays].sort((a, b) => a.at - b.at)) {
    if (p.position == null) continue;
    const from = p.position - (p.seconds ?? 0);
    const before = reached.get(p.id) ?? 0;
    if (from > before + 30) missed += from - before;
    reached.set(p.id, p.position);
  }
  return missed;
}

// Tracks with a time in the tracklist count if that part was played. Tracks
// without one count only if at least half of the episode was.
export function tracksHeard(listen, episode) {
  return (episode?.tracks || []).filter((t) => {
    if (t.at == null) return listen.length > 0 && listen.seconds >= listen.length / 2;
    const end = t.at + (t.length || 60);
    const need = Math.min(30, (end - t.at) / 2);
    return listen.heard.some(([a, b]) => Math.min(b, end) - Math.max(a, t.at) >= need);
  });
}

const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const byTime = (a, b) => b.seconds - a.seconds || b.listens - a.listens;

function longestStreak(dates) {
  const days = [...new Set(dates.map((d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / (24 * HOUR)))].sort((a, b) => a - b);
  let best = 0, run = 0;
  days.forEach((d, i) => { run = d - 1 === days[i - 1] ? run + 1 : 1; best = Math.max(best, run); });
  return best;
}

// How many different episodes a weekday with NTS on had, on average.
function weekdayHabit(listens) {
  const days = new Map();
  for (const l of listens) {
    const start = new Date(l.at);
    if (start.getDay() % 6 === 0) continue;
    const key = dayKey(start);
    days.set(key, (days.get(key) || new Set()).add(l.id));
  }
  const episodes = [...days.values()].reduce((sum, ids) => sum + ids.size, 0);
  return { days: days.size, perDay: days.size ? episodes / days.size : 0 };
}

const titleCase = (alias) => alias.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export function computeStats({ plays, episodes, year, onlyNew = false, showNames = new Map() }) {
  const isNew = (id) => (episodes.get(id)?.broadcast || "").startsWith(String(year));
  const listens = toListens(plays).filter((l) => !onlyNew || isNew(l.id));
  // Episodes that were started but never played for long enough to count.
  const counted = new Set(listens.map((l) => l.id));
  const sampled = new Set(plays.map((p) => p.id).filter((id) => !counted.has(id) && (!onlyNew || isNew(id)))).size;
  const group = () => {
    const map = new Map();
    return {
      add(key, l, extra) {
        const g = map.get(key) || { key, seconds: 0, listens: 0, ...extra };
        g.seconds += l.seconds; g.listens++;
        map.set(key, g);
        return g;
      },
      list: () => [...map.values()].sort(byTime),
    };
  };

  const shows = group(), eps = group(), genres = group(), moods = group(), places = group(), days = group();
  const months = Array(12).fill(0), hours = Array(24).fill(0);
  const artists = new Map();
  let seconds = 0, newSeconds = 0, datedSeconds = 0, trackCount = 0, oldest = null;

  for (const l of listens) {
    const ep = episodes.get(l.id);
    const start = new Date(l.at);
    seconds += l.seconds;
    months[start.getMonth()] += l.seconds;
    hours[start.getHours()] += l.seconds;
    days.add(dayKey(start), l, { at: l.at });

    const e = eps.add(l.id, l, { name: ep?.name || titleCase(l.alias), image: ep?.image || "", broadcast: ep?.broadcast, show: l.show, alias: l.alias });
    const s = shows.add(l.show, l, { episodes: new Map() });
    s.episodes.set(l.id, e);

    if (!ep) continue;
    datedSeconds += l.seconds;
    if (isNew(l.id)) newSeconds += l.seconds;
    if (ep.broadcast && (!oldest || ep.broadcast < oldest.broadcast)) oldest = e;
    for (const g of new Set(ep.genres)) genres.add(g, l);
    for (const m of new Set(ep.moods)) moods.add(m, l);
    if (ep.place) {
      const p = places.add(ep.place, l, { shows: new Map() });
      const at = p.shows.get(l.show) || { alias: l.show, seconds: 0, listens: 0 };
      at.seconds += l.seconds; at.listens++;
      p.shows.set(l.show, at);
    }
    for (const t of tracksHeard(l, ep)) {
      trackCount++;
      const name = (t.artist || "").trim();
      if (NOT_AN_ARTIST.test(name)) continue;
      const a = artists.get(name.toLowerCase()) || { name, titles: new Set(), episodes: new Set(), shows: new Set() };
      a.titles.add((t.title || "").trim().toLowerCase()); a.episodes.add(l.id); a.shows.add(l.show);
      artists.set(name.toLowerCase(), a);
    }
  }

  // Until the show's own name is loaded, its most common episode title stands in.
  const topShows = shows.list().map((s) => {
    const list = [...s.episodes.values()].sort(byTime);
    const counts = new Map();
    for (const e of list) counts.set(e.name, (counts.get(e.name) || 0) + 1);
    const [common, n] = [...counts].sort((a, b) => b[1] - a[1])[0];
    return {
      alias: s.key, seconds: s.seconds, listens: s.listens, episodes: list.length,
      name: showNames.get(s.key) || (n > 1 || list.length === 1 ? common : titleCase(s.key)),
      image: list.find((e) => e.image)?.image || "",
    };
  });

  const nameOf = new Map(topShows.map((s) => [s.alias, s.name]));
  const topPlaces = places.list().map((p) => {
    const [top] = [...p.shows.values()].sort(byTime);
    return { key: p.key, seconds: p.seconds, listens: p.listens, shows: p.shows.size, topShow: { alias: top.alias, name: nameOf.get(top.alias) } };
  });

  return {
    year, onlyNew, seconds, trackCount, months, hours, oldest,
    listens: listens.length,
    sampled,
    missed: possiblyMissed(plays.filter((p) => counted.has(p.id))),
    timed: seconds > 0,
    days: days.list().length,
    busiestDay: days.list()[0] || null,
    weekdays: weekdayHabit(listens),
    streak: longestStreak(listens.map((l) => new Date(l.at))),
    shows: topShows,
    episodes: eps.list(),
    genres: genres.list(),
    moods: moods.list(),
    places: topPlaces,
    // Ranked by how many episodes they turned up in, so that a special about one
    // artist counts once. One track over and over is mostly a show's theme tune.
    artists: [...artists.values()]
      .map((a) => ({ name: a.name, episodes: a.episodes.size, shows: a.shows.size, tracks: a.titles.size }))
      .filter((a) => a.episodes > 1 && a.tracks > 1)
      .sort((a, b) => b.episodes - a.episodes || b.shows - a.shows || b.tracks - a.tracks),
    newShare: datedSeconds ? newSeconds / datedSeconds : null,
  };
}
