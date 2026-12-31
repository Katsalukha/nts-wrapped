// A short link to a report. The code after # is made in this browser. Both the name the
// copy is stored under and the key that locks it are worked out from that code, and
// browsers never send the part after # to a server. So the server holds a locked copy
// and cannot open it.
import { parseReport } from "./report.js";

const LINK_KEY = "nts-wrapped:link:v1"; // this browser's own link, and the word that lets it change or delete it
export const isCode = (x) => /^[\w-]{16}$/.test(x);

const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = (size) => crypto.getRandomValues(new Uint8Array(size));

export async function unfold(code) {
  const utf8 = new TextEncoder();
  const base = await crypto.subtle.importKey("raw", utf8.encode(code), "HKDF", false, ["deriveBits", "deriveKey"]);
  const from = (info) => ({ name: "HKDF", hash: "SHA-256", salt: utf8.encode("nts-wrapped report v1"), info: utf8.encode(info) });
  const id = b64(new Uint8Array(await crypto.subtle.deriveBits(from("name"), base, 128)));
  const key = await crypto.subtle.deriveKey(from("key"), base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return { path: `/nts/report/${id}`, key };
}

const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

export async function lock(report, key) {
  const iv = random(12);
  const plain = await through(new TextEncoder().encode(JSON.stringify(report)), new CompressionStream("gzip"));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
  const out = new Uint8Array(12 + sealed.length);
  out.set(iv); out.set(sealed, 12);
  return out;
}

export async function unlock(bytes, key) {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, key, bytes.slice(12));
  const reader = new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  const chunks = [];
  for (let size = 0; ;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 1_000_000) throw new Error("That link holds too much data");
    chunks.push(value);
  }
  return parseReport(JSON.parse(await new Blob(chunks).text()));
}

export function myLink() {
  try {
    const mine = JSON.parse(localStorage.getItem(LINK_KEY));
    return isCode(mine?.code) && isCode(mine.word) ? mine : null;
  } catch { return null; }
}
export const address = (code) => `${location.origin}/nts#${code}`;

// Pressing the button again updates the same link.
export async function saveLink(report) {
  const mine = myLink() || { code: b64(random(12)), word: b64(random(12)) };
  const { path, key } = await unfold(mine.code);
  localStorage.setItem(LINK_KEY, JSON.stringify(mine)); // first, so that a link that exists can always be deleted
  const res = await fetch(path, { method: "PUT", credentials: "omit", headers: { "content-type": "application/octet-stream", "x-report-word": mine.word }, body: await lock(report, key) });
  if (!res.ok) throw new Error(`The link could not be saved (${res.status})`);
  localStorage.setItem(LINK_KEY, JSON.stringify({ ...mine, made: true }));
  return address(mine.code);
}

export async function deleteLink() {
  const mine = myLink();
  if (!mine) return;
  const { path } = await unfold(mine.code);
  const res = await fetch(path, { method: "DELETE", credentials: "omit", headers: { "x-report-word": mine.word } });
  if (!res.ok && res.status !== 404) throw new Error(`The link could not be deleted (${res.status})`);
  localStorage.removeItem(LINK_KEY);
}

// Resolves to null when there is nothing under that link, or nothing any more.
export async function openLink(code) {
  const { path, key } = await unfold(code);
  const res = await fetch(path, { credentials: "omit" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`The report could not be loaded (${res.status})`);
  return unlock(new Uint8Array(await res.arrayBuffer()), key);
}
