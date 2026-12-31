// Keeps the locked copies behind people's report links, each in a file on the volume.
// They are locked in the visitor's browser and the key never comes here (see
// site/lib/link.js), so nobody can read them on this server. A file starts with a
// scrambled form of the owner's word, which is needed to change or delete it.
import { createHash, timingSafeEqual } from "node:crypto";
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const MAX_BYTES = 16_384;
const KEEP = 365 * 24 * 3600_000;
const WORD = 32; // bytes of the scrambled word at the start of a file

export function createReports({ dir, now = Date.now, most = 50_000, perHour = 3_000 } = {}) {
  const isId = (id) => /^[\w-]{22}$/.test(id);
  const file = (id) => join(dir, id);
  const scramble = (word) => createHash("sha256").update(String(word)).digest();
  let stored = 0, hour = 0, writes = 0, queue = Promise.resolve();

  const read = async (id) => {
    try {
      if (now() - (await stat(file(id))).mtimeMs > KEEP) { await unlink(file(id)); stored--; return null; }
      return await readFile(file(id));
    } catch (err) { if (err.code === "ENOENT") return null; throw err; }
  };
  const owns = (found, word) => timingSafeEqual(found.subarray(0, WORD), scramble(word));
  // Changes go one after the other, so that two at once cannot mix.
  const inTurn = (fn) => { const next = queue.then(fn); queue = next.catch(() => {}); return next; };

  const tidy = () => inTurn(async () => {
    if (!dir) return;
    await mkdir(dir, { recursive: true });
    stored = 0;
    for (const name of await readdir(dir)) if (isId(name)) { stored++; await read(name); }
  });

  return {
    tidy,
    async get(id) { const found = dir && isId(id) ? await read(id) : null; return found && found.subarray(WORD); },
    // Both resolve to an HTTP status.
    put: (id, word, blob) => inTurn(async () => {
      if (!dir) return 503;
      if (!isId(id) || !/^[\w-]{16}$/.test(word) || blob.length < 30 || blob.length > MAX_BYTES) return 400;
      const found = await read(id);
      if (found && !owns(found, word)) return 403;
      const at = Math.floor(now() / 3600_000);
      if (at !== hour) { hour = at; writes = 0; }
      if (++writes > perHour) return 429;
      if (!found && stored >= most) return 507;
      await mkdir(dir, { recursive: true });
      await writeFile(`${file(id)}.new`, Buffer.concat([scramble(word), blob]));
      await rename(`${file(id)}.new`, file(id));
      if (!found) stored++;
      return 204;
    }),
    remove: (id, word) => inTurn(async () => {
      const found = dir && isId(id) ? await read(id) : null;
      if (!found) return 404;
      if (!owns(found, word)) return 403;
      await unlink(file(id));
      stored--;
      return 204;
    }),
  };
}
