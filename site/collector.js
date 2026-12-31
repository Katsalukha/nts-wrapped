// Runs on nts.live, in your own browser, only when you start it.
// It only reads. It changes nothing in your NTS account.
(async () => {
  if (location.hostname !== "www.nts.live") return alert("Open your NTS history on nts.live first, then try again.");

  // A blue box that says what is going on.
  const box = document.createElement("div");
  box.style = "position:fixed;z-index:99999;left:16px;bottom:16px;max-width:360px;padding:18px;background:#2340ff;color:#fff;font:600 16px/1.4 sans-serif";
  box.onclick = () => box.remove();
  document.body.append(box);
  box.textContent = "Collecting your plays…";

  try {
    // 1. Find the sign-in that NTS keeps in this browser. Your password is not in it.
    const saved = await new Promise((done) => {
      const open = indexedDB.open("firebaseLocalStorageDb");
      open.onupgradeneeded = () => open.transaction.abort(); // nothing saved, so leave nothing behind
      open.onerror = () => done([]);
      open.onsuccess = () => {
        const rows = open.result.transaction("firebaseLocalStorage").objectStore("firebaseLocalStorage").getAll();
        rows.onsuccess = () => { open.result.close(); done(rows.result); };
      };
    });
    const user = saved.find((row) => row.fbase_key.startsWith("firebase:authUser:"))?.value;
    if (!user) return box.textContent = "You are not signed in to NTS here. Sign in, then try again.";

    // 2. Ask NTS's own database, which Google hosts, for your plays. The sign-in goes nowhere else.
    const ask = async (table, filters, more) => {
      const res = await fetch("https://firestore.googleapis.com/v1/projects/nts-ios-app/databases/(default)/documents:runQuery", {
        method: "POST",
        headers: { Authorization: `Bearer ${user.stsTokenManager.accessToken}` },
        body: JSON.stringify({ structuredQuery: {
          from: [{ collectionId: table }],
          where: { compositeFilter: { op: "AND", filters: filters.map(([fieldPath, op, value]) => ({ fieldFilter: { field: { fieldPath }, op, value } })) } },
          ...more,
        } }),
      });
      if (!res.ok) throw new Error(`NTS answered ${res.status}`);
      return (await res.json()).filter((row) => row.document).map((row) => row.document.fields);
    };
    const linked = await ask("user_devices", [["firebase_user_uid", "EQUAL", { stringValue: user.uid }]]);
    const devices = new Set([user.uid, ...linked.map((d) => d.device_id.stringValue)]);
    const plays = [];
    for (const id of devices) {
      plays.push(...await ask("archive_plays", [
        ["device_id", "EQUAL", { stringValue: id }],
        ["played_at", "GREATER_THAN_OR_EQUAL", { timestampValue: new Date(__YEAR__, 0, 1).toISOString() }],
        ["played_at", "LESS_THAN", { timestampValue: new Date(__YEAR__ + 1, 0, 1).toISOString() }],
      ], { orderBy: [{ field: { fieldPath: "played_at" }, direction: "DESCENDING" }] }));
    }
    if (!plays.length) return box.textContent = "NTS has no archive plays from __YEAR__ for this account.";

    // 3. Open your wrapped with the list of plays: show, episode, when, and for how long.
    // It goes after the # in the address, a part that browsers never send to a server.
    const number = (v) => Number(v?.integerValue ?? v?.doubleValue);
    const list = plays.map((p) => [p.show_alias?.stringValue, p.episode_alias?.stringValue, Date.parse(p.played_at.timestampValue) / 1000,
      number(p.duration_s), number(p.current_position_s), number(p.episode_duration_s)]);
    const zipped = new Blob([JSON.stringify({ v: 2, year: __YEAR__, plays: list })]).stream().pipeThrough(new CompressionStream("gzip"));
    const bytes = new Uint8Array(await new Response(zipped).arrayBuffer());
    location.href = "__APP_URL__#z=" + btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
  } catch (err) {
    box.textContent = `That did not work: ${err.message}. Reload this page and try once more.`;
  }
})();
