import test from "node:test";
import assert from "node:assert/strict";
import { computeStats, possiblyMissed, toListens, tracksHeard } from "../site/lib/stats.js";

const at = (m, d, h = 12, min = 0) => new Date(2026, m - 1, d, h, min).getTime();
const play = (alias, when, seconds, extra = {}) => ({ id: `s/${alias}`, show: "s", alias, at: when, seconds, position: seconds, length: 3600, ...extra });
const episode = (broadcast, extra = {}) => ({ name: "Show", broadcast, place: "London", genres: ["Dub"], moods: [], image: "", tracks: [], ...extra });

test("pausing does not turn one listen into several", () => {
  const listens = toListens([play("a", at(3, 1, 12, 30), 600), play("a", at(3, 1), 900), play("a", at(3, 9), 900)]);
  assert.deepEqual(listens.map((l) => l.seconds), [1500, 900]);
});

test("time that two records share is counted once", () => {
  const listens = toListens([play("a", at(3, 1), 1800), play("a", at(3, 1), 1800), play("a", at(3, 1, 12, 15), 1800)]);
  assert.deepEqual(listens.map((l) => l.seconds), [2700]);
});

test("skips under a minute are dropped, unknown lengths are kept", () => {
  assert.equal(toListens([play("a", at(1, 1), 20)]).length, 0);
  assert.equal(toListens([play("a", at(1, 1), null)]).length, 1);
});

test("one record cannot claim more time than the episode lasts", () => {
  assert.equal(toListens([play("a", at(1, 1), 90000)])[0].seconds, 3600);
});

test("only the tracks in the part that was played are heard", () => {
  const tracks = [{ artist: "A", title: "1", at: 0, length: 300 }, { artist: "B", title: "2", at: 300, length: 300 }, { artist: "C", title: "3", at: 1800, length: 300 }];
  const [l] = toListens([play("a", at(1, 1), 600, { position: 900 })]); // heard 5:00 to 15:00
  assert.deepEqual(tracksHeard(l, { tracks }).map((t) => t.artist), ["B"]);
  const untimed = { tracks: [{ artist: "D", title: "4", at: null, length: null }] };
  assert.equal(tracksHeard(l, untimed).length, 0);
  assert.equal(tracksHeard(toListens([play("a", at(1, 1), 1800)])[0], untimed).length, 1);
});

test("the 2026 filter and the new/old split go by broadcast date", () => {
  const plays = [play("new", at(5, 1), 1800), play("old", at(5, 2), 1800), play("old", at(5, 3), 1800), play("gone", at(5, 9), 1800)];
  const episodes = new Map([["s/new", episode("2026-04-30T10:00:00+00:00")], ["s/old", episode("2014-02-01T10:00:00+00:00")]]);
  const all = computeStats({ plays, episodes, year: 2026 });
  assert.equal(all.seconds, 7200);
  assert.equal(all.newShare, 1 / 3); // the removed episode has no date, so it is left out
  assert.equal(all.oldest.alias, "old");
  assert.equal(all.streak, 3);
  assert.equal(all.months[4], 7200);
  const fresh = computeStats({ plays, episodes, year: 2026, onlyNew: true });
  assert.deepEqual(fresh.episodes.map((e) => e.alias), ["new"]);
});

test("episodes that were only started are counted as sampled", () => {
  const plays = [play("full", at(5, 1), 900), play("full", at(6, 1), 10), play("tried", at(5, 2), 20), play("tried", at(7, 2), 30), play("oldtry", at(5, 3), 5)];
  const episodes = new Map([["s/full", episode("2026-01-05")], ["s/tried", episode("2026-01-05")], ["s/oldtry", episode("2011-01-05")]]);
  const all = computeStats({ plays, episodes, year: 2026 });
  assert.deepEqual([all.episodes.length, all.sampled], [1, 2]);
  assert.equal(computeStats({ plays, episodes, year: 2026, onlyNew: true }).sampled, 1);
});

test("only jumps forward within an episode are possibly missed time", () => {
  const steady = [play("a", at(1, 1), 600), play("a", at(1, 2), 600, { position: 1200 })];
  assert.equal(possiblyMissed(steady), 0);
  assert.equal(possiblyMissed([...steady].reverse()), 0); // order in the data does not matter
  const resumedLater = [play("a", at(1, 1), 600), play("a", at(1, 2), 600, { position: 3000 })]; // 10:00, then from 40:00
  assert.equal(possiblyMissed(resumedLater), 1800);
  const again = [play("a", at(1, 1), 3600), play("a", at(1, 9), 3600)];
  assert.equal(possiblyMissed(again), 0);
  const s = computeStats({ plays: resumedLater, episodes: new Map(), year: 2026 });
  assert.deepEqual([s.seconds, s.missed], [1200, 1800]); // the total itself stays the same
});

test("the weekday habit counts different episodes and ignores weekends", () => {
  // 1 June 2026 is a Monday, 6 June a Saturday.
  const plays = [play("a", at(6, 1, 9), 900), play("b", at(6, 1, 11), 900), play("a", at(6, 1, 20), 900), play("a", at(6, 2), 900), play("c", at(6, 2, 15), 20), play("a", at(6, 6), 900)];
  const { weekdays } = computeStats({ plays, episodes: new Map(), year: 2026 });
  assert.deepEqual(weekdays, { days: 2, perDay: 1.5 });
});

test("each place names its most played show and counts the rest", () => {
  const on = (show, day, seconds) => ({ ...play("e", at(5, day), seconds), id: `${show}/e`, show });
  const plays = [on("a", 1, 600), on("b", 2, 1800), on("c", 3, 900), on("far", 4, 300)];
  const episodes = new Map([["a/e", episode("2026-01-01")], ["b/e", episode("2026-01-01")], ["c/e", episode("2026-01-01")], ["far/e", episode("2026-01-01", { place: "Galway" })]]);
  const { places } = computeStats({ plays, episodes, year: 2026, showNames: new Map([["b", "Bee"], ["far", "Far"]]) });
  assert.deepEqual(places.map((p) => [p.key, p.topShow.name, p.shows]), [["London", "Bee", 3], ["Galway", "Far", 1]]);
});

test("no plays is not an error", () => {
  const s = computeStats({ plays: [], episodes: new Map(), year: 2026 });
  assert.equal(s.listens, 0);
  assert.equal(s.newShare, null);
});

test("artists rank by the episodes they turn up in, not by tracks played", () => {
  const track = (artist, title) => ({ artist, title, at: null, length: null });
  const ep = (...tracks) => ({ ...episode("2026-01-05"), tracks: [track("Theme", "Intro"), ...tracks] });
  const special = Array.from({ length: 20 }, (_, i) => track("Flying Lotus", `Track ${i}`));
  const episodes = new Map([["s/special", ep(...special)], ["s/a", ep(track("Regular", "One"))], ["s/b", ep(track("regular", "Two"))], ["s/c", ep(track("Regular", "Two"))]]);
  const plays = [play("special", at(1, 1), 1800), play("special", at(2, 1), 1800), play("a", at(3, 1), 1800), play("b", at(4, 1), 1800), play("c", at(5, 1), 1800)];
  assert.deepEqual(computeStats({ plays, episodes, year: 2026 }).artists, [{ name: "Regular", episodes: 3, shows: 1, tracks: 2 }]);
});
