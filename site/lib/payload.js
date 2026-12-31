// Reads the play list that collector.js puts in the URL fragment. Anyone can
// craft such a link, so every value is checked before it is used.
const isAlias = (x) => typeof x === "string" && /^[a-z0-9][a-z0-9._-]*$/i.test(x);
const MAX_BYTES = 20_000_000;

export async function decodePayload(fragment) {
  const m = /^#?([jz])=([\w+/=-]+)$/.exec(fragment);
  if (!m) return null;
  let bytes = Uint8Array.from(atob(m[2].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  if (m[1] === "z") {
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) throw new Error("That link holds too much data");
      chunks.push(value);
    }
    bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
  }
  return parsePayload(JSON.parse(new TextDecoder().decode(bytes)));
}

const num = (x) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);

export function parsePayload(raw) {
  if (raw?.v === 2 && Number.isInteger(raw.year) && Array.isArray(raw.plays)) {
    const plays = [];
    for (const [show, alias, at, seconds, position, length] of raw.plays) {
      if (!isAlias(show) || !isAlias(alias) || !num(at)) continue;
      plays.push({ id: `${show}/${alias}`, show, alias, at: Math.round(at) * 1000, seconds: num(seconds), position: num(position), length: num(length) });
    }
    return { year: raw.year, plays };
  }
  // The format of the first bookmarks and of example.json.
  if (raw?.v !== 1 || !Number.isInteger(raw.year) || ![raw.shows, raw.episodes, raw.plays].every(Array.isArray)) {
    throw new Error("That link does not hold a list of NTS plays");
  }
  const episodes = raw.episodes.map(([s, alias]) => {
    const show = raw.shows[s];
    return isAlias(show) && isAlias(alias) ? { id: `${show}/${alias}`, show, alias } : null;
  });
  const plays = [];
  for (const [e, at, seconds, position, length] of raw.plays) {
    if (!episodes[e] || !num(at)) continue;
    plays.push({ ...episodes[e], at: at * 1000, seconds: num(seconds), position: num(position), length: num(length) });
  }
  return { year: raw.year, plays };
}
