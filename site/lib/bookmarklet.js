// Turns collector.js into something to read, and into a bookmark. The code is
// embedded whole: the bookmark never loads anything from this site when it runs.
export async function buildCollector(appUrl, year) {
  const res = await fetch("/nts/collector.js");
  if (!res.ok) throw new Error("Could not load the collector");
  const source = (await res.text()).replaceAll("__APP_URL__", appUrl).replaceAll("__YEAR__", String(year)).trim();
  const code = source.split("\n").map((line) => line.trim().replace(/^\/\/.*|; \/\/ .*$/, (m) => (m[0] === ";" ? ";" : ""))).filter(Boolean).join("\n");
  return { source, href: `javascript:${encodeURIComponent(code)}` };
}
