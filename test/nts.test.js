import test from "node:test";
import assert from "node:assert/strict";
import { loadEpisodes } from "../site/lib/nts.js";

const refs = (n) => Array.from({ length: n }, (_, i) => ({ id: `s/e${i}`, show: "s", alias: `e${i}` }));
const reply = (status, headers = {}) => ({ ok: status === 200, status, headers: new Headers(headers), json: async () => ({ name: "E", results: [] }) });

test("asks NTS for a few things at a time", async () => {
  let now = 0, most = 0;
  globalThis.fetch = async () => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 2)); now--; return reply(200); };
  const { episodes, failed } = await loadEpisodes(refs(40));
  assert.equal(episodes.size, 40);
  assert.equal(failed, 0);
  assert.ok(most <= 12, `${most} at once`);
});

test("takes one break when NTS is busy, says so, then finishes", async () => {
  let busyAt = 0, during = 0;
  const pauses = [];
  globalThis.fetch = async () => {
    if (!busyAt || Date.now() - busyAt < 20) { busyAt ||= Date.now(); return reply(429, { "retry-after": "0.5" }); }
    if (Date.now() - busyAt < 450) during++;
    return reply(200);
  };
  const { episodes, failed } = await loadEpisodes(refs(12), undefined, (until) => pauses.push(until));
  assert.equal(during, 0, "asked again during the break");
  assert.equal(pauses.length, 1);
  assert.ok(pauses[0] > busyAt);
  assert.equal(episodes.size, 12);
  assert.equal(failed, 0);
});

test("gives up when NTS stays busy", async () => {
  let asked = 0;
  globalThis.fetch = async () => { asked++; return reply(503, { "retry-after": "0.02" }); };
  const { episodes, failed } = await loadEpisodes(refs(300));
  assert.equal(episodes.size, 0);
  assert.equal(failed, 300);
  assert.ok(asked <= 60, `${asked} requests`);
});

test("one broken episode does not stop the rest", async () => {
  const pauses = [];
  globalThis.fetch = async (url) => reply(url.endsWith("/e3") ? 500 : 200);
  const { episodes, failed } = await loadEpisodes(refs(12), undefined, (until) => pauses.push(until));
  assert.equal(episodes.size, 11);
  assert.equal(failed, 1);
  assert.equal(pauses.length, 0);
});

test("a tracklist that failed is asked for again next time", async () => {
  const kept = new Map();
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
  globalThis.fetch = async (url) => reply(url.endsWith("/tracklist") ? 500 : 200);
  const first = await loadEpisodes(refs(1));
  assert.equal(first.episodes.size, 1);
  assert.equal(first.failed, 1);
  globalThis.fetch = async () => ({ ...reply(200), json: async () => ({ name: "E", results: [{ artist: "A", title: "T" }] }) });
  const second = await loadEpisodes(refs(1));
  assert.equal(second.episodes.get("s/e0").tracks.length, 1);
  assert.equal(second.failed, 0);
  delete globalThis.localStorage;
});
