import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { locate, project, shortestTurn } from "../site/lib/globe.js";

const { places, land } = JSON.parse(await readFile(new URL("../site/globe.json", import.meta.url), "utf8"));

test("places are found by name, whatever the case, or by their first part", () => {
  assert.deepEqual(locate(places, "London"), locate(places, "LONDON "));
  assert.deepEqual(locate(places, "London / Johannesburg"), places.london);
  assert.deepEqual(locate(places, "Portland, OR"), places["portland, or"]);
  assert.equal(locate(places, "Arrakis"), null);
  assert.equal(locate(places, "constructor"), null);
});

test("well-known places are where they should be", () => {
  const near = { galway: [-9, 53.3], "los angeles": [-118.2, 34], "new york": [-74, 40.7], seville: [-6, 37.4], venezuela: [-66, 8], naarm: [145, -37.8], antwerp: [4.4, 51.2], lima: [-77, -12], tokyo: [139.7, 35.7], "são paulo": [-46.6, -23.5] };
  for (const [name, [lon, lat]] of Object.entries(near)) assert.ok(Math.hypot(places[name][0] - lon, places[name][1] - lat) < 1.5, name);
  for (const [lon, lat] of Object.values(places)) assert.ok(Math.abs(lon) <= 180 && Math.abs(lat) <= 90);
  assert.equal(land.length % 2, 0);
});

test("the globe turns the short way and faces the place it is turned to", () => {
  assert.equal(shortestTurn(170, -170), 20);
  assert.equal(shortestTurn(-118, 0), 118);
  const [x, y, z] = project(10, 40, 10, 40);
  assert.ok(Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9 && z > 0.999);
  assert.ok(project(-170, -40, 10, 40)[2] < -0.999);
});

test("a tap finds small pins, and tapping again finds the ones behind", async () => {
  const { choosePin } = await import("../site/lib/globe.js");
  const [big, small, other] = [{ name: "London" }, { name: "Bristol" }, { name: "Paris" }];
  const shown = [{ pin: big, x: 100, y: 100, r: 13 }, { pin: small, x: 90, y: 102, r: 4 }, { pin: other, x: 108, y: 116, r: 4 }];
  assert.equal(choosePin(shown, 90, 102), big, "the pin on top wins");
  assert.equal(choosePin(shown, 109, 117), other, "a small pin next to a big one can be hit");
  assert.equal(choosePin(shown, 300, 300), null);
  const seen = [];
  let chosen = null;
  for (let i = 0; i < 3; i++) { chosen = choosePin(shown, 97, 105, { reach: 26, chosen, seen, again: i > 0 }); seen.push(chosen); }
  assert.deepEqual(new Set(seen), new Set([big, small, other]));
});
