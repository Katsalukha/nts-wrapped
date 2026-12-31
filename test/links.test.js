import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createReports, MAX_BYTES } from "../reports.js";
import { lock, unfold, unlock } from "../site/lib/link.js";
import { parseReport, toReport } from "../site/lib/report.js";
import { computeStats } from "../site/lib/stats.js";

const at = Date.UTC(2026, 4, 5, 12);
const plays = Array.from({ length: 30 }, (_, i) => ({ id: `s${i % 6}/e${i % 20}`, show: `s${i % 6}`, alias: `e${i % 20}`, at: at + i * 50 * 3600_000, seconds: 3000, position: 3000, length: 3600 }));
const episodes = new Map(plays.map((p, i) => [p.id, { name: `Episode ${p.alias}`, broadcast: "2026-01-02T10:00:00+00:00", place: `Place ${i % 7}`, genres: ["Ambient"], moods: ["Calm"], image: "https://media.ntslive.co.uk/resize/400x400/a-b_1.jpeg", tracks: [{ artist: "Harold Budd", title: `T${i}`, at: 10, length: 60 }] }]));
const report = toReport(computeStats({ plays, episodes, year: 2026 }));
const plain = (x) => JSON.parse(JSON.stringify(x));
const CODE = "k7Qm2xPz9RtLw4Vb", WORD = "aaaaaaaaaaaaaaaa";
const folder = () => mkdtempSync(join(tmpdir(), "nts-reports-"));

test("a report comes back the same, and holds no list of plays", async () => {
  assert.deepEqual(parseReport(plain(report)), plain(report));
  assert.ok(!JSON.stringify(report).includes(String(at)) && !JSON.stringify(report).includes(String(at / 1000)));
  const { key } = await unfold(CODE);
  assert.deepEqual(await unlock(await lock(report, key), key), plain(report));
});

test("only the right code opens a locked report", async () => {
  const [mine, other] = [await unfold(CODE), await unfold("k7Qm2xPz9RtLw4Vc")];
  const sealed = await lock(report, mine.key);
  assert.notEqual(mine.path, other.path);
  assert.ok(!mine.path.includes(CODE));
  assert.ok(!Buffer.from(sealed).toString("latin1").includes("Harold"));
  await assert.rejects(unlock(sealed, other.key));
  sealed[40] ^= 1;
  await assert.rejects(unlock(sealed, mine.key));
});

test("refuses reports that were tampered with", () => {
  const broken = (change) => { const r = plain(report); change(r); return () => parseReport(r); };
  assert.throws(broken((r) => { r.shows[0].alias = "../../evil"; }));
  assert.throws(broken((r) => { r.months = [1]; }));
  assert.throws(broken((r) => { r.seconds = "9"; }));
  assert.throws(broken((r) => { r.shows = null; }));
  assert.throws(broken((r) => { r.shows[0] = null; }));
  assert.throws(broken((r) => { r.genres[0].key = { a: 1 }; }));
  assert.throws(() => parseReport(null));
  const r = plain(report);
  r.shows[0].image = "https://evil.example/x.png";
  assert.equal(parseReport(r).shows[0].image, "");
});

test("the server keeps a copy, and only its owner changes or deletes it", async () => {
  const dir = folder(), store = createReports({ dir });
  const id = "A".repeat(22), blob = Buffer.alloc(100, 7);
  assert.equal(await store.put(id, WORD, blob), 204);
  assert.deepEqual(await store.get(id), blob);
  assert.equal(await store.put(id, "b".repeat(16), Buffer.alloc(100, 8)), 403);
  assert.equal(await store.remove(id, "b".repeat(16)), 403);
  assert.equal(await store.put(id, WORD, Buffer.alloc(100, 9)), 204);
  assert.ok(!readFileSync(join(dir, id)).toString("latin1").includes(WORD));
  assert.equal(await store.remove(id, WORD), 204);
  assert.equal(await store.get(id), null);
  assert.deepEqual(readdirSync(dir), []);
});

test("bad names, big files, floods and old copies", async () => {
  const dir = folder(), blob = Buffer.alloc(100), id = (i) => String(i).padStart(22, "0");
  const store = createReports({ dir, most: 2, perHour: 5 });
  assert.equal(await store.put("../../etc/passwd", WORD, blob), 400);
  assert.equal(await store.get("../counts.json"), null);
  assert.equal(await store.put(id(1), WORD, Buffer.alloc(MAX_BYTES + 1)), 400);
  assert.deepEqual(await Promise.all([1, 2, 3].map((i) => store.put(id(i), WORD, blob))), [204, 204, 507]);
  assert.deepEqual([await store.put(id(1), WORD, blob), await store.put(id(1), WORD, blob), await store.put(id(1), WORD, blob)], [204, 204, 429]);
  const long = new Date(Date.now() - 366 * 24 * 3600_000);
  utimesSync(join(dir, id(1)), long, long);
  const later = createReports({ dir });
  await later.tidy();
  assert.deepEqual(readdirSync(dir), [id(2)]);
  assert.equal(await createReports().put(id(1), WORD, blob), 503);
});
