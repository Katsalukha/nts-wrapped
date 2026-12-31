// The covers of the shows someone played, melted into slow liquid behind each
// scene. One WebGL canvas draws them all and copies the picture into the scenes
// on screen. Without WebGL the scenes keep their flat colour; with reduced
// motion they get a still picture.

// Colours from the calm ground to the hottest spot. Every step, and every mix
// of neighbours, keeps the scene's text readable (see test/backdrop.test.js).
export const RAMPS = {
  cobalt: ["#2340ff", "#4a22e8", "#8a12c4", "#c4007c", "#d1262c"],
  ink: ["#101114", "#7d1030", "#0a6b3c", "#2340ff", "#8240e8"],
  yellow: ["#ffe04a", "#ffae3b", "#ff8a78", "#ffb0d0", "#fff6e8"],
  pink: ["#ffb0d0", "#ff8a6b", "#ffc53d", "#fff0a0", "#a9ecd0"],
  mint: ["#a9ecd0", "#5fdcae", "#74c6ff", "#c0b0ff", "#fff0fa"],
  orange: ["#ff7a1a", "#ff6673", "#ff9fd2", "#ffd84a", "#fffbe0"],
  stone: ["#e4e6ea", "#b9c6ff", "#9fa8ff", "#ffb6d6", "#fff3c4"],
};
// Less heat where the next colour is a strong one: the scene keeps its own colour, and long lists stay easy to scan.
const HEAT = { pink: 0.36, orange: 0.42 };

const STRENGTH = 0.3; // 0 is almost still water, 1 is wild
const GRID = 128; // a melted cover needs no more detail than this

const VERTEX = "attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }";
const FRAGMENT = `
precision highp float;
uniform vec2 size, mouse; uniform float time, seed, heat, fade; uniform vec3 ramp[5]; uniform sampler2D cover;
const float strength = ${STRENGTH.toFixed(2)};
// Only waves, no random grid: graphics cards round differently, and a grid then shows as hard edges.
float wave(vec2 p) { return (sin(p.x * 1.7 + 1.3 * sin(p.y * 1.1)) + sin(p.y * 1.9 + 1.7 * sin(p.x * .8 + 2.)) + sin((p.x + p.y) * 1.2 + .6)) / 6. + .5; }
void main() {
  // The short side runs from -1 to 1, so phones and wide screens get shapes of the same size.
  vec2 p = (2. * gl_FragCoord.xy - size) / min(size.x, size.y), edge = size / min(size.x, size.y), m = mouse * edge;
  float t = time;
  vec2 q = p * 1.1 + seed;
  vec2 melt = vec2(wave(q + t * .12), wave(q.yx * 1.2 + 4. - t * .10)) - .5;
  melt += .55 * (vec2(wave(q * 2.3 + melt * 3. + t * .09), wave(q.yx * 2.1 + melt.yx * 3. - t * .13)) - .5);
  vec2 at = p / max(edge.x, edge.y) * .5 + .5 + melt * .42 * strength;
  at += exp(-dot(p - m, p - m) * 1.6) * .12 * vec2(sin(t + p.y * 4.), cos(t * .9 + p.x * 4.)); // the pointer stirs
  // Past its edges the cover is mirrored. Until it has loaded, waves stand in for it.
  float light = mix(wave(at * 3.4 + seed), texture2D(cover, abs(mod(at + 1., 2.) - 1.)).r, fade);
  float h = mix(light * .55, .5 + .5 * sin(light * (7. + 9. * strength) - t * .35 + seed), .72) * (.55 + .35 * strength);
  h = clamp(h, 0., 1.) * heat * 4.;
  vec3 c = mix(ramp[0], ramp[1], smoothstep(0., 1., h));
  c = mix(c, ramp[2], smoothstep(1., 2., h));
  c = mix(c, ramp[3], smoothstep(2., 3., h));
  c = mix(c, ramp[4], smoothstep(3., 4., h));
  gl_FragColor = vec4(c, 1.);
}`;

// A cover as soft light and dark, GRID by GRID: blurred until no face or word is
// left, then stretched to the full range. Null if the picture is one flat tone.
export function soften(pixels, n = GRID) {
  let light = Float32Array.from({ length: n * n }, (_, i) => pixels[i * 4] * 0.299 + pixels[i * 4 + 1] * 0.587 + pixels[i * 4 + 2] * 0.114);
  const reach = Math.round(n / 13), sigma = n / 39;
  const weights = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * sigma ** 2)));
  const sum = weights.reduce((a, b) => a + b);
  for (const [along, across] of [[1, n], [n, 1]]) {
    const out = new Float32Array(n * n);
    for (let row = 0; row < n; row++) for (let i = 0; i < n; i++) {
      let v = 0;
      for (let k = -reach; k <= reach; k++) v += light[row * across + Math.min(n - 1, Math.max(0, i + k)) * along] * weights[k + reach];
      out[row * across + i * along] = v / sum;
    }
    light = out;
  }
  const sorted = light.slice().sort();
  const low = sorted[Math.floor(n * n * 0.01)], high = sorted[Math.floor(n * n * 0.99)];
  if (high - low < 4) return null;
  return Uint8Array.from(light, (v) => Math.min(255, Math.max(0, ((v - low) / (high - low)) * 255)));
}

async function readCover(src) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  // Its own small size: the page's covers are cached without the permission to read them.
  image.src = src.replace(/^https:\/\/media\d*\.ntslive\.co\.uk\/resize\/\d+x\d+\//, "https://media2.ntslive.co.uk/resize/200x200/");
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = GRID;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  pen.translate(0, GRID); pen.scale(1, -1); // WebGL counts rows from the bottom
  pen.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, GRID, GRID);
  return soften(pen.getImageData(0, 0, GRID, GRID).data);
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

function createPainter() {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", { antialias: false, depth: false, alpha: false });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const at = (name) => gl.getUniformLocation(program, name);
  const u = { size: at("size"), time: at("time"), seed: at("seed"), heat: at("heat"), ramp: at("ramp"), mouse: at("mouse"), fade: at("fade") };

  const upload = (light, width) => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, width, width, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, light);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    for (const size of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, size, gl.LINEAR);
    return texture;
  };
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const blank = upload(new Uint8Array(1), 1);
  const covers = new Map(); // address of a cover -> its texture, or null if it cannot be used
  const load = async (src) => {
    if (!covers.has(src)) covers.set(src, readCover(src).then((light) => light && upload(light, GRID)).catch(() => null));
    return covers.get(src);
  };

  const draw = (target, look, time, mouse, width = target.clientWidth, height = target.clientHeight) => {
    if (gl.isContextLost()) return;
    // The shapes are soft, so a smaller picture stretched to the scene looks the same and costs less.
    const scale = Math.min(0.7, 900 / Math.max(width, height, 1));
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    if (target.width !== w || target.height !== h) { target.width = w; target.height = h; }
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.uniform2f(u.size, w, h);
    gl.uniform1f(u.time, time);
    gl.uniform1f(u.seed, look.seed);
    gl.uniform2f(u.mouse, mouse[0], mouse[1]);
    gl.uniform1f(u.fade, look.fade);
    gl.bindTexture(gl.TEXTURE_2D, look.cover || blank);
    gl.uniform1f(u.heat, look.heat);
    gl.uniform3fv(u.ramp, look.ramp);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    target.getContext("2d").drawImage(canvas, 0, 0);
  };
  return { draw, load };
}

let painter;
let stop = () => {};
const getPainter = () => (painter === undefined ? (painter = createPainter()) : painter);

const lookOf = (name, seed) => ({ ramp: new Float32Array(RAMPS[name].flatMap(rgb)), heat: HEAT[name] ?? 1, seed, cover: null, fade: 0 });

// One still picture of the liquid, for drawing into another canvas. Null without WebGL.
export async function stillLiquid(name, src, width, height, seed) {
  if (!getPainter()) return null;
  const look = lookOf(name, seed);
  look.cover = src ? await painter.load(src) : null;
  look.fade = look.cover ? 1 : 0;
  const target = document.createElement("canvas");
  painter.draw(target, look, 20, [0, 0], width, height);
  return target.width > 1 ? target : null;
}

let slow = 0; // pictures in a row that took too long; at 20 the motion ends for this visit

// Call again whenever the page's scenes are replaced. A scene with a big cover of
// its own gets that one; the others take turns through all covers on the page.
export function paintBackdrops(scenes) {
  stop();
  if (!getPainter()) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const visible = new Map();
  let frame = 0, last = 0;

  const address = (img) => img.getAttribute("src");
  const all = [...new Set([...scenes].flatMap((s) => [...s.querySelectorAll(".cover[src]")].map(address)))];

  const looks = new Map([...scenes].map((scene, i) => {
    const name = Object.keys(RAMPS).find((k) => scene.classList.contains(k)) || "stone";
    const canvas = document.createElement("canvas");
    canvas.className = "backdrop";
    canvas.setAttribute("aria-hidden", "true");
    scene.append(canvas);
    const own = scene.querySelector(".split .cover[src]");
    const src = own ? address(own) : all[i % (all.length || 1)];
    return [scene, { canvas, src, look: lookOf(name, 1.3 + i * 2.17) }];
  }));
  const moving = () => !still.matches && slow < 20;
  let time = 20;
  let mouse = [0, 0], aim = [0, 0];
  const paint = (now) => {
    if (moving()) time = 20 + now / 1000;
    mouse = mouse.map((v, i) => v + (aim[i] - v) * 0.06);
    const began = performance.now();
    for (const { canvas, look } of visible.values()) {
      if (look.cover) look.fade = moving() ? Math.min(1, look.fade + 0.025) : 1;
      painter.draw(canvas, look, time, mouse);
    }
    if (moving()) slow = performance.now() - began > 25 ? slow + 1 : 0;
  };
  const tick = (now) => {
    frame = 0;
    if (now - last > 30) { last = now; paint(now); } // about 30 pictures a second is plenty for something this slow
    if (visible.size && moving()) frame = requestAnimationFrame(tick);
  };
  const wake = () => { if (!frame) frame = requestAnimationFrame(tick); };
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const item = looks.get(e.target);
      if (e.isIntersecting) visible.set(e.target, item); else visible.delete(e.target);
      if (e.isIntersecting && item.src) {
        painter.load(item.src).then((cover) => { item.look.cover = cover; last = 0; wake(); });
        item.src = null;
      }
    }
    last = 0;
    wake();
  }, { rootMargin: "80px" });
  const resized = new ResizeObserver(() => { last = 0; wake(); });
  for (const scene of looks.keys()) { seen.observe(scene); resized.observe(scene); }
  still.addEventListener("change", wake);
  const stir = (e) => { if (e.pointerType === "mouse") aim = [(e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2]; };
  addEventListener("pointermove", stir, { passive: true });
  stop = () => { cancelAnimationFrame(frame); seen.disconnect(); resized.disconnect(); still.removeEventListener("change", wake); removeEventListener("pointermove", stir); };
}
