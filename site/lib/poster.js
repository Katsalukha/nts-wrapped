// The picture to share: the page's own screens as a grid of tiles, with the same
// liquid, covers and globe.
import { RAMPS, stillLiquid } from "./backdrop.js";
import { locate, project } from "./globe.js";

const W = 1080, H = 1350, EDGE = 32, GAP = 18, ROUND = 34, IN = 38;
const INK = "#101114";

// Safari's canvas cannot make letters narrow, but it does honour the width that
// a font is registered with. So each width gets a name of its own.
const WIDTHS = { normal: ["Archivo"], condensed: ["Archivo Narrow Poster", "75%"], "extra-condensed": ["Archivo Slim Poster", "62%"] };
let fonts;
const loadFonts = () => (fonts ??= Promise.all([
  document.fonts.load("500 40px Archivo"),
  ...Object.values(WIDTHS).filter(([, stretch]) => stretch).flatMap(([name, stretch]) => [["archivo", "U+0-FF, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+2000-206F, U+20AC, U+2122"], ["archivo-ext", "U+100-2BA, U+1E00-1E9F, U+1EF2-1EFF"]]
    .map(([file, unicodeRange]) => {
      const font = new FontFace(name, `url(/nts/fonts/${file}.woff2)`, { weight: "100 900", stretch, unicodeRange });
      document.fonts.add(font);
      return font.load().catch(() => {});
    })),
]));

// A name on one line if it fits, else on two: before "w/" if possible, else at
// the most even break. Null if it needs more room.
export function splitName(name, fits) {
  if (fits(name)) return [name];
  const words = name.split(/\s+/);
  const breaks = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]).filter((l) => l.every(fits));
  const uneven = ([a, b]) => Math.abs(a.length - b.length);
  return breaks.find(([, b]) => /^w\/ ?/.test(b)) ?? breaks.sort((a, b) => uneven(a) - uneven(b))[0] ?? null;
}

// The biggest size at which a text fits a box on at most three lines.
export function fitBox(text, width, height, most, measure) {
  const words = text.split(/\s+/);
  for (let size = most; ; size -= 2) {
    const lines = [];
    for (const word of words) {
      const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
      if (lines.length && measure(longer, size) <= width) lines[lines.length - 1] = longer; else lines.push(word);
    }
    const fits = lines.length <= 3 && lines.length * size <= height && lines.every((l) => measure(l, size) <= width);
    if (fits || size <= 24) return { size, lines: lines.slice(0, 3) };
  }
}

// A cover the page may draw. It has a size of its own, because the page's covers
// are cached without that permission. A slow or missing one is left out.
const loadCover = (src, px) => (!src ? null : Promise.race([
  (async () => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.src = src.replace(/^https:\/\/media\d*\.ntslive\.co\.uk\/resize\/\d+x\d+\//, `https://media2.ntslive.co.uk/resize/${px}x${px}/`);
    await image.decode();
    return image;
  })().catch(() => null),
  new Promise((done) => setTimeout(done, 8000, null)),
]));

// shows: [{ name, image }], place: { name, others }, world: the globe's data or null
export async function drawPoster({ year, hours, episodes, onlyNew, example, shows, genre, artist, place, world }) {
  const top = shows.slice(0, 5);
  const liquid = (color, i, w, h, seed) => stillLiquid(color, top[i % top.length]?.image, w, h, seed).catch(() => null);
  const small = [genre && { label: "Top genre", text: genre, color: "mint" }, artist && { label: "Top artist", text: artist, color: "pink" },
    place && { label: "Top place", text: place.name, color: "orange", place }].filter(Boolean);
  const [photo, thumbs] = await Promise.all([loadCover(top[0]?.image, 900), Promise.all(top.map((s) => loadCover(s.image, 180))), loadFonts()]);

  const full = W - 2 * EDGE, first = 456, last = small.length ? 262 : 0, foot = 50;
  const middle = H - EDGE - first - GAP - (last && last + GAP) - foot;
  const left = photo ? 634 : full, third = (full - GAP * (small.length - 1)) / (small.length || 1);
  const [blue, yellow, ...rest] = await Promise.all([liquid("cobalt", 0, left, first, 1.3), liquid("yellow", 0, full, middle, 3.5),
    ...small.map((t, i) => liquid(t.color, i + 1, third, last, 5.6 + i * 2.2))]);

  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const c = canvas.getContext("2d");
  c.imageSmoothingQuality = "high";
  const pen = (size, { weight = 800, stretch = "condensed" } = {}) => { c.font = `${weight} ${size}px "${WIDTHS[stretch][0]}", Archivo, sans-serif`; };
  const measure = (t, size) => { pen(size); return c.measureText(t).width; };
  // Text that is too long gets smaller, and is only cut if that is not enough.
  const text = (s, x, y, size, { max = Infinity, ...look } = {}) => {
    pen(size, look);
    pen(Math.max(size * 0.6, size * Math.min(1, max / c.measureText(s).width)), look);
    let t = s;
    while (t.length > 1 && c.measureText(t).width > max) t = `${t.replace(/…$/, "").slice(0, -1).trimEnd()}…`;
    c.fillText(t, x, y);
  };
  // A rounded tile filled with a picture, cut to fit, or with a flat colour.
  const tile = (x, y, w, h, picture, flat, inside, round = ROUND) => {
    c.save();
    c.beginPath(); c.roundRect(x, y, w, h, round); c.clip();
    c.fillStyle = flat; c.fillRect(x, y, w, h);
    if (picture) {
      const pw = picture.naturalWidth || picture.width, ph = picture.naturalHeight || picture.height, k = Math.max(w / pw, h / ph);
      c.drawImage(picture, x + (w - pw * k) / 2, y + (h - ph * k) / 2, pw * k, ph * k);
    }
    inside?.(x, y);
    c.restore();
  };

  c.fillStyle = INK; c.fillRect(0, 0, W, H);

  tile(EDGE, EDGE, left, first, blue, RAMPS.cobalt[0], (x, y) => {
    const wide = left - 2 * IN;
    c.fillStyle = "#fff";
    text(`My ${year} on NTS`, x + IN, y + 80, 54, { max: wide });
    const look = { weight: 900, stretch: "extra-condensed" };
    pen(350, look);
    const size = Math.min(350, (350 * wide) / c.measureText(hours.value).width);
    text(hours.value, x + IN - size * 0.02, y + (/[,.]/.test(hours.value) ? 214 : 238) + size * 0.36, size, look); // room for a comma
    text(`${hours.unit}, ${episodes}`, x + IN, y + first - 36, 34, { weight: 600, stretch: "normal", max: wide });
  });
  if (photo) tile(EDGE + left + GAP, EDGE, full - left - GAP, first, photo, INK);

  const rowTop = EDGE + first + GAP;
  tile(EDGE, rowTop, full, middle, yellow, RAMPS.yellow[0], (x, y) => {
    // All names in one size: the biggest at which every one fits in full.
    const row = Math.min(118, (middle - 2 * (IN - 8)) / top.length), art = row - 14, start = y + (middle - row * top.length) / 2;
    const at = x + IN + 48 + art + 24, wide = x + full - IN - at;
    let type = Math.min(62, Math.round(row * 0.56)), lines;
    for (; type > 24; type--) {
      lines = top.map((s) => splitName(s.name, (t) => measure(t, type) <= wide));
      if (lines.every((l) => l && l.length * type <= row - 6)) break;
    }
    top.forEach((s, i) => {
      const middleOf = start + row * (i + 0.5), name = lines[i] ?? [s.name];
      c.fillStyle = INK;
      text(String(i + 1), x + IN, middleOf + type * 0.35, type);
      tile(x + IN + 48, middleOf - art / 2, art, art, thumbs[i], "rgb(16 17 20 / .14)", null, 12);
      c.fillStyle = INK;
      name.forEach((t, k) => text(t, at, middleOf + type * (0.35 + k - (name.length - 1) / 2), type, { max: wide }));
    });
  });

  small.forEach((t, i) => tile(EDGE + i * (third + GAP), rowTop + middle + GAP, third, last, rest[i], RAMPS[t.color][0], (x, y) => {
    if (t.place && world) drawGlobe(c, world, [t.place.name], x + third - 42, y + last - 22, 98);
    c.fillStyle = INK;
    text(t.label, x + 30, y + 52, 26, { weight: 600, stretch: "normal", max: third - 60 });
    const box = fitBox(t.text, third - 60, t.place ? 66 : last - 110, 62, measure);
    box.lines.forEach((l, k) => text(l, x + 30, y + 78 + box.size * (k + 0.82), box.size, { max: third - 60 }));
    if (t.place?.others) text(t.place.others, x + 30, y + 78 + box.size * box.lines.length + 38, 26, { weight: 600, stretch: "normal", max: third - 60 });
  }));

  c.fillStyle = "#c9ccd3";
  const note = example ? "Example data, not a real listener" : onlyNew ? `Only episodes released in ${year}` : "Archive listening only";
  text(`${note}. Unofficial, not made by NTS.`, EDGE + 6, H - 17, 22, { weight: 500, stretch: "normal", max: full - 12 });
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

// The globe, turned to the first of the named places, with a pin at each.
export function drawGlobe(c, { land, places }, names, x, y, r, dot = 1) {
  const pins = names.map((name) => locate(places, name)).filter(Boolean);
  if (!pins.length) return;
  const lat = Math.max(-40, Math.min(48, pins[0][1] * 0.7)), lon = pins[0][0] + 12;
  c.fillStyle = "rgb(255 244 228 / .82)";
  c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  c.fillStyle = INK;
  c.beginPath();
  for (let i = 0; i < land.length; i += 2) {
    const [px, py, z] = project(land[i], land[i + 1], lon, lat);
    if (z < 0.03) continue;
    const size = (0.5 + z * 0.75) * dot;
    c.moveTo(x + px * r + size, y - py * r); c.arc(x + px * r, y - py * r, size, 0, 7);
  }
  c.fill();
  c.lineWidth = 4; c.strokeStyle = INK;
  pins.map((pin, i) => [...project(...pin, lon, lat), i]).filter(([, , z]) => z > 0.06).reverse().forEach(([px, py, , i]) => {
    c.beginPath(); c.arc(x + px * r, y - py * r, i ? 7 * dot : 10 * dot, 0, 7);
    c.fillStyle = i ? "#ff5a1f" : "#fff"; c.fill(); c.stroke();
  });
}
