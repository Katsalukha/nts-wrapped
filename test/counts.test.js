import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { countsPage, createCounts } from "../counts.js";
import { server } from "../server.js";

const folder = () => mkdtempSync(join(tmpdir(), "nts-counts-"));

test("adds up per day and survives a restart", () => {
  const dir = folder();
  let now = new Date("2026-12-31T10:00:00Z");
  const c = createCounts({ dir, now: () => now });
  c.add("visits"); c.add("visits"); c.add("wrappeds");
  now = new Date("2027-01-01T00:00:01Z");
  c.add("examples");
  c.save();
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "counts.json"), "utf8")), {
    "2026-12-31": { visits: 2, examples: 0, wrappeds: 1 },
    "2027-01-01": { visits: 0, examples: 1, wrappeds: 0 },
  });
  assert.deepEqual(createCounts({ dir }).days(), c.days());
});

test("ignores unknown events, and never overwrites a damaged file", () => {
  const c = createCounts();
  c.add("__proto__"); c.add("nope");
  assert.deepEqual(c.days(), {});
  assert.match(countsPage(c), /only in memory/);
  const dir = folder();
  writeFileSync(join(dir, "counts.json"), "{oops");
  const broken = createCounts({ dir });
  broken.add("visits"); broken.save();
  assert.equal(readFileSync(join(dir, "counts.json"), "utf8"), "{oops");
});

test("the server counts its own page only, and the public address does not show the totals", async (t) => {
  await new Promise((r) => server.listen(0, r));
  t.after(() => server.close());
  const base = `http://localhost:${server.address().port}`;
  const post = (path, headers = {}) => fetch(base + path, { method: "POST", headers }).then((r) => r.status);
  assert.equal(await post("/nts/count/visits", { "sec-fetch-site": "cross-site" }), 403);
  assert.equal(await post("/nts/count/visits"), 204);
  assert.equal(await post("/nts/app.js"), 405);
  const page = await (await fetch(`${base}/stats`)).text();
  assert.match(page, /<b>1<\/b>visits/);
  for (const path of ["/nts/stats", "/nts/..%2fstats", "/nts/count/visits"]) assert.equal((await fetch(base + path)).status, 404, path);
});
