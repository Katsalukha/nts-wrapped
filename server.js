// Serves site/ under /nts, the path it has on alexkatsalukha.com. The main site
// forwards /nts and /nts/* here, so paths are the same in both places.
// Visitors' plays never reach this server. It counts visits (see counts.js) and keeps
// the locked copies behind report links (see reports.js), both on the volume if one is
// attached. The totals are at /stats, outside
// /nts, so the public address does not lead there.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { countsPage, createCounts } from "./counts.js";
import { createReports, MAX_BYTES } from "./reports.js";

const ROOT = resolve(fileURLToPath(new URL("./site", import.meta.url)));
const PORT = Number(process.env.PORT) || 4100;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
};
// The page may talk to NTS's API and to nothing else.
const SECURITY = {
  "Content-Security-Policy": [
    "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'",
    "img-src 'self' blob: https://*.ntslive.co.uk", "connect-src 'self' https://www.nts.live",
    "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
  ].join("; "),
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

const DATA = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH;
const counts = createCounts({ dir: DATA });
const reports = createReports({ dir: DATA && resolve(DATA, "reports") });

// Resolves to null as soon as there is more than we would keep.
async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function report(req, send) {
  const id = req.url.slice("/nts/report/".length);
  if (req.method === "GET") {
    const found = await reports.get(id);
    return found ? send(200, { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" }, found) : send(404);
  }
  if (!["same-origin", undefined].includes(req.headers["sec-fetch-site"])) return send(403);
  const word = req.headers["x-report-word"] ?? "";
  if (req.method === "DELETE") return send(await reports.remove(id, word));
  if (req.method !== "PUT") return send(405);
  const body = await readBody(req);
  return body ? send(await reports.put(id, word, body)) : send(413, { Connection: "close" });
}

export const server = createServer(async (req, res) => {
  const send = (status, headers = {}, body) => res.writeHead(status, { ...SECURITY, ...headers }).end(req.method === "HEAD" ? undefined : body);
  if (req.method === "POST" && req.url.startsWith("/nts/count/")) {
    req.resume();
    if (!["same-origin", undefined].includes(req.headers["sec-fetch-site"])) return send(403);
    counts.add(req.url.slice(11));
    return send(204);
  }
  if (req.url.startsWith("/nts/report/")) {
    try { return await report(req, send); } catch (err) {
      console.error("A report failed:", err.message);
      return res.headersSent ? res.destroy() : send(500);
    }
  }
  if (req.method !== "GET" && req.method !== "HEAD") return send(405);
  if (req.url === "/stats") return send(200, { "Content-Type": TYPES[".html"], "Cache-Control": "no-store" }, countsPage(counts));
  let path;
  try { path = decodeURIComponent(new URL(req.url, "http://localhost").pathname); } catch { return send(400); }
  if (path === "/") return send(302, { Location: "/nts" });
  if (path !== "/nts" && !path.startsWith("/nts/")) return send(404);
  const file = resolve(ROOT, `.${path.slice(4) || "/"}`);
  const target = file === ROOT ? resolve(ROOT, "index.html") : file;
  if (!target.startsWith(ROOT + sep)) return send(404);
  try {
    const body = await readFile(target);
    const ext = extname(target);
    send(200, {
      "Content-Type": TYPES[ext] || "application/octet-stream",
      "Content-Length": body.length, // some link preview bots skip a picture of unknown size
      "Cache-Control": ext === ".woff2" ? "public, max-age=31536000, immutable" : "no-cache",
    }, body);
  } catch {
    send(404, { "Content-Type": "text/plain" }, "Not found");
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, () => console.log(`http://localhost:${PORT}/nts`));
  const tidy = () => reports.tidy().catch((err) => console.error("Old reports could not be tidied:", err.message));
  tidy();
  setInterval(tidy, 24 * 3600_000).unref();
  process.on("SIGTERM", () => { counts.save(); process.exit(0); });
}
