import test from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { server } from "../server.js";

// Raw requests: fetch() would tidy up "../" before sending it.
const get = (port, path) => new Promise((resolve, reject) => {
  request({ port, path }, (res) => { res.resume(); res.on("end", () => resolve(res)); }).on("error", reject).end();
});

test("serves the site under /nts and nothing outside it", async (t) => {
  await new Promise((r) => server.listen(0, r));
  t.after(() => server.close());
  const { port } = server.address();
  for (const path of ["/nts", "/nts/", "/nts/app.js", "/nts/lib/stats.js"]) assert.equal((await get(port, path)).statusCode, 200, path);
  for (const path of ["/nts/../server.js", "/nts/%2e%2e/server.js", "/nts/..%2fpackage.json", "/ntsx", "/server.js", "/nts/nope"]) {
    assert.equal((await get(port, path)).statusCode, 404, path);
  }
  const card = await get(port, "/nts/card.png?v=2"); // link previews need the type and the size
  assert.equal(card.headers["content-type"], "image/png");
  assert.ok(Number(card.headers["content-length"]) > 1000);
  assert.equal((await get(port, "/nts/%zz")).statusCode, 400);
  assert.match((await get(port, "/nts")).headers["content-security-policy"], /connect-src 'self' https:\/\/www\.nts\.live/);
});
