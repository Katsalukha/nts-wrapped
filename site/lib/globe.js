// A globe of land dots with a pin for each place. It visits the top places in
// turn, can be dragged, and names any pin you point at.
let world;
export const loadWorld = () => (world ??= fetch("/nts/globe.json").then((r) => {
  if (!r.ok) throw new Error(`The globe answered ${r.status}`);
  return r.json();
}).catch(() => { world = undefined; return null; }));

// "London / Johannesburg" and "Portland, OR" fall back to their first part.
export function locate(places, name) {
  const key = name.trim().toLowerCase(), first = key.split(/\s*[/,]\s*/)[0];
  return (Object.hasOwn(places, key) && places[key]) || (Object.hasOwn(places, first) && places[first]) || null;
}

const RAD = Math.PI / 180;
// Where a point is on a globe turned to lon0, lat0: x right, y up, z towards you.
export function project(lon, lat, lon0, lat0) {
  const a = (lon - lon0) * RAD, b = lat * RAD, c = lat0 * RAD;
  return [Math.cos(b) * Math.sin(a), Math.cos(c) * Math.sin(b) - Math.sin(c) * Math.cos(b) * Math.cos(a), Math.sin(c) * Math.sin(b) + Math.cos(c) * Math.cos(b) * Math.cos(a)];
}
export const shortestTurn = (from, to) => ((((to - from) % 360) + 540) % 360) - 180;

const STAY = 4200; // ms at each place before moving on
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// Which pin a tap means: the one drawn on top there, else the nearest. Tapping the same spot again goes on to
// the next pin there, so that none stays hidden in a crowded city.
export function choosePin(shown, x, y, { reach = 18, chosen = null, seen = [], again = false } = {}) {
  // Big pins come first in the list and are drawn on top; the sort keeps that order.
  const close = shown.map((s) => ({ pin: s.pin, far: Math.max(0, Math.hypot(s.x - x, s.y - y) - s.r), r: s.r }))
    .filter((s) => s.far < reach - Math.min(reach, s.r) || !s.far).sort((a, b) => a.far - b.far).map((s) => s.pin);
  if (!close.length) return null;
  if (!again && close[0] !== chosen) return close[0];
  return close.find((pin) => pin !== chosen && !seen.includes(pin)) ?? close[0];
}

// pins: [{ name, label, at: [lon, lat], size: 0..1, stop: index or null }], biggest first
export function createGlobe({ land, pins, stops, onStop }) {
  const canvas = document.createElement("canvas");
  canvas.className = "globe";
  const g = canvas.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const pinOf = (stop) => pins.find((p) => p.stop === stop);
  const aim = (pin) => ({ lon: pin.at[0], lat: Math.max(-40, Math.min(48, pin.at[1] * 0.7)) });
  let current = 0, touring = true, since = 0, hovered = null, drag = null, tap = null, seen = [];
  let view = aim(pinOf(0) ?? pins[0]), goal = { ...view }, shown = [], frame = 0, last = 0, ink = "#101114";

  function go(stop, byHand = true) {
    if (byHand) { touring = false; hovered = null; }
    current = stop; since = 0;
    const pin = pinOf(stop);
    if (pin) goal = aim(pin);
    onStop(stop);
    wake();
  }

  function draw(now) {
    const box = canvas.clientWidth, ratio = Math.min(devicePixelRatio || 1, 2), px = Math.round(box * ratio);
    if (!px) return;
    if (canvas.width !== px) canvas.width = canvas.height = px;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, box, box);
    const c = box / 2, R = box * 0.47;
    g.fillStyle = "rgb(255 244 228 / .82)";
    g.beginPath(); g.arc(c, c, R, 0, 7); g.fill();

    // Dots nearer to you are bigger. Four sizes, each drawn in one go.
    const rows = [[], [], [], []];
    for (let i = 0; i < land.length; i += 2) {
      const [x, y, z] = project(land[i], land[i + 1], view.lon, view.lat);
      if (z > 0.03) rows[Math.min(3, Math.floor(z * 4))].push(c + x * R, c - y * R);
    }
    g.fillStyle = ink;
    rows.forEach((dots, k) => {
      const r = Math.max(0.5, (R / 440) * (1.3 + k * 0.78));
      g.beginPath();
      for (let i = 0; i < dots.length; i += 2) { g.moveTo(dots[i] + r, dots[i + 1]); g.arc(dots[i], dots[i + 1], r, 0, 7); }
      g.fill();
    });

    shown = [];
    for (const pin of pins) {
      const [x, y, z] = project(...pin.at, view.lon, view.lat);
      if (z > 0.06) shown.push({ pin, x: c + x * R, y: c - y * R, r: (pin.stop == null ? 3.5 : 5) + 8 * pin.size });
    }
    const order = [...shown].reverse();
    for (const s of [...order.filter((x) => x.pin !== hovered), ...order.filter((x) => x.pin === hovered)]) {
      if (s.pin === hovered) s.r += 3;
      if (s.pin.stop === current && !still.matches) {
        const p = (now % 1700) / 1700;
        g.fillStyle = `rgb(16 17 20 / ${0.3 * (1 - p)})`;
        g.beginPath(); g.arc(s.x, s.y, s.r + 18 * p, 0, 7); g.fill();
      }
      g.beginPath(); g.arc(s.x, s.y, s.r, 0, 7);
      g.fillStyle = s.pin.stop == null && s.pin !== hovered ? "#ff5a1f" : "#fff"; g.fill();
      g.lineWidth = s.pin.stop == null && s.pin !== hovered ? 1.5 : 3; g.strokeStyle = ink; g.stroke();
    }

    // Labels: the one you point at, then the current stop, then the other stops where there is room.
    const size = Math.max(13, Math.min(17, box / 34)), h = size + 12, taken = [];
    g.font = `700 ${size}px Archivo, system-ui, sans-serif`;
    g.textBaseline = "middle";
    const rank = (s) => (s.pin === hovered ? 0 : s.pin.stop === current ? 1 : 2 + s.pin.stop);
    for (const s of shown.filter((x) => x.pin.stop != null || x.pin === hovered).sort((a, b) => rank(a) - rank(b))) {
      const w = g.measureText(s.pin.label).width + 20, gap = s.r + 6;
      const spots = { right: [gap, -h / 2], left: [-gap - w, -h / 2], below: [-w / 2, gap], above: [-w / 2, -gap - h] };
      const order = [...new Set([s.pin.side, "right", "left", "below", "above"].filter(Boolean))]; // keep its side while turning
      const fits = order.map((side) => ({ side, x: s.x + spots[side][0], y: s.y + spots[side][1], w, h }))
        .filter((b) => b.x >= 0 && b.x + w <= box && b.y >= 0 && b.y + h <= box);
      const free = fits.find((b) => !taken.some((t) => hit(b, t)) && !shown.some((o) => o !== s && o.pin.stop != null && hit(b, { x: o.x - o.r, y: o.y - o.r, w: 2 * o.r, h: 2 * o.r })));
      const spot = free || (rank(s) < 2 && fits.find((b) => !taken.some((t) => hit(b, t))));
      if (!spot) continue;
      s.pin.side = spot.side;
      taken.push(spot);
      g.fillStyle = ink;
      g.beginPath(); g.roundRect(spot.x, spot.y, w, h, h / 2); g.fill();
      g.fillStyle = "#fff";
      g.fillText(s.pin.label, spot.x + 10, spot.y + h / 2 + 1);
    }
  }

  function tick(now) {
    frame = 0;
    if (!canvas.isConnected) return;
    const step = Math.min(64, now - last || 16);
    const left = [shortestTurn(view.lon, goal.lon), goal.lat - view.lat];
    const moving = Math.hypot(...left) > 0.05;
    if (!moving && !still.matches && now - last < 30) return wake(); // only the pulse: 30 pictures a second will do
    last = now;
    if (still.matches) view = { ...goal };
    else if (moving && !drag) {
      const k = 1 - Math.exp(-step / 420);
      view = { lon: view.lon + left[0] * k, lat: view.lat + left[1] * k };
    }
    draw(now);
    if (still.matches) return;
    if (touring && stops > 1 && !hovered && (since += step) > STAY) go((current + 1) % stops, false);
    wake();
  }
  let visible = false;
  function wake() { if (visible && !frame) frame = requestAnimationFrame(tick); }
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = 0; wake(); }).observe(canvas);
  new ResizeObserver(wake).observe(canvas);
  document.fonts?.ready.then(wake);

  const near = (e, more) => {
    const b = canvas.getBoundingClientRect();
    return choosePin(shown, e.clientX - b.left, e.clientY - b.top, { reach: e.pointerType === "mouse" ? 18 : 26, ...more });
  };
  canvas.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX, y: e.clientY, view: { ...view }, moved: false };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > (e.pointerType === "mouse" ? 5 : 10)) { drag.moved = true; touring = false; tap = null; }
      if (!drag.moved) return;
      const turn = 130 / canvas.clientWidth;
      view = { lon: drag.view.lon - dx * turn, lat: Math.max(-70, Math.min(70, drag.view.lat + dy * turn)) };
      goal = { ...view };
    } else hovered = near(e);
    canvas.style.cursor = drag ? "grabbing" : hovered ? "pointer" : "grab";
    wake();
  });
  canvas.addEventListener("pointerup", (e) => {
    const tapped = drag && !drag.moved;
    drag = null;
    if (tapped) {
      const again = tap && Math.hypot(tap.x - e.clientX, tap.y - e.clientY) < 14;
      const pin = near(e, { chosen: hovered, seen, again });
      seen = again && !seen.includes(pin) ? [...seen, pin] : [pin];
      tap = { x: e.clientX, y: e.clientY };
      if (pin?.stop != null) go(pin.stop);
      else if (pin) touring = false;
      hovered = pin;
    }
    wake();
  });
  canvas.addEventListener("pointercancel", () => { drag = null; });
  // A finger "leaves" the moment it is lifted; what it tapped stays named.
  canvas.addEventListener("pointerleave", (e) => { if (!drag && e.pointerType === "mouse") { hovered = null; wake(); } });
  return { canvas, go };
}
