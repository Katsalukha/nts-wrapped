import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { decodePayload, parsePayload } from "../site/lib/payload.js";

const raw = { v: 1, year: 2026, shows: ["moxie"], episodes: [[0, "moxie-1"]], plays: [[0, 1770000000, 60, 60, 3600]] };
const expected = { year: 2026, plays: [{ id: "moxie/moxie-1", show: "moxie", alias: "moxie-1", at: 1770000000000, seconds: 60, position: 60, length: 3600 }] };

test("reads both plain and compressed links", async () => {
  const json = JSON.stringify(raw);
  assert.deepEqual(await decodePayload(`#j=${Buffer.from(json).toString("base64url")}`), expected);
  assert.deepEqual(await decodePayload(`#z=${gzipSync(json).toString("base64url")}`), expected);
  assert.equal(await decodePayload("#connect"), null);
});

test("reads the list as the bookmark sends it", async () => {
  const sent = JSON.stringify({ v: 2, year: 2026, plays: [["moxie", "moxie-1", 1770000000.4, 60, 60, 3600]] });
  assert.deepEqual(await decodePayload(`#z=${gzipSync(sent).toString("base64")}`), expected);
  const odd = { v: 2, year: 2026, plays: [["../../evil", "x", 1770000000, 60, 60, 60], ["moxie", null, 1770000000, 60, 60, 60], ["moxie", "moxie-1", 1770000000, null, null, null]] };
  assert.deepEqual(parsePayload(odd).plays.map((p) => [p.id, p.seconds]), [["moxie/moxie-1", null]]);
});

test("drops aliases that could change the address NTS is asked for", () => {
  const bad = { ...raw, shows: ["../../evil"] };
  assert.equal(parsePayload(bad).plays.length, 0);
  assert.throws(() => parsePayload({ v: 2 }));
});
