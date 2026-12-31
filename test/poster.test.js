import test from "node:test";
import assert from "node:assert/strict";
import { fitBox, splitName } from "../site/lib/poster.js";

const upTo = (n) => (t) => t.length <= n;

test("long show names are never cut, only split", () => {
  assert.deepEqual(splitName("Guests", upTo(20)), ["Guests"]);
  assert.deepEqual(splitName("The Early Bird Show w/ Maria Somerville", upTo(24)), ["The Early Bird Show", "w/ Maria Somerville"]);
  assert.deepEqual(splitName("Drum Poetry w/ Equinox & Dev/Null", upTo(24)), ["Drum Poetry", "w/ Equinox & Dev/Null"]);
  assert.deepEqual(splitName("Death Is Not The End", upTo(12)), ["Death Is", "Not The End"]);
  assert.equal(splitName("Supercalifragilistic", upTo(10)), null);
});

test("a text fills its box on up to three lines", () => {
  const measure = (t, size) => t.length * size * 0.5;
  assert.deepEqual(fitBox("Ambient", 260, 150, 60, measure), { size: 60, lines: ["Ambient"] });
  const long = fitBox("The Brian Jonestown Massacre", 260, 150, 60, measure);
  assert.deepEqual(long.lines, ["The Brian", "Jonestown", "Massacre"]);
  assert.ok(long.lines.length * long.size <= 150);
  assert.equal(fitBox("Supercalifragilisticexpialidocious", 100, 150, 60, measure).size, 24, "never endless");
});
