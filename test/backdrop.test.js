import test from "node:test";
import assert from "node:assert/strict";
import { RAMPS, soften } from "../site/lib/backdrop.js";

const parse = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const light = (c) => c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("text stays readable on every colour a backdrop can show", () => {
  for (const [name, ramp] of Object.entries(RAMPS)) {
    const text = parse(["cobalt", "ink"].includes(name) ? "#ffffff" : "#101114");
    const stops = ramp.map(parse);
    let worst = Infinity;
    for (let i = 0; i < stops.length - 1; i++) for (let k = 0; k <= 20; k++) {
      worst = Math.min(worst, contrast(text, stops[i].map((v, j) => v + (stops[i + 1][j] - v) * (k / 20))));
    }
    assert.ok(worst >= 4.5, `${name}: ${worst.toFixed(2)}`);
  }
});

test("covers melt into soft shapes that use the full range", () => {
  const n = 128, pixels = new Uint8ClampedArray(n * n * 4);
  // Fine stripes, like lettering or a face, on a picture that is dark on the left and light on the right.
  for (let i = 0; i < n * n; i++) pixels.fill((i % n < n / 2 ? 60 : 140) + (Math.floor(i / n) % 4 < 2 ? 40 : 0), i * 4, i * 4 + 3);
  const soft = soften(pixels, n);
  const at = (x, y) => soft[y * n + x];
  assert.ok(at(10, 64) < 20 && at(118, 64) > 235);
  for (let y = 20; y < 100; y++) assert.ok(Math.abs(at(30, y) - at(30, y + 1)) < 6, "stripes are gone");
  for (let x = 0; x < n - 1; x++) assert.ok(Math.abs(at(x, 64) - at(x + 1, 64)) < 40, "no hard edge is left");
});

test("a cover in one flat tone is not used", () => {
  assert.equal(soften(new Uint8ClampedArray(128 * 128 * 4).fill(90)), null);
});
