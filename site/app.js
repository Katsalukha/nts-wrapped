import { paintBackdrops } from "./lib/backdrop.js";
import { buildCollector } from "./lib/bookmarklet.js";
import { createGlobe, loadWorld, locate } from "./lib/globe.js";
import { address, deleteLink, isCode, myLink, openLink, saveLink } from "./lib/link.js";
import { loadEpisodes, loadShows } from "./lib/nts.js";
import { decodePayload, parsePayload } from "./lib/payload.js";
import { drawPoster } from "./lib/poster.js";
import { toReport } from "./lib/report.js";
import { computeStats } from "./lib/stats.js";

const YEAR = 2026;
const HISTORY = "https://www.nts.live/my-nts/history";
const TOP_SHOWS = 10; // phones show the first 5 (styles.css)
const TOP_ARTISTS = 10;
const PLAYS_KEY = "nts-wrapped:plays:v1";
const app = document.getElementById("app");

// All text goes in as text, never as HTML: aliases and names come from outside.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "style") for (const [p, x] of Object.entries(v)) node.style.setProperty(p, x);
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : v);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node;
}
const scene = (color, ...children) => el("section", { class: `scene rise ${color}` }, ...children);

const n = (x) => Math.round(x).toLocaleString("en");
const count = (x, one, many = `${one}s`) => `${n(x)} ${x === 1 ? one : many}`;
const percent = (x) => (x > 0 && x < 0.01 ? "under 1%" : `${Math.round(x * 100)}%`);
const date = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const hourName = (h) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;
function time(seconds) {
  const h = seconds / 3600;
  if (h >= 10) return `${n(h)} hours`;
  if (h >= 1) { const x = Math.round(h * 10) / 10; return `${x} ${x === 1 ? "hour" : "hours"}`; }
  return count(Math.max(1, Math.round(seconds / 60)), "minute");
}
const amount = (x) => (x.seconds ? time(x.seconds) : count(x.listens, "listen"));

// NTS keeps each picture at several sizes under the same name. The 400 px one is
// enough for a list; big covers let the browser pick a sharper one.
const cover = (src, big = false) => {
  const at = (px) => src.replace(/^https:\/\/media\d*\.ntslive\.co\.uk\/resize\/\d+x\d+\//, `https://media2.ntslive.co.uk/resize/${px}x${px}/`);
  const sharper = big && src && at(800) !== src;
  const img = el("img", { class: "cover", sizes: sharper && "(max-width: 700px) 70vw, 40vw",
    srcset: sharper && `${src} 400w, ${at(800)} 800w, ${at(1600)} 1600w`, src: src || null, alt: "", loading: "lazy", decoding: "async" });
  img.addEventListener("error", () => {
    if (img.srcset) img.removeAttribute("srcset"); // back to the size NTS gave us
    else img.removeAttribute("src");
  });
  return img;
};
const episodeLink = (e) => el("a", { href: `https://www.nts.live/shows/${e.show}/episodes/${e.alias}`, target: "_blank", rel: "noopener" }, e.name);

/* ---------- Start page ---------- */

// A finger cannot drag a bookmark, so touch devices get their own start page.
const onPhone = () => matchMedia("(pointer: coarse)").matches;

// Ways to get this page's address from a phone to a computer.
function sendActions() {
  const url = `${location.origin}/nts`;
  const status = el("span", { role: "status" });
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); status.textContent = "Link copied"; }
    catch { status.textContent = `Your browser blocked copying. The address is ${url.replace("https://", "")}`; }
  };
  const share = async () => {
    try { await navigator.share({ title: `Your ${YEAR} on NTS`, url }); }
    catch (e) { if (e.name !== "AbortError") copy(); } // closing the menu is not a failure
  };
  return el("div", { class: "actions" },
    navigator.share && el("button", { type: "button", class: "main", onclick: share }, "Send to my computer"),
    el("button", { type: "button", class: navigator.share ? null : "main", onclick: copy }, "Copy the link"),
    status);
}

async function showStart(problem) {
  const phone = onPhone();
  const mark = el("a", { class: "button mark", href: "#" }, "NTS wrapped");
  const script = el("pre", { tabindex: 0, "aria-label": "The script" });
  const copied = el("span", { role: "status" });
  const copy = el("button", { type: "button" }, "Copy the script");
  app.replaceChildren(
    scene("cobalt",
      el("h1", {}, `Your ${YEAR} on NTS`),
      el("p", {}, "NTS keeps a history of the archive episodes you play. This page turns yours into a year in review: hours, shows, genres and the artists you heard."),
      problem && el("p", { role: "alert" }, el("strong", {}, problem)),
      phone
        ? el("div", { class: "actions" },
          el("button", { type: "button", class: "main", onclick: showExample }, "See an example"),
          el("a", { class: "button", href: "#connect" }, "Get yours"))
        : el("div", { class: "actions" },
          el("a", { class: "button", href: "#connect" }, "Get yours"),
          el("button", { type: "button", onclick: showExample }, "See an example")),
    ),
    el("section", { class: "scene", id: "connect" },
      el("h2", {}, phone ? "Make yours on a computer" : "Connect your history"),
      phone ? [
        el("p", {}, "No login or password needed here. A small script reads your history in your own browser, on nts.live, where you are already signed in. That is much easier on a computer."),
        el("p", {}, "Send yourself the link, open it there and follow the three steps. It takes about a minute."),
        sendActions(),
        el("p", {}, "Use the NTS account you listen with. What you play in the NTS app while signed in goes to the same history."),
      ] : el("ol", { class: "steps" },
        el("li", {}, el("h3", {}, "Drag this to your bookmarks bar"), mark,
          el("p", {}, "To show the bar, press Ctrl+Shift+B, or Cmd+Shift+B on a Mac."),
          el("p", {}, "No bookmarks bar, as in Arc? ", el("a", { href: "#paste", onclick: () => { document.getElementById("paste").open = true; } }, "Paste the script instead"), ".")),
        el("li", {}, el("h3", {}, "Open your NTS history"),
          el("a", { class: "button", href: HISTORY, target: "_blank", rel: "noopener" }, "Open nts.live"),
          el("p", {}, "Sign in there if NTS asks you to.")),
        el("li", {}, el("h3", {}, "Click the bookmark on that page"),
          el("p", {}, "It collects your plays and brings you back here.")),
      ),
      phone ? el("details", {}, el("summary", {}, "I only have a phone"),
        el("p", {}, "This can work, but it takes some fiddling. Use Safari or Chrome, not the browser inside another app."),
        el("ol", {},
          el("li", {}, "Copy the script with the button below."),
          el("li", {}, "Bookmark any page, then edit that bookmark and paste the script as its address."),
          el("li", {}, "Open your NTS history in the browser, signed in, and choose the bookmark.")),
        el("div", { class: "actions" }, copy, copied))
      : el("details", { id: "paste" }, el("summary", {}, "Without a bookmarks bar, as in Arc"),
        el("p", {}, "The easy way: do this once in Chrome, Edge, Firefox or Safari. Your NTS history is the same in every browser you sign in to."),
        el("p", {}, "Or stay in this browser and paste the script yourself:"),
        el("ol", {},
          el("li", {}, "Copy the script with the button below."),
          el("li", {}, "Open ", el("a", { href: HISTORY, target: "_blank", rel: "noopener" }, "your NTS history"), ", signed in."),
          el("li", {}, "Open the console there: Cmd+Option+J on a Mac, Ctrl+Shift+J on Windows."),
          el("li", {}, "Paste the script and press Enter. If the browser stops you, type “allow pasting” first, then paste again.")),
        el("p", {}, "Browsers warn about pasting because a stranger's script can do harm, and that is good advice. You can read this one below first."),
        el("div", { class: "actions" }, copy, copied)),
      el("details", {}, el("summary", {}, "See the whole script"),
        el("p", {}, "It finds the sign-in NTS keeps in your browser, asks NTS for your plays, and opens this page with the list. It only reads, and it never sees your password. The bookmark is this script without the notes, and nothing else."),
        script),
      el("details", {}, el("summary", {}, "What happens to my data"),
        el("p", {}, "The bookmark reads your play history from NTS inside your own browser, using the sign-in that is already there. It does not see your password, and it does not pass your sign-in on. Your plays come back in the part of the address that browsers never send to a server, and are saved only in this browser. To add titles, covers and tracklists, this page asks NTS for the episodes you played.")),
      el("details", {}, el("summary", {}, "What is not counted"),
        el("p", {}, "NTS history covers archive episodes only. Live radio and Infinite Mixtapes are not in it, and neither is anything you played while signed out on another device.")),
    ),
    footer(),
  );
  reveal();
  mark.addEventListener("click", (e) => { e.preventDefault(); mark.textContent = "Drag me to the bookmarks bar"; });
  try {
    const { source, href } = await buildCollector(`${location.origin}/nts`, YEAR);
    mark.href = href;
    script.textContent = source;
    copy.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(phone ? href : source); copied.textContent = "Copied"; }
      catch { copied.textContent = "Your browser blocked copying"; }
    });
  } catch {
    mark.replaceWith(el("p", { role: "alert" }, "The bookmark could not be prepared. Reload the page to try again."));
    copy.disabled = true;
    copied.textContent = "The script could not be prepared. Reload the page to try again.";
  }
}

const footer = (extra) => el("footer", {}, el("p", {}, "An unofficial fan project, not made by or connected to NTS. If you love the station, ",
  el("a", { href: "https://www.nts.live/supporters", target: "_blank", rel: "noopener" }, "become a Supporter"), "."), extra);

// Adds one to a daily total on this site's server. It sends the word and nothing else.
const tally = (event) => { fetch(`/nts/count/${event}`, { method: "POST", keepalive: true, credentials: "omit" }).catch(() => {}); };

/* ---------- Wrapped ---------- */

async function showExample() {
  try {
    const res = await fetch("/nts/example.json");
    if (!res.ok) throw new Error();
    tally("examples");
    await showWrapped(parsePayload(await res.json()), true);
  } catch { showStart("The example could not be loaded. Try again in a moment."); }
}

async function showWrapped({ year, plays }, example = false) {
  const fill = el("i");
  const status = el("p", { role: "status" }, "Asking NTS about your episodes…");
  const busy = el("div", { class: "busy", role: "status" });
  let ticking, until = 0;
  const showBusy = (end) => {
    clearInterval(ticking);
    until = end;
    const left = el("span", { "aria-hidden": "true" });
    const tick = () => {
      const s = Math.ceil((until - Date.now()) / 1000);
      left.textContent = s > 0 ? ` Trying again in ${s} s.` : " Trying again now.";
    };
    busy.replaceChildren(el("strong", {}, "NTS is busy right now."), " Taking a short break to give it some room. You can leave this page open, it carries on by itself.", left);
    tick();
    ticking = setInterval(tick, 500);
  };
  const hideBusy = () => { clearInterval(ticking); busy.replaceChildren(); };
  app.replaceChildren(el("section", { class: "scene cobalt" }, el("h2", {}, `Rewinding ${year}`), el("div", { class: "meter" }, fill), status, busy));
  scrollTo(0, 0);
  const worldSoon = loadWorld();
  const { episodes, failed } = await loadEpisodes(plays, (done, total) => {
    fill.style.width = `${(100 * done) / total}%`;
    status.textContent = `${n(done)} of ${count(total, "episode")}`;
    if (Date.now() > until) hideBusy(); // answers already on their way can still come in
  }, showBusy);
  hideBusy();

  const world = await worldSoon;
  const showNames = new Map();
  const draw = async (onlyNew) => {
    const input = { plays, episodes, year, onlyNew, showNames };
    const stats = computeStats(input);
    const named = [...stats.shows.slice(0, TOP_SHOWS).map((s) => s.alias), ...stats.places.slice(0, 5).map((p) => p.topShow.alias)];
    const missing = [...new Set(named)].filter((a) => !showNames.has(a));
    for (const [alias, name] of await loadShows(missing)) showNames.set(alias, name);
    const report = toReport(computeStats(input));
    app.replaceChildren(topBar(report, example, draw), ...scenes(report, { example, failed, world }), footer(!example && forgetButton()));
    reveal();
    scrollTo(0, 0);
  };
  await draw(false);
}

// Someone's report, opened from a link. Your own saved plays are left alone.
async function showShared(code) {
  app.replaceChildren(el("section", { class: "scene cobalt" }, el("h2", {}, "Opening the report"), el("p", { role: "status" }, "One moment…")));
  let report;
  try { report = await openLink(code); }
  catch { return showStart("That report could not be opened. Check that the link is complete, or try again in a moment."); }
  if (!report) return showStart("There is no report under that link. It may have been deleted, or part of the link is missing.");
  const world = await loadWorld();
  const mine = el("button", { type: "button", onclick: () => { history.replaceState(null, "", location.pathname); start(); scrollTo(0, 0); } }, savedPlays() ? "See yours" : "Make your own");
  app.replaceChildren(el("div", { class: "bar" }, el("strong", {}, `A listener's ${report.year}, shared with you`), mine),
    ...scenes(report, { shared: true, world }), footer());
  reveal();
  scrollTo(0, 0);
}

function topBar({ year, onlyNew }, example, draw) {
  const choice = (label, value) => el("label", {},
    el("input", { type: "radio", name: "scope", checked: onlyNew === value, onchange: () => draw(value) }), label);
  return el("div", { class: "bar" },
    el("fieldset", {}, el("legend", { class: "sr" }, "Which episodes to count"),
      choice("Everything I played", false), choice(`Only ${year} releases`, true)),
    example ? el("strong", {}, "Example data, not a real listener") : null,
    example ? el("button", { type: "button", onclick: () => { showStart(); scrollTo(0, 0); } }, "Get yours") : null);
}

const forgetButton = () => el("button", { type: "button", class: "plain", onclick: async () => {
  const mine = myLink();
  if (mine) {
    if (mine.made && !confirm("This also deletes the link to your report. Nobody will be able to open it any more.")) return;
    try { await deleteLink(); } catch { return alert("Your link could not be deleted, so nothing was changed. Try again in a moment."); }
  }
  localStorage.removeItem(PLAYS_KEY);
  showStart(); scrollTo(0, 0);
} }, "Forget my data");

function columns(values, labels, names, describe) {
  const max = Math.max(...values);
  const top = values.indexOf(max);
  return el("div", { class: "chart", role: "list" }, values.map((v, i) =>
    el("div", { class: i === top ? "col top" : "col", role: "listitem", tabindex: 0, "aria-label": `${names[i]}: ${describe(v)}`,
      style: { "--h": max ? (90 * v) / max : 0, "--min": v ? "3px" : "0" } },
      el("i"), el("b", {}, `${names[i]}: ${describe(v)}`),
      labels[i] && el("span", { class: labels[i].minor ? "minor" : null }, labels[i].text))));
}

function scenes(s, { example = false, shared = false, failed = 0, world }) {
  if (!s.listens) {
    return [scene("cobalt", el("h2", {}, s.onlyNew ? `You played nothing released in ${s.year}` : `No plays of a minute or more in ${s.year}`),
      el("p", {}, s.onlyNew ? "Switch to everything you played to see your year." : "Listen to something from the archive, then come back."))];
  }
  const out = [];
  const [first] = s.shows;
  const hours = s.seconds / 3600;
  const timed = s.seconds > 0;
  const total = !timed ? { value: n(s.listens), unit: "listens" }
    : hours >= 1 ? { value: n(hours), unit: Math.round(hours) === 1 ? "hour" : "hours" }
    : { value: n(s.seconds / 60), unit: "minutes" };

  const notes = [];
  if (s.sampled) notes.push(`You also sampled ${n(s.sampled)} more ${s.sampled === 1 ? "episode" : "episodes"} for under a minute.`);
  if (timed && s.missed >= 3600) {
    const h = s.missed / 3600, shown = h >= 10 ? Math.round(h) : Math.round(h * 10) / 10;
    notes.push(`NTS may have missed up to ${shown.toLocaleString("en")} more ${shown === 1 ? "hour" : "hours"}, going by where you picked episodes back up.`);
  }

  out.push(scene("cobalt",
    el("p", {}, `In ${s.year} you listened to the NTS archive for`),
    el("p", { class: "huge", style: { "max-width": "none" } }, total.value, el("small", {}, total.unit)),
    el("dl", { class: "facts" }, [
      [s.episodeCount, s.episodeCount === 1 ? "episode" : "episodes"], [s.showCount, s.showCount === 1 ? "show" : "shows"],
      [s.days, "days with NTS on"], [s.streak, "days in a row, at most"],
    ].map(([v, k]) => el("div", {}, el("dt", {}, k), el("dd", {}, n(v))))),
    notes.length > 0 && el("p", {}, notes.join(" ")),
  ));

  out.push(scene("yellow", el("div", { class: "split" }, cover(first.image, true),
    el("div", {}, el("p", {}, "Nobody got more of your time than"), el("h2", {}, first.name),
      el("p", {}, `${amount(first)} across ${count(first.episodes, "episode")}.`)))));

  if (s.shows.length > 2) out.push(scene("pink", el("h2", {}, "Your top shows"),
    ranking(s.shows.slice(0, TOP_SHOWS).map((x) => ({
      image: x.image, sub: count(x.episodes, "episode"), amount: amount(x),
      what: el("a", { href: `https://www.nts.live/shows/${x.alias}`, target: "_blank", rel: "noopener" }, x.name),
    })))));

  if (s.replayed) {
    const top = s.replayed;
    out.push(scene("ink", el("div", { class: "split" }, cover(top.image, true),
      el("div", {}, el("p", {}, `You played this one ${top.listens === 2 ? "twice" : `${n(top.listens)} times`}`),
        el("h2", {}, episodeLink(top)),
        el("p", {}, s.replayCount > 1 ? `It is one of ${count(s.replayCount, "episode")} you played more than once.` : "It is the only episode you played more than once.")))));
  }

  if (s.genres.length) {
    const top = s.genres, max = top[0].seconds || top[0].listens;
    const share = (g) => (timed ? g.seconds / s.seconds : g.listens / s.listens);
    out.push(scene("mint", el("h2", {}, "What it sounded like"),
      el("ul", { class: "cloud" }, top.map((g) => el("li", { style: { "--w": ((timed ? g.seconds : g.listens) / max) ** 1.4 } }, g.key, el("span", {}, percent(share(g)))))),
      el("p", {}, `Share of your listening tagged with each genre. Episodes can have several.${s.mood ? ` Your most common NTS mood was “${s.mood}”.` : ""}`)));
  }

  if (s.artists.length > 4) out.push(scene("orange", el("h2", {}, "Artists you kept hearing"),
    ranking(s.artists.slice(0, TOP_ARTISTS).map((a) => ({ what: a.name, amount: count(a.episodes, "episode"), sub: `${count(a.tracks, "track")}${a.shows > 1 ? ` across ${n(a.shows)} shows` : ""}` }))),
    el("p", {}, `Ranked by how many different episodes they turned up in, going by the tracklists of the parts you played: ${count(s.trackCount, "track")} in all.`)));

  if (timed) {
    const monthNames = Array.from({ length: 12 }, (_, m) => new Date(2000, m, 1).toLocaleDateString("en-GB", { month: "long" }));
    const { perDay } = s.weekdays;
    const bestMonth = s.months.indexOf(Math.max(...s.months));
    out.push(scene("", el("h2", {}, `${monthNames[bestMonth]} was your month`),
      columns(s.months, monthNames.map((m) => ({ text: m.slice(0, 3) })), monthNames, (v) => (v ? time(v) : "nothing")),
      el("p", {}, [
        s.weekdays.days >= 5 && `On the ${n(s.weekdays.days)} weekdays you had NTS on, you played about ${perDay} ${perDay === 1 ? "episode" : "episodes"} a day.`,
        `Your longest day was ${date(`${s.busiestDay.date.slice(0, 10)}T12:00`)}, with ${time(s.busiestDay.seconds)}.`,
      ].filter(Boolean).join(" "))));

    const bestHour = s.hours.indexOf(Math.max(...s.hours));
    const hourNames = s.hours.map((_, h) => `${hourName(h)} to ${hourName((h + 1) % 24)}`);
    out.push(scene("cobalt", el("h2", {}, `Your hour is ${hourName(bestHour)}`),
      columns(s.hours, s.hours.map((_, h) => (h % 3 ? null : { text: hourName(h), minor: h % 6 !== 0 })), hourNames, (v) => (v ? time(v) : "nothing")),
      el("p", {}, `Hours of listening by the time you pressed play, in ${shared ? "the listener" : "this device"}'s time zone.`)));
  }

  if (!s.onlyNew && s.newShare != null) {
    const old = 1 - s.newShare;
    out.push(scene("yellow", el("h2", {}, s.newShare >= 0.5 ? `You kept up with ${s.year}` : "You dug in the archive"),
      el("div", {}, el("div", { class: "share", "aria-hidden": "true" }, el("div", { style: { flex: s.newShare } }), el("div", { style: { flex: old } })),
        el("p", { class: "sharekey" }, el("span", {}, `${percent(s.newShare)} released in ${s.year}`), el("span", {}, `${percent(old)} older`))),
      s.oldest && el("p", {}, "The oldest thing you played was ", episodeLink(s.oldest), `, first broadcast on ${date(s.oldest.broadcast)}.`)));
  }

  if (s.places.length > 2) out.push(placesScene(s.places, world));

  out.push(posterScene(s, total, { example, shared, world }));
  if ((example || shared) && onPhone()) out.push(scene("cobalt", el("h2", {}, "Now make yours"),
    el("p", {}, "You need a computer for about a minute. Send yourself the link and open it there."), sendActions()));
  if (failed) out.push(el("section", { class: "scene", style: { "min-height": "0" } },
    el("p", {}, `NTS did not answer for ${count(failed, "episode")}. Their time is counted, but some genres or artists may be missing. Reload in a few minutes to fill them in.`)));
  return out;
}

function placesScene(places, world) {
  const title = el("h2", {}, `From ${places[0].key} and ${count(places.length - 1, "other place")}`);
  const top = places.slice(0, 5);
  const shows = (p) => (p.shows > 1 ? `${p.top} +${n(p.shows - 1)} more` : p.top);
  const weight = (p) => p.seconds || p.listens;
  const pins = world ? places.map((p, i) => ({
    name: p.key, label: `${p.key} ${amount(p)}`, at: locate(world.places, p.key), stop: i < top.length ? i : null,
    size: Math.sqrt(weight(p) / weight(places[0])),
  })).filter((p) => p.at) : [];
  if (!pins.length) return scene("orange", title, ranking(top.map((p) => ({ what: p.key, amount: amount(p), sub: shows(p) }))));

  const buttons = top.map((p, i) => el("button", { type: "button", "aria-pressed": "false", onclick: () => globe.go(i) },
    el("span", { class: "place" }, p.key), el("span", { class: "amount" }, amount(p)), el("span", { class: "sub" }, shows(p))));
  const mark = (stop) => buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === stop)));
  const globe = createGlobe({ land: world.land, pins, stops: top.length, onStop: mark });
  globe.canvas.setAttribute("role", "img");
  globe.canvas.setAttribute("aria-label", `A globe with a pin for ${count(pins.length, "place")} you heard shows from`);
  mark(0);
  return scene("orange", el("div", { class: "world" }, title, globe.canvas, el("ol", { class: "stops" }, buttons.map((b) => el("li", {}, b)))));
}

const ranking = (rows) => el("ol", { style: { "--rows": Math.ceil(rows.length / 2) },
  class: ["rank", !rows.some((r) => "image" in r) && "bare", rows.length > 5 && "long"].filter(Boolean).join(" ") }, rows.map((r, i) => el("li", {},
  el("span", { class: "n" }, i + 1), "image" in r ? cover(r.image) : null,
  el("div", { class: "what" }, r.what, r.sub && el("span", { class: "sub" }, r.sub)),
  el("span", { class: "amount" }, r.amount))));

// "Copy my link", and the line under the buttons that goes with it.
function linkParts(report) {
  const label = "Copy my link";
  const button = el("button", { type: "button" }, label);
  const said = el("span", { role: "status" });
  const remove = el("button", { type: "button", class: "plain", hidden: !myLink()?.made }, "Delete link");
  const field = el("input", { type: "text", readonly: true, hidden: true, "aria-label": "The link to your report", onfocus: () => field.select() });
  const say = (text) => { said.textContent = text; };
  const about = "Anyone with the link can open this report, for a year.";
  say(about);
  let back;
  button.addEventListener("click", async () => {
    clearTimeout(back);
    button.disabled = true;
    button.textContent = "Making it…";
    say(about);
    let after = label;
    try {
      const saved = saveLink(report);
      // Safari only lets a page copy right after the click, so it gets the promise.
      const copied = (async () => navigator.clipboard.write([new ClipboardItem({ "text/plain": saved.then((url) => new Blob([url], { type: "text/plain" })) })]))().then(() => true, () => false);
      field.value = await saved;
      remove.hidden = false;
      field.hidden = await copied;
      if (field.hidden) after = "Link copied";
      else say("Your browser blocked copying. Here is your link:");
    } catch {
      say("The link could not be made. Try again in a moment.");
    }
    button.disabled = false;
    button.textContent = after;
    if (after !== label) back = setTimeout(() => { button.textContent = label; }, 3000);
  });
  remove.addEventListener("click", async () => {
    remove.disabled = true;
    try { await deleteLink(); remove.hidden = field.hidden = true; say("Link deleted. Nobody can open it any more."); }
    catch { say("The link could not be deleted. Try again in a moment."); }
    remove.disabled = false;
  });
  return { button, note: el("div", { class: "note" }, el("p", {}, said, " ", remove), field) };
}

function posterScene(s, total, { example, shared, world }) {
  const link = !example && !shared && linkParts(s);
  const actions = el("div", { class: "actions pair" }, link && link.button);
  const holder = el("div");
  drawPoster({
    year: s.year, hours: total, episodes: `${count(s.episodeCount, "episode")}, ${count(s.showCount, "show")}`,
    onlyNew: s.onlyNew, example, shows: s.shows, genre: s.genres[0]?.key, artist: s.artists[0]?.name, world,
    place: s.places[0] && { name: s.places[0].key, others: s.places.length > 1 && `and ${count(s.places.length - 1, "other")}` },
  }).then((blob) => {
    const name = `nts-${s.year}-wrapped.png`;
    const url = URL.createObjectURL(blob);
    holder.append(el("img", { class: "poster", src: url, width: 1080, height: 1350, alt: `Poster of your ${s.year} on NTS: ${total.value} ${total.unit}` }));
    // A phone's share menu can also save the picture, so one button does both.
    const file = new File([blob], name, { type: "image/png" });
    actions.prepend(onPhone() && navigator.canShare?.({ files: [file] })
      ? el("button", { type: "button", class: "main", onclick: () => navigator.share({ files: [file] }).catch(() => {}) }, "Share picture")
      : el("a", { class: "button main", href: url, download: name }, "Save picture"));
  });
  return scene("ink", el("div", { class: "split" }, holder, el("div", { class: "end" }, el("h2", {}, "That was your year"), actions, link && link.note)));
}

function reveal() {
  paintBackdrops(document.querySelectorAll(".rise"));
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); seen.unobserve(e.target); }
  }, { threshold: 0.15 });
  document.querySelectorAll(".rise").forEach((s) => seen.observe(s));
}

/* ---------- Start ---------- */

function savedPlays() {
  try {
    const saved = JSON.parse(localStorage.getItem(PLAYS_KEY));
    return saved?.plays?.length ? saved : null;
  } catch { return null; }
}

async function start() {
  if (/^#[jz]=/.test(location.hash)) {
    const { hash } = location;
    history.replaceState(null, "", location.pathname); // keep plays out of the history and copied links
    let data;
    try { data = await decodePayload(hash); } catch { return showStart("That link could not be read. Run it on nts.live again."); }
    if (data?.plays.length) tally("wrappeds");
    try { localStorage.setItem(PLAYS_KEY, JSON.stringify(data)); } catch { /* shown once, not kept */ }
    return showWrapped(data);
  }
  if (isCode(location.hash.slice(1))) return showShared(location.hash.slice(1));
  const saved = savedPlays();
  return saved ? showWrapped(saved) : showStart();
}
addEventListener("hashchange", () => { if (/^#[jz]=/.test(location.hash) || isCode(location.hash.slice(1))) start(); });
if (!/^#[jz]=/.test(location.hash) && performance.getEntriesByType("navigation")[0]?.type !== "reload") tally("visits");
start();
