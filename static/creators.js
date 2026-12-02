// /creators/: see, search, add, move and remove the X accounts that feed the papers, with suggestions.
// Edits stay in this browser (localStorage "mediabot.creators.v1") until the reader sends them (a pre-filled public
// GitHub issue, or copied text). Public data only: the current lists and a checked public pool, both baked into the
// page. If the reader imported their X follows on /profile/ (stored on this device in mediabot.follows.v1), they
// power "You follow them" suggestions here; they are read in memory and never sent anywhere. docs/creators.md.
(function () {
  "use strict";
  var DATA = JSON.parse(document.getElementById("cr-data").textContent);
  var KEY = "mediabot.creators.v1", FKEY = "mediabot.follows.v1";
  var HRX = /^[A-Za-z0-9_]{1,15}$/;
  var KIND = { voices: "Voice", orgs: "Organisation", restricted: "Non-political posts only" };
  var KIND_HELP = { voices: "A person posting their own thoughts", orgs: "An institution (ranked lower; often headline teasers)", restricted: "Posts a lot of politics, promos or AI talk: only clearly non-political ones pass" };
  var $ = function (id) { return document.getElementById(id); };
  var paper = "field-notes", shown = 4, focus = null, lastAdded = null, saveOk = true;
  var st = loadState();
  var follows = loadFollows();

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function lc(s) { return String(s).toLowerCase(); }
  function loadState() {
    var s = {};
    try { s = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { s = {}; }
    ["field-notes", "signal-seeker"].forEach(function (p) { s[p] = s[p] && typeof s[p] === "object" ? s[p] : {}; });
    s.dismissed = Array.isArray(s.dismissed) ? s.dismissed : [];
    return s;
  }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(st)); saveOk = true; } catch (e) { saveOk = false; banner("This browser wouldn't save your edits. Private browsing can block it. Copy them before you leave.", true); }
  }
  function loadFollows() {
    try { var f = JSON.parse(localStorage.getItem(FKEY) || "{}"); return Array.isArray(f.x) ? f.x : []; } catch (e) { return []; }
  }
  function banner(msg, bad) { var b = $("cr-banner"); b.textContent = msg || ""; b.hidden = !msg; b.className = "ob-banner" + (bad ? " bad" : ""); }

  // ---------- model ----------
  function P() { return DATA.papers[paper]; }
  function laneBy(key) { return P().lanes.filter(function (l) { return l.key === key; })[0]; }
  function laneLabel(key) { var l = laneBy(key); return l ? l.label : key; }
  function isFN() { return paper === "field-notes"; }
  function base() {                    // lower handle -> {h, lane, kind, n, c, t}
    var m = {};
    P().lanes.forEach(function (l) { l.accounts.forEach(function (a) { m[lc(a.h)] = { h: a.h, lane: l.key, kind: a.k || "", n: a.n || "", c: a.c || "", t: a.t || 2 }; }); });
    return m;
  }
  function setIntent(h, to) {          // to = null (remove) or {lane, kind, n?, t?}
    var b = base()[lc(h)], pend = st[paper];
    if (b && to && to.lane === b.lane && (to.kind || "") === b.kind) delete pend[lc(h)];
    else if (!b && !to) delete pend[lc(h)];
    else pend[lc(h)] = { h: b ? b.h : h, to: to };
    persist();
  }
  function effective() {               // [{h, lane, kind, n, c, status: ""|new|moved|gone, from}]
    var b = base(), pend = st[paper], out = [];
    Object.keys(b).forEach(function (k) {
      var x = b[k], p = pend[k], e = { h: x.h, lane: x.lane, kind: x.kind, n: x.n, c: x.c, status: "", from: "" };
      if (p && p.to === null) e.status = "gone";
      else if (p && p.to) { e.status = "moved"; e.from = x.lane; e.lane = p.to.lane; e.kind = p.to.kind || ""; }
      out.push(e);
    });
    Object.keys(pend).forEach(function (k) {
      if (!b[k] && pend[k].to) { var t = pend[k].to; out.push({ h: pend[k].h, lane: t.lane, kind: t.kind || "", n: t.n || "", c: "", status: "new", from: "" }); }
    });
    return out;
  }
  function changes() {
    var b = base(), pend = st[paper], out = [];
    Object.keys(pend).forEach(function (k) {
      var p = pend[k];
      if (b[k] && p.to === null) out.push({ op: "remove", handle: p.h });
      else if (b[k]) { var c = { op: "move", handle: p.h, lane: p.to.lane }; if (isFN()) c.kind = p.to.kind || "voices"; out.push(c); }
      else if (p.to) { var a = { op: "add", handle: p.h, lane: p.to.lane }; if (isFN()) a.kind = p.to.kind || "voices"; else { if (p.to.n) a.name = p.to.n; a.tier = p.to.t || 2; } out.push(a); }
    });
    return out;
  }
  function pendingTotal() { return Object.keys(st["field-notes"]).length + Object.keys(st["signal-seeker"]).length; }
  function exists(h) { var e = effective().filter(function (x) { return lc(x.h) === lc(h) && x.status !== "gone"; })[0]; return e || null; }
  function normHandle(s) {
    s = String(s || "").trim();
    var m = s.match(/^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/@?([^\/?#\s]+)/i);
    if (m) s = m[1];
    s = s.replace(/^@+/, "").trim();
    return HRX.test(s) ? s : "";
  }

  // ---------- rendering ----------
  function renderTabs() {
    var t = $("cr-tabs"); t.textContent = "";
    Object.keys(DATA.papers).forEach(function (k) {
      var b = el("button", "", DATA.papers[k].title); b.type = "button"; b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", k === paper ? "true" : "false");
      b.addEventListener("click", function () { paper = k; shown = 4; focus = null; lastAdded = null; $("cr-add").hidden = true; renderAll(); });
      t.appendChild(b);
    });
  }
  function fillLaneSelect(sel, selected) {
    sel.textContent = "";
    P().lanes.forEach(function (l) { var o = el("option", "", l.label); o.value = l.key; sel.appendChild(o); });
    if (selected) sel.value = selected;
  }
  function fillKindSelect(sel, selected) {
    sel.textContent = "";
    Object.keys(KIND).forEach(function (k) { var o = el("option", "", KIND[k]); o.value = k; sel.appendChild(o); });
    sel.value = selected || "voices";
  }
  function renderLanes() {
    var q = lc($("cr-q").value.trim().replace(/^@/, "")), root = $("cr-lanes"), eff = effective();
    var open = {}; Array.prototype.forEach.call(root.querySelectorAll("details"), function (d) { open[d.dataset.k] = d.open; });
    root.textContent = "";
    P().lanes.forEach(function (l) {
      var rows = eff.filter(function (e) { return e.lane === l.key || (e.status === "gone" && e.lane === l.key); });
      // a moved account also leaves a ghost note in its old lane via the badge; show it only in the new lane
      var live = rows.filter(function (e) { return e.status !== "gone"; }).length;
      var edits = eff.filter(function (e) { return e.status && (e.lane === l.key || e.from === l.key); }).length;
      if (q) rows = rows.filter(function (e) { return lc(e.h).indexOf(q) >= 0 || lc(e.n).indexOf(q) >= 0 || lc(l.label).indexOf(q) >= 0 || lc(e.c).indexOf(q) >= 0; });
      if (q && !rows.length) return;
      var d = el("details", "cr-lane"); d.dataset.k = l.key;
      d.open = q ? true : (open[l.key] != null ? open[l.key] : (lastAdded && lastAdded.lane === l.key));
      var s = el("summary"); s.appendChild(el("span", "", l.label)); s.appendChild(el("span", "ct", live + (live === 1 ? " creator" : " creators") + (edits ? " \u00b7 " + edits + (edits === 1 ? " change" : " changes") : ""))); d.appendChild(s);
      if (l.blurb) d.appendChild(el("p", "blurb", l.blurb));
      var ul = el("ul", "cr-rows");
      if (!rows.length) ul.appendChild(el("li", "cr-empty", "Nobody here yet. Add someone, or pick from the suggestions."));
      rows.sort(function (a, b) { return lc(a.h) < lc(b.h) ? -1 : 1; }).forEach(function (e) { ul.appendChild(row(e)); });
      d.appendChild(ul); root.appendChild(d);
    });
    if (q) followHits(q, root);
    if (q && !root.children.length) root.appendChild(el("p", "cr-empty", "No match in your lists. Press + Add a creator to add @" + (normHandle(q) || q) + "."));
  }
  function followHits(q, root) {       // search the follows stored on this device
    if (!follows.length || q.length < 2) return;
    var have = {}; effective().forEach(function (e) { have[lc(e.h)] = 1; });
    var hits = follows.filter(function (f) { return !have[lc(f[0])] && (lc(f[0]).indexOf(q) >= 0 || lc(f[1] || "").indexOf(q) >= 0); }).slice(0, 5);
    if (!hits.length) return;
    var box = el("div", "cr-card"); box.appendChild(el("p", "why", "From the X follows saved on this device:"));
    hits.forEach(function (f) { box.appendChild(card({ h: f[0], n: f[1] || "", lane: defaultLane(), kind: isFN() ? "restricted" : "", why: "You follow them.", src: "follows" }, true)); });
    root.appendChild(box);
  }
  function defaultLane() { return P().lanes[0].key; }
  function row(e) {
    var li = el("li", "cr-row" + (e.status ? " " + e.status : "")), who = el("div", "who");
    var a = el("a", "h", "@" + e.h); a.href = "https://x.com/" + encodeURIComponent(e.h); a.target = "_blank"; a.rel = "noopener noreferrer"; who.appendChild(a);
    var sub = [];
    if (isFN() && e.kind) sub.push(KIND[e.kind] || e.kind);
    if (e.n && lc(e.n) !== lc(e.h)) sub.push(e.n);
    if (!isFN() && e.c) sub.push(e.c);
    if (e.status === "moved") sub.push("from " + laneLabel(e.from));
    if (sub.length) who.appendChild(el("span", "sub", sub.join(" · ")));
    li.appendChild(who);
    var acts = el("div", "acts");
    if (e.status === "gone") {
      var u = el("button", "rm", "Undo"); u.type = "button"; u.addEventListener("click", function () { delete st[paper][lc(e.h)]; persist(); renderAll(); }); acts.appendChild(u);
    } else {
      var sel = el("select", "cr-sel"); sel.setAttribute("aria-label", "Move @" + e.h);
      var o0 = el("option", "", "Move\u2026"); o0.value = ""; sel.appendChild(o0);
      var g1 = document.createElement("optgroup"); g1.label = "Move to";
      P().lanes.forEach(function (l) { if (l.key !== e.lane) { var o = el("option", "", l.label); o.value = "lane:" + l.key; g1.appendChild(o); } });
      sel.appendChild(g1);
      if (isFN()) {
        var g2 = document.createElement("optgroup"); g2.label = "Change type";
        Object.keys(KIND).forEach(function (k) { if (k !== (e.kind || "voices")) { var o = el("option", "", KIND[k]); o.value = "kind:" + k; g2.appendChild(o); } });
        sel.appendChild(g2);
      }
      sel.addEventListener("change", function () {
        var v = sel.value; if (!v) return;
        var to = { lane: e.lane, kind: e.kind || (isFN() ? "voices" : ""), n: e.n };
        if (v.indexOf("lane:") === 0) to.lane = v.slice(5); else to.kind = v.slice(5);
        var pend = st[paper][lc(e.h)];
        if (pend && pend.to && !base()[lc(e.h)]) pend.to = to, persist(); else setIntent(e.h, to);
        renderAll();
      });
      acts.appendChild(sel);
      var rm = el("button", "rm", "Remove"); rm.type = "button"; rm.setAttribute("aria-label", "Remove @" + e.h);
      rm.addEventListener("click", function () { setIntent(e.h, null); renderAll(); });
      acts.appendChild(rm);
    }
    li.appendChild(acts);
    return li;
  }

  // ---------- suggestions ----------
  function suggestions() {
    var have = {}; effective().forEach(function (e) { if (e.status !== "gone") have[lc(e.h)] = e; });
    var dismissed = {}; st.dismissed.forEach(function (h) { dismissed[lc(h)] = 1; });
    var out = [], seen = {};
    function push(o) { if (have[lc(o.h)] || dismissed[lc(o.h)] || seen[lc(o.h)]) return; seen[lc(o.h)] = 1; out.push(o); }
    P().pool.forEach(function (p) {
      var lab = laneLabel(p.l), like = (p.like || []).filter(function (h) { return have[lc(h)]; }), why, score = 1;
      if (lastAdded && like.indexOf(lastAdded.h) >= 0) { why = "Similar to @" + lastAdded.h + ", which you just added. " + p.b + "."; score = 5; }
      else if (lastAdded && p.l === lastAdded.lane) { why = "Same lane as @" + lastAdded.h + " (" + lab + "). " + p.b + "."; score = 4; }
      else if (like.length) { why = "Similar to " + like.slice(0, 2).map(function (h) { return "@" + h; }).join(" and ") + ", who are on your list. " + p.b + "."; score = 2; }
      else why = "Similar lane: " + lab + ". " + p.b + ".";
      push({ h: p.h, n: p.n, lane: p.l, kind: p.k, why: why, src: "pool", score: score });
    });
    followSuggestions().forEach(function (o) { push(o); });
    if (focus) out = out.filter(function (o) { return o.lane === focus; });
    out.sort(function (a, b) { return b.score - a.score; });
    var per = {}, first = [], rest = [];            // mix lanes: two per lane first
    out.forEach(function (o) { per[o.lane] = (per[o.lane] || 0) + 1; (per[o.lane] <= 2 || focus || lastAdded ? first : rest).push(o); });
    return first.concat(rest);
  }
  var BUCKET_SS = ["Tech & AI", "Investments", "Science & Health", "Worth Reading", null];
  function followSuggestions() {
    if (!follows.length) return [];
    var have = {}; effective().forEach(function (e) { have[lc(e.h)] = 1; });
    var res = [];
    follows.slice().sort(function (a, b) { return (b[2] || 0) - (a[2] || 0); }).forEach(function (f) {
      var h = f[0]; if (!HRX.test(h) || have[lc(h)]) return;
      var b = f[3] == null ? 4 : f[3];
      if (isFN()) { if (b !== 3) return; res.push({ h: h, n: f[1] || "", lane: guessFN(f), kind: "restricted", why: "You follow them (Culture & ideas). Check a few posts first: Field Notes skips politics, so it starts as non-political only.", src: "follows", score: 3 }); }
      else { var sec = BUCKET_SS[b]; if (!sec) return; res.push({ h: h, n: f[1] || "", lane: sec, kind: "", why: "You follow them (" + sec + ").", src: "follows", score: 3 }); }
    });
    return res.slice(0, 40);
  }
  function guessFN() { return "ideas"; }   // the reader picks the lane on the card; Ideas is the broadest
  function card(o, inline) {
    var li = el(inline ? "div" : "li", inline ? "" : "cr-card"), top = el("div", "top");
    var a = el("a", "h", "@" + o.h); a.href = "https://x.com/" + encodeURIComponent(o.h); a.target = "_blank"; a.rel = "noopener noreferrer"; top.appendChild(a);
    top.appendChild(el("span", "cr-tag" + (o.src === "follows" ? " you" : ""), o.src === "follows" ? "You follow them" : "Checked"));
    li.appendChild(top);
    if (o.n && lc(o.n) !== lc(o.h)) li.appendChild(el("div", "n", o.n));
    li.appendChild(el("p", "why", o.why));
    var r = el("div", "row"), sel = el("select", "cr-sel"); sel.setAttribute("aria-label", "Lane for @" + o.h);
    fillLaneSelect(sel, o.lane); r.appendChild(sel);
    var add = el("button", "ob-btn primary", "Add"); add.type = "button";
    add.addEventListener("click", function () {
      var lane = sel.value;
      setIntent(o.h, { lane: lane, kind: isFN() ? (o.kind || "voices") : "", n: o.n });
      lastAdded = { h: o.h, lane: lane }; focus = null; shown = 4;
      banner("Added @" + o.h + " to " + laneLabel(lane) + ". More like it are below.");
      renderAll();
    });
    var no = el("button", "ob-btn quiet", "Not this one"); no.type = "button";
    no.addEventListener("click", function () { st.dismissed.push(o.h); persist(); renderAll(); });
    r.appendChild(add); r.appendChild(no); li.appendChild(r);
    return li;
  }
  function renderSuggestions() {
    var list = suggestions(), ul = $("cr-cards"); ul.textContent = "";
    var head = $("cr-sug-h"), note = $("cr-sug-note");
    head.textContent = lastAdded ? "More like @" + lastAdded.h : (focus ? "Suggested: " + laneLabel(focus) : "Suggested for you");
    var n = [];
    n.push("Real accounts, checked on X " + (DATA.verified || "recently") + ".");
    if (follows.length) n.push("Ones you follow come from the follows saved on this device.");
    else n.push("Import your follows on your profile to see ones you already follow.");
    note.textContent = n.join(" ");
    if (!list.length) ul.appendChild(el("li", "cr-empty", "Nothing new to suggest here. Try another lane."));
    list.slice(0, shown).forEach(function (o) { ul.appendChild(card(o)); });
    $("cr-more").hidden = list.length <= shown;
  }
  function renderBar() {
    var n = pendingTotal(); $("cr-bar").hidden = n === 0;
    $("cr-count").textContent = n + (n === 1 ? " change" : " changes");
    if (!n) $("cr-review").hidden = true;
  }

  // ---------- review / send ----------
  function describe(c) {
    if (c.op === "remove") return "Remove @" + c.handle;
    if (c.op === "move") return "Move @" + c.handle + " to " + laneLabel(c.lane) + (c.kind ? " (" + KIND[c.kind] + ")" : "");
    return "Add @" + c.handle + " to " + laneLabel(c.lane) + (c.kind ? " (" + KIND[c.kind] + ")" : "");
  }
  function payloadFor(p) {
    var save = paper; paper = p; var ch = changes(); paper = save;
    return { v: 1, paper: p, changes: ch };
  }
  function allPayloads() { return Object.keys(DATA.papers).map(payloadFor).filter(function (x) { return x.changes.length; }); }
  function renderReview() {
    var ul = $("cr-changes"); ul.textContent = "";
    Object.keys(DATA.papers).forEach(function (p) {
      var pl = payloadFor(p); if (!pl.changes.length) return;
      var save = paper; paper = p;
      pl.changes.forEach(function (c) {
        var li = el("li"); li.appendChild(el("span", "", DATA.papers[p].title + ": " + describe(c)));
        var u = el("button", "", "Undo"); u.type = "button"; u.addEventListener("click", function () { delete st[p][lc(c.handle)]; persist(); renderAll(); if (pendingTotal()) { $("cr-review").hidden = false; renderReview(); } });
        li.appendChild(u); ul.appendChild(li);
      });
      paper = save;
    });
    var pls = allPayloads();
    var n = pls.reduce(function (s, x) { return s + x.changes.length; }, 0);
    var body = "Applied by the morning routine with `python3 tools/creators.py apply` (one block per paper). Only public handles are in this issue.\n\n" +
      pls.map(function (x) { return "```json\n" + JSON.stringify(x) + "\n```"; }).join("\n\n") + "\n";
    var url = "https://github.com/" + DATA.repo + "/issues/new?labels=" + encodeURIComponent("creator-edits") + "&title=" + encodeURIComponent("Creator edits: " + n + (n === 1 ? " change" : " changes")) + "&body=" + encodeURIComponent(body);
    var send = $("cr-send");
    if (url.length > 7000) { send.removeAttribute("href"); send.setAttribute("aria-disabled", "true"); $("cr-status").textContent = "That's a lot of changes for one link. Use Copy changes and paste them into a new issue."; }
    else { send.href = url; send.removeAttribute("aria-disabled"); $("cr-status").textContent = ""; }
    $("cr-copy").onclick = function () { copy(body, "Copied. Paste it into a new issue on " + DATA.repo + "."); };
    $("cr-copy-cli").onclick = function () { copy(cliText(), "Copied the commands. Run them in the repo."); };
  }
  function cliText() {
    return allPayloads().map(function (pl) {
      var ss = pl.paper === "signal-seeker";
      return pl.changes.map(function (c) {
        var q = function (s) { return /^[\w@.-]+$/.test(s) ? s : "'" + s.replace(/'/g, "'\\''") + "'"; };
        var base = "python3 tools/creators.py " + c.op + " " + c.handle + (c.lane ? " " + q(c.lane) : "") + (c.kind ? " --kind " + c.kind : "") + (ss ? " --paper signal-seeker" : "");
        if (c.op === "add" && ss && c.name) base += " --name " + q(c.name);
        return base;
      }).join("\n");
    }).join("\n");
  }
  function copy(text, ok) {
    var done = function () { $("cr-status").textContent = ok; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
    function fallback() {
      var t = document.createElement("textarea"); t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0"; document.body.appendChild(t); t.select();
      try { document.execCommand("copy"); done(); } catch (e) { $("cr-status").textContent = "Couldn't copy. Select the text in the GitHub issue instead."; }
      document.body.removeChild(t);
    }
  }

  // ---------- add form ----------
  function openAdd() {
    var f = $("cr-add"); f.hidden = false; fillLaneSelect($("cr-lane"), focus || defaultLane()); fillKindSelect($("cr-kind"), "voices");
    $("cr-kind-wrap").hidden = !isFN(); $("cr-name-wrap").hidden = isFN();
    $("cr-kind").onchange = function () { $("cr-kind").title = KIND_HELP[$("cr-kind").value]; };
    $("cr-h").value = ""; $("cr-name").value = ""; $("cr-err").hidden = true; $("cr-h").focus();
    f.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  function submitAdd() {
    var h = normHandle($("cr-h").value), err = $("cr-err");
    if (!h) { err.textContent = "That doesn't look like an X handle. Use letters, numbers or _, 15 characters at most, or paste the profile link."; err.hidden = false; return; }
    var ex = exists(h);
    if (ex) { err.textContent = "@" + ex.h + " is already in " + laneLabel(ex.lane) + ". Use Move on its row instead."; err.hidden = false; return; }
    var lane = $("cr-lane").value;
    setIntent(h, { lane: lane, kind: isFN() ? $("cr-kind").value : "", n: $("cr-name").value.trim().slice(0, 80) });
    lastAdded = { h: h, lane: lane }; focus = null; shown = 4; $("cr-add").hidden = true;
    banner("Added @" + h + " to " + laneLabel(lane) + ". Suggestions below are more like it.");
    renderAll();
    $("cr-sug").scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function renderAll() { renderTabs(); renderSuggestions(); renderLanes(); renderBar(); }
  $("cr-add-open").addEventListener("click", openAdd);
  $("cr-add-cancel").addEventListener("click", function () { $("cr-add").hidden = true; });
  $("cr-add-go").addEventListener("click", submitAdd);
  $("cr-h").addEventListener("keydown", function (e) { if (e.key === "Enter") submitAdd(); });
  $("cr-q").addEventListener("input", renderLanes);
  $("cr-more").addEventListener("click", function () { shown += 4; renderSuggestions(); });
  $("cr-lane").addEventListener("change", function () { focus = $("cr-lane").value; shown = 4; renderSuggestions(); });
  $("cr-review-open").addEventListener("click", function () { $("cr-review").hidden = false; renderReview(); $("cr-review").scrollIntoView({ block: "start", behavior: "smooth" }); });
  $("cr-clear").addEventListener("click", function () { st["field-notes"] = {}; st["signal-seeker"] = {}; persist(); banner("Changes discarded."); renderAll(); });
  renderAll();
  // opening the editor shows suggestions straight away; after an edit the page keeps them in view
})();
