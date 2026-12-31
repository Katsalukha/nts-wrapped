// Counts how often the page is used: visits, examples opened and wrappeds made, per
// day. That is all. It never looks at who sent a count: no address, no browser, no cookie.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const EVENTS = ["visits", "examples", "wrappeds"];

export function createCounts({ dir, now = () => new Date() } = {}) {
  const file = dir && join(dir, "counts.json");
  let days = {}, timer;
  let keeps = Boolean(file);
  if (file) {
    try {
      mkdirSync(dir, { recursive: true });
      days = JSON.parse(readFileSync(file, "utf8"));
    } catch (err) {
      if (err.code !== "ENOENT") { keeps = false; console.error("Counts are not saved:", err.message); } // never overwrite a file we cannot read
    }
  }
  const save = () => {
    clearTimeout(timer);
    timer = undefined;
    if (!keeps) return;
    try {
      writeFileSync(`${file}.new`, JSON.stringify(days));
      renameSync(`${file}.new`, file);
    } catch (err) { console.error("Counts could not be saved:", err.message); }
  };
  return {
    get keeps() { return keeps; },
    days: () => days,
    save,
    add(event) {
      if (!EVENTS.includes(event)) return;
      const day = (days[now().toISOString().slice(0, 10)] ??= { visits: 0, examples: 0, wrappeds: 0 });
      day[event]++;
      timer ??= setTimeout(save, 2000).unref();
    },
  };
}

const n = (x) => x.toLocaleString("en-US");

export function countsPage({ days, keeps }) {
  const rows = Object.entries(days()).sort(([a], [b]) => (a < b ? 1 : -1));
  const total = { visits: 0, examples: 0, wrappeds: 0 };
  for (const [, d] of rows) for (const k in total) total[k] += d[k];
  const top = Math.max(1, ...rows.map(([, d]) => d.visits));
  const big = (value, label) => `<div><b>${n(value)}</b>${label}</div>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>NTS wrapped: visits</title>
<style>
body { margin: 0 auto; max-width: 860px; padding: 40px 20px; font: 16px/1.5 system-ui, sans-serif; color: #101114; background: #fff; }
h1 { font-size: 28px; margin: 0 0 24px; } .big { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 32px; }
.big div { background: #2340ff; color: #fff; padding: 16px; } .big b { display: block; font-size: 36px; line-height: 1.1; }
.wide { overflow-x: auto; } table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; } th, td { text-align: right; padding: 8px 10px; border-bottom: 1px solid #ddd; white-space: nowrap; }
th:first-child, td:first-child { text-align: left; } td.bar { width: 35%; min-width: 80px; } td.bar i { display: block; height: 12px; background: #2340ff; }
.note { color: #555; font-size: 14px; } .warn { background: #ffd23f; padding: 12px 16px; }
</style>
<h1>NTS wrapped: visits</h1>
${keeps ? "" : '<p class="warn">These numbers are only in memory and restart from zero with every deploy. Attach a volume to the nts service to keep them.</p>'}
<div class="big">${big(total.visits, "visits")}${big(total.wrappeds, "wrappeds made")}${big(total.examples, "examples opened")}</div>
${rows.length ? `<div class="wide"><table><tr><th>Day (UTC)</th><th></th><th>Visits</th><th>Wrappeds made</th><th>Examples</th></tr>
${rows.map(([date, d]) => `<tr><td>${date}</td><td class="bar"><i style="width:${(100 * d.visits) / top}%"></i></td><td>${n(d.visits)}</td><td>${n(d.wrappeds)}</td><td>${n(d.examples)}</td></tr>`).join("\n")}</table></div>` : "<p>Nobody yet.</p>"}
<p class="note">A visit is one opening of the page. Reloads do not count, but someone who comes back later counts again. A wrapped counts when the script ran and its plays arrived; runs that failed on nts.live are not seen here.</p></html>`;
}
