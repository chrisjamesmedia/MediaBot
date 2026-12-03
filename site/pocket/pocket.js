/* Pocket Media. The mix lives in this browser. Follows stay in mediabot.follows.v1.
   Posts come from the morning editions already in the repo. This file never calls X. */
(function (root) {
  "use strict";
  var RECIPE_KEY = "mediabot.pocket.recipe.v1";
  var UI_KEY = "mediabot.pocket.ui.v1";
  var ISSUE = "https://github.com/chrisjamesmedia/MediaBot/issues/new";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function clamp(n, a, b) { n = Math.round(Number(n)); return n < a ? a : n > b ? b : n; }
  function handleOk(h) { return /^[A-Za-z0-9_]{1,15}$/.test(h || ""); }
  function initials(name, handle) {
    var s = String(name || handle || "?").replace(/^@/, "");
    var parts = s.split(/[\s_]+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
    return s.slice(0, 2).toUpperCase();
  }
  function fillOf(h) {
    var n = 0;
    h = String(h || "");
    for (var i = 0; i < h.length; i++) n = (n + h.charCodeAt(i)) % 4;
    return "fill-" + n;
  }
  function safeSrc(s) {
    return /^\.\.\/(field-notes|signal-seeker)\/\d{4}-\d{2}-\d{2}\/images\/[A-Za-z0-9._-]+$/.test(s || "") ? s : "";
  }
  function safeUrl(s) { return /^https:\/\/[^\s<>"]+$/.test(s || "") ? s : ""; }
  function paras(s) {
    return esc(s || "").split(/\n{2,}/).map(function (p) {
      return "<p>" + p.replace(/\n/g, "<br>") + "</p>";
    }).join("");
  }
  function etParts(d) {
    var parts = {};
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York", year: "numeric", month: "short", day: "numeric",
      hour: "numeric", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(d).forEach(function (p) { if (p.type !== "literal") parts[p.type] = p.value; });
    return parts;
  }
  function etKey(d) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  }
  function phrase(prefix, iso, now) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    now = now || new Date();
    var p = etParts(d);
    var hour = Number(p.hour);
    var ap = hour < 12 ? "AM" : "PM";
    var h12 = hour % 12; if (!h12) h12 = 12;
    var hm = h12 + ":" + p.minute;
    var core;
    if (etKey(d) === etKey(now)) {
      var part = hour < 12 ? "this morning" : hour < 18 ? "this afternoon" : hour < 21 ? "this evening" : "tonight";
      core = part + " at " + hm + " ET";
    } else if (etKey(d) === etKey(new Date(now.getTime() - 86400000))) {
      core = "yesterday at " + hm + " " + ap + " ET";
    } else {
      core = p.month + " " + Number(p.day) + (String(p.year) !== String(etParts(now).year) ? ", " + p.year : "") + " at " + hm + " " + ap + " ET";
    }
    return (prefix ? prefix + " " : "") + core;
  }
  function shortDate(iso) {
    if (!iso) return "";
    var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    var d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 17)) : new Date(iso);
    if (isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" }).format(d);
  }

  function hit(hay, kw) {
    var star = kw.slice(-1) === "*";
    var stem = (star ? kw.slice(0, -1) : kw).toLowerCase();
    if (!stem) return false;
    if (stem.indexOf(" ") >= 0) return hay.toLowerCase().indexOf(stem) >= 0;
    var safe = stem.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("\\b" + safe + (star ? "" : "\\b"), "i").test(hay);
  }
  function sectionMeta(id, catalog) {
    if (id === "your-feed") return { id: "your-feed", title: "Your Feed", paper: "", paperName: "", blurb: "Top 4 posts from people who are not in a section.", maxItems: 4, keywords: [], people: [] };
    var list = (catalog && catalog.sections) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return { id: id, title: id, paper: "", paperName: "", blurb: "", maxItems: 4, keywords: [], people: [] };
  }
  function bucketSections(bucket, catalog) {
    var rows = (catalog && catalog.buckets) || [];
    for (var i = 0; i < rows.length; i++) if (rows[i].bucket === bucket) return rows[i].sections || [];
    return [];
  }
  function bestKeyword(person, follow, sections) {
    var hay = ((person && ((person.name || "") + " " + (person.blurb || ""))) || "") + " " + ((follow && follow.name) || "");
    if (!hay.trim()) return null;
    var best = null;
    sections.forEach(function (s) {
      var score = 0;
      (s.keywords || []).forEach(function (kw) { if (hit(hay, String(kw))) score++; });
      if (!score) return;
      var rank = s.paper === "field-notes" ? 0 : 1;
      if (!best || score > best.score || (score === best.score && rank < best.rank)) best = { id: s.id, score: score, rank: rank };
    });
    return best;
  }
  function classify(handle, opts, ctx) {
    opts = opts || {};
    var allow = !!opts.allowAdd;
    var key = String(handle || "").replace(/^@/, "").toLowerCase();
    var person = null, follow = null, i;
    (ctx.catalog.people || []).forEach(function (p) { if (p.handle.toLowerCase() === key) person = p; });
    (ctx.follows || []).forEach(function (f) { if (f.handle.toLowerCase() === key) follow = f; });
    var on = {};
    (ctx.recipe.sections || []).forEach(function (s) { on[s.id] = 1; });
    var lanes = person ? person.lanes : [];
    for (i = 0; i < lanes.length; i++) if (on[lanes[i]]) return pack(lanes[i], "lane", false);
    var buckets = follow ? bucketSections(follow.bucket, ctx.catalog) : [];
    for (i = 0; i < buckets.length; i++) if (on[buckets[i]]) return pack(buckets[i], "follows", false);
    var kw = bestKeyword(person, follow, (ctx.catalog.sections || []).filter(function (s) { return on[s.id]; }));
    if (kw && kw.score >= 2) return pack(kw.id, "bio", false);
    if (allow && lanes.length) return pack(lanes[0], "lane", !on[lanes[0]]);
    if (allow && buckets.length) return pack(buckets[0], "follows", !on[buckets[0]]);
    var kw2 = bestKeyword(person, follow, (ctx.catalog.sections || []).filter(function (s) { return (s.keywords || []).length; }));
    if (allow && kw2 && kw2.score >= 2) return pack(kw2.id, "bio", !on[kw2.id]);
    return pack("your-feed", "feed", false);
    function pack(id, why, add) {
      return { id: id, why: why, add: !!add, paper: id.indexOf("fn:") === 0 ? "field-notes" : id.indexOf("ss:") === 0 ? "signal-seeker" : "" };
    }
  }
  function whyText(c) {
    if (c.why === "lane" && c.paper === "field-notes") return "Their section in Field Notes";
    if (c.why === "lane") return "Their section in Signal Seeker";
    if (c.why === "follows") return "From the group on your follows";
    if (c.why === "bio") return "From words in their bio";
    return "Nothing claimed them, so they stay in Your Feed";
  }
  function allocate(total, weights) {
    var sum = 0, i;
    for (i = 0; i < weights.length; i++) sum += weights[i];
    if (!sum) return weights.map(function () { return 0; });
    var raw = weights.map(function (w) { return total * w / sum; });
    var base = raw.map(function (x) { return Math.floor(x); });
    var used = base.reduce(function (a, b) { return a + b; }, 0);
    var order = raw.map(function (x, idx) { return { i: idx, f: x - base[idx] }; });
    order.sort(function (a, b) { return b.f - a.f || a.i - b.i; });
    for (i = 0; i < total - used; i++) base[order[i].i]++;
    return base;
  }
  function take(pool, minutes, maxItems) {
    if (!minutes || minutes < 1) return [];
    var budget = Math.max(40, Math.round(minutes * 230));
    var out = [], words = 0, per = {};
    function add(it, pin) {
      var pins = 0, rest = 0, h = (it.handle || "").toLowerCase();
      out.forEach(function (x) { if (x.pin) pins++; else rest++; });
      if (pin) { if (pins >= 2) return; }
      else if (rest >= maxItems) return;
      if (h && per[h] >= 2 && !pin) return;
      if (!pin && out.length && words >= budget) return;
      out.push(it);
      words += it.words || 60;
      if (h) per[h] = (per[h] || 0) + 1;
    }
    pool.forEach(function (it) { if (it && it.pin) add(it, true); });
    pool.forEach(function (it) { if (it && !it.pin) add(it, false); });
    return out;
  }
  function claimedMap(recipe) {
    var m = {};
    (recipe.people || []).forEach(function (p) {
      if (p.section && p.section !== "your-feed") m[p.handle.toLowerCase()] = p.section;
    });
    return m;
  }
  function ensureFeed(recipe) {
    var i = -1;
    recipe.sections.forEach(function (s, idx) { if (s.id === "your-feed") i = idx; });
    if (i < 0) recipe.sections.unshift({ id: "your-feed", size: 5 });
    else if (i > 0) recipe.sections.unshift(recipe.sections.splice(i, 1)[0]);
  }
  function rebalance(ctx) {
    ensureFeed(ctx.recipe);
    var on = {};
    ctx.recipe.sections.forEach(function (s) { on[s.id] = 1; });
    ctx.recipe.people.forEach(function (p) {
      if (p.pin && on[p.section]) return;
      p.pin = false;
      p.section = classify(p.handle, { allowAdd: false }, ctx).id;
    });
  }
  function postsFor(meta, minutes, used, ctx) {
    var claimed = claimedMap(ctx.recipe);
    var pool = [], seen = {};
    function push(it) {
      if (!it || seen[it.id] || used[it.id]) return;
      var h = (it.handle || "").toLowerCase();
      if (h && claimed[h] && claimed[h] !== meta.id) return;
      seen[it.id] = 1;
      pool.push(it);
    }
    ctx.recipe.people.filter(function (p) { return p.section === meta.id; }).forEach(function (p) {
      var ids = (ctx.content.byHandle[p.handle.toLowerCase()] || []).slice();
      ids.sort(function (a, b) {
        var A = ctx.content.items[a], B = ctx.content.items[b];
        return ((A && A.section === meta.id) ? 0 : 1) - ((B && B.section === meta.id) ? 0 : 1)
          || String(B && B.date).localeCompare(String(A && A.date));
      });
      ids.slice(0, 2).forEach(function (id) { push(ctx.content.items[id]); });
    });
    (ctx.content.bySection[meta.id] || []).forEach(function (id) { push(ctx.content.items[id]); });
    return take(pool, minutes, meta.maxItems || 4);
  }
  function feedPosts(minutes, used, ctx) {
    var claimed = claimedMap(ctx.recipe);
    var want = {}, pool = [], seen = {};
    ctx.recipe.people.forEach(function (p) { if (p.section === "your-feed") want[p.handle.toLowerCase()] = 1; });
    (ctx.follows || []).forEach(function (f) { if (!claimed[f.handle.toLowerCase()]) want[f.handle.toLowerCase()] = 1; });
    Object.keys(want).forEach(function (h) {
      (ctx.content.byHandle[h] || []).forEach(function (id) {
        var it = ctx.content.items[id];
        if (!it || seen[id] || used[id]) return;
        seen[id] = 1;
        pool.push(it);
      });
    });
    pool.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    return take(pool, minutes, 4);
  }
  function compose(ctx) {
    rebalance(ctx);
    var mins = allocate(ctx.recipe.minutes, ctx.recipe.sections.map(function (s) { return s.size; }));
    var used = {}, parts = [], feed = null;
    ctx.recipe.sections.forEach(function (s, i) {
      var meta = sectionMeta(s.id, ctx.catalog);
      if (s.id === "your-feed") { feed = { minutes: mins[i] }; return; }
      var items = postsFor(meta, mins[i], used, ctx);
      items.forEach(function (it) { used[it.id] = 1; });
      parts.push({ id: s.id, title: meta.title, paperName: meta.paperName || "", blurb: meta.blurb || "", minutes: mins[i], items: items });
    });
    if (feed) {
      var items = feedPosts(feed.minutes, used, ctx);
      parts.unshift({ id: "your-feed", title: "Your Feed", paperName: "", blurb: sectionMeta("your-feed").blurb, minutes: feed.minutes, items: items });
    }
    var words = 0;
    parts.forEach(function (p) { p.items.forEach(function (it) { words += it.words || 0; }); });
    return { format: "mediabot-pocket-edition/1", kind: "preview", made: null, source_built_at: (ctx.content && ctx.content.source_built_at) || "", minutes: ctx.recipe.minutes, words: words, sections: parts };
  }
  function normalizeRecipe(o, catalog, keepPin) {
    if (!o || o.format !== "mediabot-pocket-recipe/1") return null;
    var ids = { "your-feed": 1 };
    ((catalog && catalog.sections) || []).forEach(function (s) { ids[s.id] = 1; });
    var minutes = Math.round(Number(o.minutes));
    if (!(minutes >= 5 && minutes <= 30)) minutes = 12;
    var sections = [], seen = {};
    (Array.isArray(o.sections) ? o.sections : []).forEach(function (s) {
      if (!s || !ids[s.id] || seen[s.id]) return;
      var size = Math.round(Number(s.size));
      seen[s.id] = 1;
      sections.push({ id: s.id, size: size >= 1 && size <= 10 ? size : 5 });
    });
    var rest = sections.filter(function (s) { return s.id !== "your-feed"; });
    var feed = sections.filter(function (s) { return s.id === "your-feed"; });
    sections = (feed.length ? feed : [{ id: "your-feed", size: 5 }]).concat(rest);
    var people = [], ph = {};
    (Array.isArray(o.people) ? o.people : []).forEach(function (p) {
      if (!p || people.length >= 300) return;
      var h = String(p.handle || "").replace(/^@/, "");
      if (!handleOk(h) || ph[h.toLowerCase()]) return;
      ph[h.toLowerCase()] = 1;
      var sec = ids[p.section] ? p.section : "your-feed";
      if (!sections.some(function (s) { return s.id === sec; })) sec = "your-feed";
      people.push({ handle: h, section: sec, pin: keepPin ? !!p.pin : true });
    });
    return { format: "mediabot-pocket-recipe/1", minutes: minutes, updated: "", x: { connected: false, handle: "" }, sections: sections, people: people };
  }
  function publicRecipe(recipe) {
    return {
      format: "mediabot-pocket-recipe/1",
      minutes: recipe.minutes,
      sections: recipe.sections.map(function (s) { return { id: s.id, size: s.size }; }),
      people: recipe.people.map(function (p) { return { handle: p.handle, section: p.section }; })
    };
  }

  root.PocketMedia = {
    allocate: allocate, classify: classify, phrase: phrase, compose: compose,
    normalizeRecipe: normalizeRecipe, publicRecipe: publicRecipe, hit: hit, whyText: whyText
  };
  if (typeof document === "undefined") return;

  var catalog = root.POCKET_CATALOG;
  var content = root.POCKET_CONTENT;
  var recipe, ui, state, toastTimer, pollTimer, drag;

  function blankRecipe() {
    return { format: "mediabot-pocket-recipe/1", minutes: 12, updated: "", x: { connected: false, handle: "" }, sections: [{ id: "your-feed", size: 5 }], people: [] };
  }
  function loadRecipe() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(RECIPE_KEY) || "null"); } catch (e) {}
    var n = o ? normalizeRecipe(o, catalog, true) : null;
    if (!n) return blankRecipe();
    if (o.x && o.x.connected) n.x.connected = true;
    if (o.x && handleOk(String(o.x.handle || "").replace(/^@/, ""))) n.x.handle = String(o.x.handle).replace(/^@/, "");
    return n;
  }
  function saveRecipe() {
    recipe.updated = new Date().toISOString();
    try { localStorage.setItem(RECIPE_KEY, JSON.stringify(recipe)); } catch (e) { toast("This browser wouldn't save the mix."); }
  }
  function loadUi() {
    var o = {};
    try { o = JSON.parse(localStorage.getItem(UI_KEY) || "{}") || {}; } catch (e) {}
    return { theme: o.theme === "light" || o.theme === "dark" ? o.theme : "", onboard: o.onboard >= 0 && o.onboard <= 4 ? o.onboard : 0, waiting: o.waiting || null, sheet: "", query: "", filter: "all", reading: "preview" };
  }
  function saveUi() {
    try { localStorage.setItem(UI_KEY, JSON.stringify({ theme: ui.theme, onboard: ui.onboard, waiting: ui.waiting })); } catch (e) {}
  }
  function followList() {
    if (!root.MediaBotProfile) return [];
    var f = root.MediaBotProfile.loadFollows();
    return (f.x || []).map(function (row) {
      return { handle: row[0], name: row[1] || "", followers: row[2] || 0, bucket: row[3] };
    }).filter(function (r) { return handleOk(r.handle); });
  }
  function liveCtx() {
    return { recipe: recipe, catalog: catalog, content: content, follows: recipe.x.connected ? followList() : [] };
  }
  function personRec(h) {
    h = String(h || "").toLowerCase();
    var found = null;
    catalog.people.forEach(function (p) { if (p.handle.toLowerCase() === h) found = p; });
    return found;
  }
  function followRec(h) {
    h = String(h || "").toLowerCase();
    var found = null;
    followList().forEach(function (f) { if (f.handle.toLowerCase() === h) found = f; });
    return found;
  }
  function canonical(h) {
    var p = personRec(h), f = followRec(h);
    return (p && p.handle) || (f && f.handle) || String(h).replace(/^@/, "");
  }
  function displayName(h) {
    var p = personRec(h), f = followRec(h);
    return (p && p.name) || (f && f.name) || ("@" + canonical(h));
  }
  function findPerson(h) {
    h = String(h).toLowerCase();
    for (var i = 0; i < recipe.people.length; i++) if (recipe.people[i].handle.toLowerCase() === h) return recipe.people[i];
    return null;
  }
  function toast(msg) {
    var el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("on"); }, 2800);
  }
  function sourceBuilt() {
    return (state.latest && state.latest.source_built_at) || content.source_built_at || "";
  }
  function madeAt() {
    if (ui.reading === "made" && state.madeEdition && state.madeEdition.made) return state.madeEdition.made;
    return (state.latest && state.latest.made) || content.source_built_at || "";
  }
  function freshLine() { return phrase("Updated", sourceBuilt()); }
  function madeLine() { return phrase("Last made:", madeAt()); }

  function mark() {
    return '<svg class="mark" viewBox="0 0 40 40" aria-hidden="true"><rect class="mark-bg" width="40" height="40" rx="12"/><rect class="mark-page" x="8" y="9" width="16" height="22" rx="2"/><path class="mark-fold" d="M24 9h8a2 2 0 0 1 2 2v6H24V9z"/><rect class="mark-ribbon" x="22" y="9" width="3.5" height="14" rx="1"/></svg>';
  }
  function themeIcon() {
    var dark = currentTheme() === "dark";
    return dark
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19" stroke="currentColor" stroke-width="2" fill="none"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 14.5A6.5 6.5 0 0 1 9.5 4 7 7 0 1 0 16 14.5z" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  }
  function currentTheme() {
    if (ui.theme) return ui.theme;
    return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  function applyTheme() {
    if (ui.theme) document.documentElement.setAttribute("data-theme", ui.theme);
    else document.documentElement.removeAttribute("data-theme");
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", currentTheme() === "dark" ? "#14110f" : "#f3eee6");
  }
  function mast(extra) {
    return '<header class="mast"><div class="topbar"><a class="brand" href="./">' + mark() +
      '<span class="word"><span class="word-pocket">Pocket</span><span class="word-media">Media</span></span></a>' +
      (extra || "") +
      '<button type="button" class="iconbtn" data-action="theme" aria-label="' + (currentTheme() === "dark" ? "Light mode" : "Dark mode") + '">' + themeIcon() + '</button></div></header>';
  }
  function followBits() {
    var n = followList().length;
    var line, links;
    if (recipe.x.connected && n) {
      line = "Connected" + (recipe.x.handle ? " as @" + recipe.x.handle : "") + " · " + n + " people you follow, on this phone only.";
    } else if (recipe.x.connected) {
      line = "Connected, but no follows are stored on this phone.";
    } else if (n) {
      line = n + " people you follow are already on this phone. One tap keeps them here.";
    } else {
      line = "Pocket never signs in to X. Who you follow stays on this phone.";
    }
    links = recipe.x.connected
      ? '<button type="button" class="btn btn-quiet" data-action="import">Import a different list</button><button type="button" class="btn btn-quiet" data-action="disconnect">Disconnect</button>'
      : '<button type="button" class="btn btn-quiet" data-action="import">Use a follows file or link</button>';
    return { line: line, links: links, ok: !!(recipe.x.connected && n) };
  }
  function connectBlock() {
    var f = followBits();
    var status = '<p class="status' + (f.ok ? " ok" : "") + '" data-region="connect">' + esc(f.line) + "</p>";
    if (ui.onboard === 0) {
      var dots = "";
      for (var i = 0; i < 4; i++) dots += '<i class="' + (i === 0 ? "on" : "") + '"></i>';
      var known = followList().length || recipe.x.connected;
      return '<section class="card tour" data-region="tour"><p class="steps">Step 1 of 4</p><h2>Connect X</h2>' +
        '<p class="lede">Bring in who you follow. Nothing is uploaded, and Pocket never calls the X API.</p>' +
        (known ? status : "") + '<div class="row-actions">' + f.links + '</div><div class="dots" aria-hidden="true">' + dots +
        '</div><button type="button" class="btn btn-quiet" data-action="skip">Skip the tour</button></section>';
    }
    if (ui.onboard < 4) {
      var steps = [
        null,
        ["Pick sections", "Tap a tile to add a chapter. Your Feed stays at the top for people who don't fit a section."],
        ["Set the length", "Choose 5 to 30 minutes. Each section has a size, and they share this time."],
        ["Make my paper", "See the latest morning posts laid out in your mix."]
      ];
      var s = steps[ui.onboard];
      var dots2 = "";
      for (var j = 0; j < 4; j++) dots2 += '<i class="' + (j === ui.onboard ? "on" : "") + '"></i>';
      return '<section class="card tour" data-region="tour"><p class="steps">Step ' + (ui.onboard + 1) + ' of 4</p><h2>' + s[0] + '</h2><p class="lede">' + s[1] + '</p>' +
        status + '<div class="dots" aria-hidden="true">' + dots2 + '</div><button type="button" class="btn btn-quiet" data-action="skip">Skip the tour</button></section>';
    }
    return '<div class="connect-line">' + status + '<div class="row-actions">' + f.links + "</div></div>";
  }
  function pieceTotal(plan) {
    var n = 0;
    (plan.sections || []).forEach(function (s) { n += (s.items && s.items.length) || 0; });
    return n;
  }
  function mixSentence(n) {
    var line = recipe.minutes + " minutes, shared";
    if (n > 0) line += " across " + n + (n === 1 ? " piece" : " pieces");
    return line + ". Making one section bigger shrinks the others.";
  }
  function lengthCard(plan) {
    var pct = ((recipe.minutes - 5) / 25) * 100;
    return '<section class="card length"><p class="kicker">Length</p><p class="length-num"><span id="minutes">' + recipe.minutes + '</span><span>min</span></p>' +
      '<label class="length-slider"><span class="vh">Length of the whole paper, 5 to 30 minutes</span>' +
      '<input id="length" type="range" min="5" max="30" step="1" value="' + recipe.minutes + '" style="--pct:' + pct + '%" aria-valuemin="5" aria-valuemax="30" aria-valuenow="' + recipe.minutes + '" aria-valuetext="' + recipe.minutes + ' minutes"></label>' +
      '<div class="scale"><span>5 min</span><span>30 min</span></div>' +
      '<div class="mix" id="mix" aria-hidden="true">' + barHtml(plan) + '</div>' +
      '<p class="mix-note" id="mix-note">' + esc(mixSentence(pieceTotal(plan))) + '</p></section>';
  }
  function barHtml(plan) {
    var total = recipe.minutes || 1;
    return plan.sections.map(function (s) {
      var color = s.id.indexOf("fn:") === 0 ? "var(--support)" : "var(--accent-bright)";
      return '<span style="width:' + (100 * s.minutes / total) + '%;background:' + color + '"></span>';
    }).join("");
  }
  function chipHtml(p) {
    var name = displayName(p.handle);
    return '<span class="chip"><button type="button" class="chip-name" data-person="' + esc(p.handle) + '"><span class="avatar ' + fillOf(p.handle) + '">' + esc(initials(name, p.handle)) + '</span>' + esc(name) + '</button>' +
      '<button type="button" class="chip-x" data-remove-person="' + esc(p.handle) + '" aria-label="Remove ' + esc(name) + '">×</button></span>';
  }
  function sectionCard(s, plan) {
    var meta = sectionMeta(s.id, catalog);
    var part = null;
    plan.sections.forEach(function (p) { if (p.id === s.id) part = p; });
    var minutes = part ? part.minutes : 0;
    var n = part ? part.items.length : 0;
    var pct = ((s.size - 1) / 9) * 100;
    var stripe = s.id.indexOf("fn:") === 0 ? "var(--support)" : "var(--accent-bright)";
    var people = recipe.people.filter(function (p) { return p.section === s.id; });
    var chips = people.slice(0, 8).map(chipHtml).join("");
    var more = people.length > 8 ? '<span class="lede">+' + (people.length - 8) + ' more</span>' : "";
    var tools = "";
    if (s.id !== "your-feed") {
      tools = '<div class="tools"><button type="button" class="tool" data-up="' + esc(s.id) + '" aria-label="Move ' + esc(meta.title) + ' earlier">↑</button>' +
        '<button type="button" class="tool" data-down="' + esc(s.id) + '" aria-label="Move ' + esc(meta.title) + ' later">↓</button>' +
        '<button type="button" class="tool danger" data-remove-section="' + esc(s.id) + '" aria-label="Remove ' + esc(meta.title) + '">×</button></div>';
    }
    var grip = s.id === "your-feed" ? "" : '<button type="button" class="grip" data-drag="' + esc(s.id) + '" aria-label="Drag to reorder ' + esc(meta.title) + '"><svg width="16" height="22" viewBox="0 0 16 22" aria-hidden="true"><circle cx="5" cy="4" r="1.4" fill="currentColor"/><circle cx="11" cy="4" r="1.4" fill="currentColor"/><circle cx="5" cy="11" r="1.4" fill="currentColor"/><circle cx="11" cy="11" r="1.4" fill="currentColor"/><circle cx="5" cy="18" r="1.4" fill="currentColor"/><circle cx="11" cy="18" r="1.4" fill="currentColor"/></svg></button>';
    var blurb = usefulBlurb(meta);
    var suggests = people.length ? "" : suggestHtml(s.id);
    return '<article class="card section" data-sec="' + esc(s.id) + '" style="--stripe:' + stripe + '"><header class="section-h">' + grip +
      '<div class="section-id"><h2>' + esc(meta.title) + '</h2></div>' + tools + '</header>' +
      (blurb ? '<p class="blurb">' + esc(blurb) + "</p>" : "") +
      '<div class="size-row"><label class="size"><span class="vh">Size of ' + esc(meta.title) + '</span>' +
      '<input type="range" min="1" max="10" step="1" value="' + s.size + '" data-size="' + esc(s.id) + '" style="--pct:' + pct + '%" aria-label="Size of ' + esc(meta.title) + '" aria-valuetext="Size ' + s.size + ', ' + minutes + ' minutes, ' + n + ' pieces"></label>' +
      '<p class="meta"><b data-min>' + minutes + ' min</b> · <b data-pieces>' + n + (n === 1 ? " piece" : " pieces") + '</b></p></div>' +
      (chips ? '<div class="chips">' + chips + more + '</div>' : suggests) + '</article>';
  }
  function usefulBlurb(meta) {
    var b = (meta.blurb || "").replace(/\s+/g, " ").trim();
    if (!b) return "";
    var t = (meta.title || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z]+/g, " ").trim();
    var n = b.toLowerCase().replace(/&/g, "and").replace(/[^a-z]+/g, " ").trim();
    if (!t || n === t) return "";
    return b;
  }
  function suggestHtml(sectionId) {
    var ids = (catalog.suggestions && catalog.suggestions[sectionId]) || [];
    var taken = {};
    recipe.people.forEach(function (p) { taken[p.handle.toLowerCase()] = 1; });
    var picks = [];
    ids.forEach(function (h) {
      if (picks.length >= 3 || taken[String(h).toLowerCase()]) return;
      picks.push(h);
    });
    if (!picks.length) return '<p class="empty">No suggestions in this pool yet.</p>';
    return '<div class="suggest">' + picks.map(function (h) {
      var name = displayName(h);
      return '<button type="button" class="sug" data-suggest="' + esc(h) + '" data-into="' + esc(sectionId) + '">+ ' + esc(name) + "</button>";
    }).join("") + "</div>";
  }
  function dock() {
    if (ui.waiting) return { primary: { action: "check", label: "Check for the edition", disabled: false }, note: "Making your edition, usually a few minutes." };
    if (ui.onboard === 0) return { primary: { action: "connect", label: "Connect X" }, note: "Who you follow stays on this phone." };
    if (ui.onboard === 1) {
      if (recipe.sections.length > 1) return { primary: { action: "next", label: "Next" }, note: "You can add more sections any time." };
      return { primary: { action: "add-section", label: "Add a section" }, note: "Tap a tile to add it to the paper." };
    }
    if (ui.onboard === 2) return { primary: { action: "next", label: "Next" }, note: "The sizes below share these minutes." };
    if (ui.onboard === 3) return { primary: { action: "make-paper", label: "Make my paper" }, note: "Lays out the latest morning posts in your mix." };
    return {
      primary: { action: "make-paper", label: "Make my paper" },
      minor: { action: "make-now", label: "Make one now" },
      note: "Make one now asks for a fresh edition. Usually a few minutes."
    };
  }
  function dockHtml() {
    var d = dock();
    return '<div class="dock" data-region="dock"><button type="button" class="btn btn-primary" data-action="' + d.primary.action + '"' + (d.primary.disabled ? " disabled" : "") + '>' + esc(d.primary.label) + '</button>' +
      (d.minor ? '<button type="button" class="btn btn-quiet dock-minor" data-action="' + d.minor.action + '">' + esc(d.minor.label) + '</button>' : "") +
      (d.note ? '<p class="dock-note">' + esc(d.note) + '</p>' : "") + '</div>';
  }
  function makingHtml() {
    if (!ui.waiting) return "";
    var link = ui.waiting.url ? '<p><a href="' + esc(ui.waiting.url) + '" target="_blank" rel="noopener">If no tab opened, open the note</a></p>' : "";
    return '<div class="making" role="status" data-region="making"><strong>Making your edition, usually a few minutes.</strong><p>This page checks for it on its own. Pocket is not calling X. When the edition is published, it shows up here.</p>' + link + '<p><button type="button" class="btn btn-ghost" data-action="check">Check now</button></p></div>';
  }
  function builder(plan) {
    var sections = recipe.sections.map(function (s) { return sectionCard(s, plan); }).join("");
    var empty = recipe.sections.length < 2 ? '<div class="card empty"><p>Your paper is just Your Feed so far.</p><p>Add a section to give it chapters.</p></div>' : "";
    var tools = '<p class="row-actions"><button type="button" class="btn btn-ghost" data-action="add-section">Add a section</button><button type="button" class="btn btn-ghost" data-action="add-people">Add people</button></p>' +
      '<p class="row-actions"><button type="button" class="btn btn-quiet" data-action="export">Export recipe</button><button type="button" class="btn btn-quiet" data-action="import-recipe">Import recipe</button></p>' +
      '<p class="lede">The recipe file is sections, sizes, and handles. It is not your follow list.</p>';
    return '<div class="app" data-region="builder">' + mast("") +
      '<div class="studio"><div class="rail">' + makingHtml() + connectBlock() +
      '<p class="fresh" data-fresh>' + esc(freshLine()) + '</p><p class="made" data-made>' + esc(madeLine()) + '</p>' +
      lengthCard(plan) + dockHtml() + '</div><div data-region="sections">' + sections + empty + tools + '</div></div></div>';
  }

  function pieceHtml(it) {
    var bits = [];
    if (it.title && it.type !== "post") bits.push("<h3>" + esc(it.title) + "</h3>");
    var who = [];
    if (it.author) who.push(esc(it.author));
    if (it.handle) who.push("@" + esc(it.handle));
    if (it.paperName) who.push(esc(it.paperName));
    var sd = shortDate(it.date);
    if (sd) who.push(esc(sd));
    if (who.length) bits.push('<p class="byline">' + who.join(" · ") + "</p>");
    var src = safeSrc(it.image);
    if (src) bits.push('<figure><img src="' + src + '" alt="' + esc(it.imageAlt || "") + '">' + (it.credit ? "<figcaption>" + esc(it.credit) + "</figcaption>" : "") + "</figure>");
    if (it.text) bits.push('<div class="prose">' + paras(it.text) + "</div>");
    if (it.quoted && it.quoted.text) bits.push('<blockquote class="quoted">' + paras(it.quoted.text) + "<footer>" + esc(it.quoted.author || "") + (it.quoted.handle ? " @" + esc(it.quoted.handle) : "") + "</footer></blockquote>");
    if (it.work) bits.push('<p class="byline">' + esc(it.work) + "</p>");
    var url = safeUrl(it.url);
    if (url) bits.push('<p class="byline"><a class="source-link" href="' + esc(url) + '">Source</a></p>');
    if (it.answer) bits.push("<details><summary>Show the answer</summary>" + paras(it.answer) + "</details>");
    return '<div class="piece">' + bits.join("") + "</div>";
  }
  function paper(ed) {
    var preview = !ed || ed.kind === "preview" || !ed.made;
    var onHand = ed.words ? Math.max(1, Math.round(ed.words / 230)) : 0;
    var lede = preview
      ? (onHand ? "A preview from the latest morning edition, in your mix. About " + onHand + " min on hand. You asked for " + recipe.minutes + ". Make one now sends only the handles you added, not the whole follow list." : "No posts on hand for this mix yet. Add a section, or connect X.")
      : "This is the edition that was made for you.";
    var body = (ed.sections || []).map(function (s) {
      var items = (s.items || []).map(pieceHtml).join("");
      var empty = s.id === "your-feed"
        ? "Your Feed holds the top 4 posts from people you follow who are not in a section. Nothing qualified this time."
        : "Nothing from this morning landed in this section.";
      return '<section class="sec" id="sec-' + esc(s.id) + '"><h2>' + esc(s.title) + '</h2><p class="sec-meta">' + s.minutes + " min · " + (s.items || []).length + " pieces</p>" + (items || '<p class="empty">' + empty + "</p>") + "</section>";
    }).join("");
    var primary = ui.waiting
      ? '<p class="status">Making your edition, usually a few minutes.</p>'
      : '<button type="button" class="btn btn-quiet dock-minor" data-action="make-now">Make one now</button><p class="dock-note">Asks for a fresh edition. Usually a few minutes.</p>';
    return '<div class="app"><header class="mast"><div class="topbar"><a class="brand" href="./">' + mark() +
      '<span class="word"><span class="word-pocket">Pocket</span><span class="word-media">Media</span></span></a>' +
      '<button type="button" class="btn btn-quiet" data-action="back">Edit the mix</button>' +
      '<button type="button" class="iconbtn" data-action="theme" aria-label="Toggle color mode">' + themeIcon() + '</button></div></header>' +
      '<article class="paper-wrap" data-region="paper">' + makingHtml() +
      '<header class="paper-top"><p class="kicker">' + (preview ? "Preview" : "Edition") + '</p><h1>Your paper</h1>' +
      '<p class="fresh" data-fresh>' + esc(freshLine()) + '</p><p class="made" data-made>' + esc(madeLine()) + '</p>' +
      '<p class="lede">' + lede + "</p>" + primary +
      '<p class="dock-note">Posts are from the latest Field Notes and Signal Seeker editions. Pocket did not call X.</p></header>' +
      body + '<p class="fin">That’s the paper.</p></article></div>';
  }

  function faces(handles) {
    return '<span class="faces">' + handles.slice(0, 4).map(function (h) {
      var name = displayName(h);
      return '<span class="face ' + fillOf(h) + '">' + esc(initials(name, h)) + "</span>";
    }).join("") + "</span>";
  }
  function sheetSections() {
    var chips = '<ul class="filters"><li><button type="button" data-filter="all" class="' + (ui.filter === "all" ? "on" : "") + '">All</button></li>' +
      '<li><button type="button" data-filter="field-notes" class="' + (ui.filter === "field-notes" ? "on" : "") + '">Field Notes</button></li>' +
      '<li><button type="button" data-filter="signal-seeker" class="' + (ui.filter === "signal-seeker" ? "on" : "") + '">Signal Seeker</button></li></ul>';
    var tiles = catalog.sections.map(function (s) {
      var on = recipe.sections.some(function (x) { return x.id === s.id; });
      return '<button type="button" class="tile" data-add-section="' + esc(s.id) + '" data-paper="' + esc(s.paper) + '" aria-pressed="' + on + '">' +
        '<span class="tile-mark ' + (s.paper === "field-notes" ? "fill-1" : "fill-0") + '">' + esc(s.title.charAt(0)) + '</span>' +
        '<span class="tile-kicker">' + esc(s.paperName) + '</span><span class="tile-title">' + esc(s.title) + '</span>' +
        '<span class="why">' + esc(s.blurb) + "</span>" + faces(s.people || []) +
        '<span class="pill">' + (on ? "Added" : "Add") + "</span></button>";
    }).join("");
    return sheetFrame("Add a section", '<p class="lede">Tap a tile to add it. Tap again to take it out. Your Feed always stays.</p>' + chips + '<div class="tiles" id="tiles">' + tiles + "</div>");
  }
  function bucketLabel(b) {
    var rows = catalog.buckets || [];
    for (var i = 0; i < rows.length; i++) if (rows[i].bucket === b) return rows[i].label;
    return "";
  }
  function sheetPeople() {
    var follows = recipe.x.connected ? followList().slice().sort(function (a, b) { return b.followers - a.followers; }) : [];
    var followSet = {};
    follows.forEach(function (f) { followSet[f.handle.toLowerCase()] = f; });
    var cards = [];
    function card(h, name, blurb, follow, paper) {
      var c = classify(h, { allowAdd: true }, liveCtx());
      var meta = sectionMeta(c.id, catalog);
      var added = !!findPerson(h);
      var pill = added ? "Added · " + meta.title : (c.add && c.id !== "your-feed" ? "Adds " + meta.title : meta.title);
      var group = follow ? "You follow" + (bucketLabel(follow.bucket) ? " · " + bucketLabel(follow.bucket) : "") : "";
      return '<button type="button" class="person" data-person-card="' + esc(h) + '" data-add="' + esc(h) + '" data-paper="' + esc(paper || "") + '" data-follow="' + (follow ? "1" : "0") + '" data-blob="' + esc((name + " " + h + " " + (blurb || "")).toLowerCase()) + '" aria-pressed="' + added + '">' +
        '<span class="avatar ' + fillOf(h) + '">' + esc(initials(name, h)) + '</span>' +
        '<span class="person-name">' + esc(name || ("@" + h)) + '</span><span class="person-handle">@' + esc(h) + "</span>" +
        (group ? '<span class="why">' + esc(group) + "</span>" : "") +
        '<span class="pill">' + esc(pill) + '</span><span class="why">' + esc(whyText(c)) + "</span></button>";
    }
    follows.forEach(function (f) {
      var p = personRec(f.handle);
      var paper = p && p.lanes[0] && p.lanes[0].indexOf("fn:") === 0 ? "field-notes" : (p ? "signal-seeker" : "");
      cards.push(card(f.handle, f.name || (p && p.name) || "", (p && p.blurb) || "", f, paper));
    });
    catalog.people.forEach(function (p) {
      if (followSet[p.handle.toLowerCase()]) return;
      cards.push(card(p.handle, p.name, p.blurb, null, p.lanes[0] && p.lanes[0].indexOf("fn:") === 0 ? "field-notes" : "signal-seeker"));
    });
    var filters = '<ul class="filters"><li><button type="button" data-filter="all" class="' + (ui.filter === "all" ? "on" : "") + '">All</button></li>' +
      (follows.length ? '<li><button type="button" data-filter="follows" class="' + (ui.filter === "follows" ? "on" : "") + '">You follow</button></li>' : "") +
      '<li><button type="button" data-filter="field-notes" class="' + (ui.filter === "field-notes" ? "on" : "") + '">Field Notes</button></li>' +
      '<li><button type="button" data-filter="signal-seeker" class="' + (ui.filter === "signal-seeker" ? "on" : "") + '">Signal Seeker</button></li></ul>';
    var note = follows.length > 40 ? '<p class="lede" id="follow-note">Showing the 40 largest follows. Search to find anyone.</p>' : "";
    return sheetFrame("Add people", '<p class="lede">Tap someone and they file themselves into the matching section. Tap a chip in the mix to move them.</p>' +
      '<input id="q" class="search" placeholder="Search names and handles" value="' + esc(ui.query) + '" autocomplete="off">' +
      filters + note + '<div class="tiles" id="people">' + cards.join("") + "</div>");
  }
  function sheetConnect() {
    return sheetFrame("Connect X", '<p class="lede">X sign-in can’t run on a static page, and Pocket will not call the X API. Use the free follows import: open your private link, paste it, or choose the file. It is read in this browser and never uploaded.</p>' +
      '<label class="file">Choose follows file<input id="file" type="file" accept="application/json,.json" hidden></label>' +
      '<label class="lede" for="paste">Or paste a private link or JSON</label><textarea id="paste" class="paste" placeholder="https://…/pocket/#xf=… or {&quot;follows&quot;:[…]}"></textarea>' +
      '<p><button type="button" class="btn btn-primary" data-action="read-paste">Use this list</button></p>' +
      (recipe.x.connected ? '<p><button type="button" class="btn btn-quiet" data-action="forget">Remove follows from this phone</button></p>' : ""));
  }
  function sheetFrame(title, body) {
    return '<div class="sheet-back" data-action="close-sheet"></div><div class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><div class="sheet-h"><h2>' + esc(title) + '</h2><button type="button" class="iconbtn" data-action="close-sheet" aria-label="Close">×</button></div><div class="sheet-body">' + body + "</div></div>";
  }
  function sheet() {
    if (ui.sheet === "sections") return sheetSections();
    if (ui.sheet === "people") return sheetPeople();
    if (ui.sheet === "connect") return sheetConnect();
    return "";
  }

  function render(opt) {
    var y = window.scrollY;
    var box = document.querySelector(".sheet-body");
    var st = box ? box.scrollTop : 0;
    var plan = compose(liveCtx());
    state.plan = plan;
    var reading = location.hash === "#paper";
    var html;
    if (reading) {
      var ed = ui.reading === "made" && state.madeEdition ? state.madeEdition : plan;
      html = paper(ed);
    } else html = builder(plan);
    document.getElementById("app").innerHTML = html;
    if (!reading && ui.sheet) document.getElementById("app").insertAdjacentHTML("beforeend", sheet());
    applyPeopleFilter();
    applySectionFilter();
    var box2 = document.querySelector(".sheet-body");
    if (box2) box2.scrollTop = st;
    if (opt && opt.top) window.scrollTo(0, 0);
    else if (!reading) window.scrollTo(0, y);
    if (ui.focusSheet) {
      var q = document.getElementById("q") || document.getElementById("paste");
      if (q) q.focus();
      ui.focusSheet = false;
    }
  }
  function paintPlan() {
    var plan = compose(liveCtx());
    state.plan = plan;
    var minutes = document.getElementById("minutes");
    if (minutes) minutes.textContent = String(recipe.minutes);
    var len = document.getElementById("length");
    if (len) {
      len.style.setProperty("--pct", ((recipe.minutes - 5) / 25 * 100) + "%");
      len.setAttribute("aria-valuenow", String(recipe.minutes));
      len.setAttribute("aria-valuetext", recipe.minutes + " minutes");
    }
    plan.sections.forEach(function (part) {
      var card = document.querySelector('[data-sec="' + part.id + '"]');
      if (!card) return;
      var min = card.querySelector("[data-min]");
      var pcs = card.querySelector("[data-pieces]");
      if (min) min.textContent = part.minutes + " min";
      if (pcs) pcs.textContent = part.items.length + (part.items.length === 1 ? " piece" : " pieces");
      var range = card.querySelector("input[type=range]");
      if (range) {
        var sec = null;
        recipe.sections.forEach(function (s) { if (s.id === part.id) sec = s; });
        if (sec) range.style.setProperty("--pct", ((sec.size - 1) / 9 * 100) + "%");
        range.setAttribute("aria-valuetext", "Size " + (sec ? sec.size : "") + ", " + part.minutes + " minutes, " + part.items.length + " pieces");
      }
    });
    var mix = document.getElementById("mix");
    if (mix) mix.innerHTML = barHtml(plan);
    var note = document.getElementById("mix-note");
    if (note) {
      var shown = 0;
      document.querySelectorAll("[data-pieces]").forEach(function (el) { shown += parseInt(el.textContent, 10) || 0; });
      note.textContent = mixSentence(shown);
    }
    paintTimes();
  }
  function paintTimes() {
    document.querySelectorAll("[data-fresh]").forEach(function (el) { el.textContent = freshLine(); });
    document.querySelectorAll("[data-made]").forEach(function (el) { el.textContent = madeLine(); });
  }
  function applyPeopleFilter() {
    var q = (ui.query || "").trim().toLowerCase();
    var shown = 0;
    document.querySelectorAll("[data-person-card]").forEach(function (el) {
      var blob = el.getAttribute("data-blob") || "";
      var follow = el.getAttribute("data-follow") === "1";
      var paper = el.getAttribute("data-paper") || "";
      var ok = !q || blob.indexOf(q) >= 0;
      if (ui.filter === "follows") ok = ok && follow;
      else if (ui.filter === "field-notes" || ui.filter === "signal-seeker") ok = ok && paper === ui.filter;
      if (ok && follow && !q && ui.filter === "all") {
        shown++;
        if (shown > 40) ok = false;
      }
      el.hidden = !ok;
    });
  }
  function applySectionFilter() {
    if (ui.sheet !== "sections") return;
    document.querySelectorAll("[data-add-section]").forEach(function (el) {
      var paper = el.getAttribute("data-paper");
      el.hidden = ui.filter !== "all" && paper !== ui.filter;
    });
  }

  function openSheet(name) {
    ui.sheet = name;
    ui.focusSheet = true;
    if (name !== "people") ui.query = "";
    if (name === "sections" && ui.filter === "follows") ui.filter = "all";
    render();
  }
  function addSection(id) {
    if (id === "your-feed") return;
    if (recipe.sections.some(function (s) { return s.id === id; })) { removeSection(id); return; }
    recipe.sections.push({ id: id, size: 5 });
    rebalance(liveCtx());
    saveRecipe();
    render();
    toast(sectionMeta(id, catalog).title + " added");
  }
  function removeSection(id) {
    if (id === "your-feed") return;
    recipe.sections = recipe.sections.filter(function (s) { return s.id !== id; });
    recipe.people.forEach(function (p) { if (p.section === id) p.pin = false; });
    rebalance(liveCtx());
    saveRecipe();
    render();
  }
  function moveSection(id, dir) {
    var i = -1;
    recipe.sections.forEach(function (s, idx) { if (s.id === id) i = idx; });
    var j = i + dir;
    if (i < 1 || j < 1 || j >= recipe.sections.length) return;
    var row = recipe.sections.splice(i, 1)[0];
    recipe.sections.splice(j, 0, row);
    saveRecipe();
    render();
  }
  function placeSection(id, beforeId, after) {
    if (!id || id === "your-feed" || id === beforeId) return;
    var row = null;
    recipe.sections = recipe.sections.filter(function (s) { if (s.id === id) { row = s; return false; } return true; });
    if (!row) return;
    var idx = recipe.sections.length;
    if (beforeId) recipe.sections.forEach(function (s, i) { if (s.id === beforeId) idx = i; });
    if (after) idx += 1;
    if (idx < 1) idx = 1;
    recipe.sections.splice(idx, 0, row);
    saveRecipe();
    render();
  }
  function addPerson(h) {
    h = canonical(h);
    if (findPerson(h)) {
      recipe.people = recipe.people.filter(function (p) { return p.handle.toLowerCase() !== h.toLowerCase(); });
      saveRecipe();
      render();
      toast("Removed " + displayName(h));
      return;
    }
    var c = classify(h, { allowAdd: true }, liveCtx());
    if (c.add && c.id !== "your-feed" && !recipe.sections.some(function (s) { return s.id === c.id; })) recipe.sections.push({ id: c.id, size: 5 });
    recipe.people.push({ handle: h, section: c.id, pin: false });
    rebalance(liveCtx());
    saveRecipe();
    render();
    toast(displayName(h) + " filed under " + sectionMeta(c.id, catalog).title);
  }
  function addSuggested(h, sectionId) {
    h = canonical(h);
    if (!sectionId || findPerson(h)) return;
    if (sectionId !== "your-feed" && !recipe.sections.some(function (s) { return s.id === sectionId; })) recipe.sections.push({ id: sectionId, size: 5 });
    recipe.people.push({ handle: h, section: sectionId, pin: true });
    saveRecipe();
    render();
    toast(displayName(h) + " added to " + sectionMeta(sectionId, catalog).title);
  }
  function cyclePerson(h) {
    var p = findPerson(h);
    if (!p) return;
    var ids = recipe.sections.map(function (s) { return s.id; });
    var i = ids.indexOf(p.section);
    p.section = ids[(i + 1) % ids.length];
    p.pin = true;
    saveRecipe();
    render();
    toast(displayName(h) + " moved to " + sectionMeta(p.section, catalog).title);
  }
  function connectTap() {
    var list = followList();
    if (list.length) {
      recipe.x.connected = true;
      var prof = root.MediaBotProfile && root.MediaBotProfile.load();
      if (prof && prof.accounts && prof.accounts.x && prof.accounts.x.handle) recipe.x.handle = prof.accounts.x.handle;
      if (ui.onboard === 0) ui.onboard = 1;
      saveRecipe();
      saveUi();
      render();
      toast("Connected. " + list.length + " people you follow are on this phone.");
      return;
    }
    openSheet("connect");
  }
  function storeFollows(r) {
    var follows = root.MediaBotProfile.loadFollows();
    follows.x = r.list;
    follows.x_at = new Date().toISOString();
    if (r.crowd && r.crowd.length) follows.x_crowd = r.crowd;
    if (!root.MediaBotProfile.saveFollows(follows)) { toast("This browser wouldn't save the list."); return; }
    if (r.me) {
      var p = root.MediaBotProfile.load() || root.MediaBotProfile.blank();
      if (!p.accounts.x.handle) { p.accounts.x.handle = r.me; root.MediaBotProfile.save(p); }
      recipe.x.handle = r.me;
    }
    recipe.x.connected = true;
    if (ui.onboard === 0) ui.onboard = 1;
    ui.sheet = "";
    saveRecipe();
    saveUi();
    if (location.hash.indexOf("xf=") >= 0) history.replaceState(null, "", location.pathname + location.search);
    render();
    toast("Connected. " + r.list.length + " people you follow are on this phone.");
  }
  function readImportText(text) {
    text = String(text || "").trim();
    if (!text) return;
    if (text.indexOf("xf=") >= 0) {
      root.MediaBotProfile.decodeXFragment(text).then(function (o) {
        var r = root.MediaBotProfile.readXFollows(o);
        if (!r) { toast("That link didn't include a follows list."); return; }
        storeFollows(r);
      }).catch(function (e) {
        toast(e && e.message === "nozip" ? "This browser can't open that compressed link." : "That link didn't work.");
      });
      return;
    }
    try {
      var r2 = root.MediaBotProfile.readXFollows(JSON.parse(text));
      if (!r2) { toast("That doesn't look like a follows file or link."); return; }
      storeFollows(r2);
    } catch (e) { toast("That doesn't look like a follows file or link."); }
  }
  function issueBuilt() {
    var out = publicRecipe(recipe);
    var body = ["Pocket request", "", "Recipe:", "```json", JSON.stringify(out, null, 2), "```", "", "Asked at: " + new Date().toISOString(), "", "---", "From: Pocket Media (https://chrisjamesmedia.github.io/MediaBot/pocket/)", "This note is public. It lists handles only, never a follow list.", "Only issues opened by chrisjamesmedia are built."].join("\n");
    var title = "Pocket request: " + out.minutes + " min";
    var url = ISSUE + "?template=pocket-request.md&labels=pocket-request&title=" + encodeURIComponent(title) + "&body=" + encodeURIComponent(body);
    return { url: url, body: body, title: title };
  }
  function makeNow() {
    var built = issueBuilt();
    var url = built.url;
    if (url.length > 7000) {
      try { navigator.clipboard && navigator.clipboard.writeText(built.body); } catch (e) {}
      url = ISSUE + "?template=pocket-request.md&labels=pocket-request&title=" + encodeURIComponent(built.title) + "&body=" + encodeURIComponent("Pocket request\n\nRecipe:\n\nPaste the recipe from your clipboard under Recipe. Handles only.\n");
      toast("The recipe is on your clipboard. Paste it into the note.");
    }
    var a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    ui.waiting = { baseline: (state.latest && state.latest.made) || content.source_built_at || "", since: new Date().toISOString(), url: url };
    saveUi();
    ui.reading = "preview";
    if (location.hash !== "#paper") location.hash = "#paper";
    else render({ top: true });
    startPoll();
  }
  function checkLatest() {
    return fetch("editions/latest.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }).then(function (latest) {
      if (!latest || latest.format !== "mediabot-pocket-latest/1") return;
      state.latest = latest;
      var arrived = ui.waiting && latest.made && latest.made !== ui.waiting.baseline && Date.parse(latest.made) > Date.parse(ui.waiting.baseline);
      if (ui.waiting && Date.now() - Date.parse(ui.waiting.since) > 2 * 3600 * 1000 && !arrived) {
        ui.waiting = null;
        saveUi();
        stopPoll();
        toast("No new edition landed. You can try Make one now again.");
        render();
        return;
      }
      if (!(latest.file && /^[A-Za-z0-9._-]+\.json$/.test(latest.file))) {
        if (arrived) { ui.waiting = null; saveUi(); stopPoll(); toast("Your edition is ready."); render({ top: true }); }
        else paintTimes();
        return;
      }
      return fetch("editions/" + latest.file + "?t=" + Date.now(), { cache: "no-store" }).then(function (r) {
        if (!r.ok) throw new Error("edition");
        return r.json();
      }).then(function (ed) {
        if (ed && ed.format === "mediabot-pocket-edition/1") state.madeEdition = ed;
        if (arrived) {
          ui.waiting = null;
          saveUi();
          stopPoll();
          ui.reading = "made";
          toast("Your edition is ready.");
          if (location.hash !== "#paper") location.hash = "#paper";
          else render({ top: true });
          return;
        }
        paintTimes();
      });
    }).catch(function () {});
  }
  function startPoll() { if (!pollTimer) pollTimer = setInterval(checkLatest, 15000); }
  function stopPoll() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }

  function onClick(e) {
    if (suppressClick) { suppressClick = false; return; }
    var t = e.target.closest("[data-action], [data-add-section], [data-add], [data-suggest], [data-remove-section], [data-remove-person], [data-up], [data-down], [data-person], [data-filter]");
    if (!t) return;
    var action = t.getAttribute("data-action");
    if (t.hasAttribute("data-add-section")) { addSection(t.getAttribute("data-add-section")); return; }
    if (t.hasAttribute("data-add")) { addPerson(t.getAttribute("data-add")); return; }
    if (t.hasAttribute("data-suggest")) { addSuggested(t.getAttribute("data-suggest"), t.getAttribute("data-into")); return; }
    if (t.hasAttribute("data-remove-section")) { removeSection(t.getAttribute("data-remove-section")); return; }
    if (t.hasAttribute("data-remove-person")) {
      var h = t.getAttribute("data-remove-person");
      recipe.people = recipe.people.filter(function (p) { return p.handle.toLowerCase() !== h.toLowerCase(); });
      saveRecipe();
      render();
      return;
    }
    if (t.hasAttribute("data-up")) { moveSection(t.getAttribute("data-up"), -1); return; }
    if (t.hasAttribute("data-down")) { moveSection(t.getAttribute("data-down"), 1); return; }
    if (t.hasAttribute("data-person") && !t.hasAttribute("data-remove-person")) { cyclePerson(t.getAttribute("data-person")); return; }
    if (t.hasAttribute("data-filter")) {
      ui.filter = t.getAttribute("data-filter");
      document.querySelectorAll(".filters button").forEach(function (b) { b.classList.toggle("on", b === t); });
      applyPeopleFilter();
      applySectionFilter();
      return;
    }
    if (action === "theme") {
      ui.theme = currentTheme() === "dark" ? "light" : "dark";
      saveUi();
      applyTheme();
      render();
      return;
    }
    if (action === "skip") { ui.onboard = 4; saveUi(); render(); return; }
    if (action === "next") { ui.onboard = Math.min(4, ui.onboard + 1); saveUi(); render(); return; }
    if (action === "connect") { connectTap(); return; }
    if (action === "import") { openSheet("connect"); return; }
    if (action === "import-recipe") { document.getElementById("recipe-file").click(); return; }
    if (action === "add-section") { openSheet("sections"); return; }
    if (action === "add-people") { openSheet("people"); return; }
    if (action === "close-sheet") { ui.sheet = ""; render(); return; }
    if (action === "disconnect") { recipe.x.connected = false; saveRecipe(); render(); toast("Disconnected. The follows list is still on this phone."); return; }
    if (action === "forget") {
      try { localStorage.removeItem(root.MediaBotProfile.FOLLOWS_KEY); } catch (err) {}
      recipe.x.connected = false;
      recipe.x.handle = "";
      saveRecipe();
      ui.sheet = "";
      render();
      toast("Follows removed from this phone.");
      return;
    }
    if (action === "read-paste") { readImportText(document.getElementById("paste").value); return; }
    if (action === "make-paper") {
      ui.reading = "preview";
      if (ui.onboard === 3) { ui.onboard = 4; saveUi(); }
      if (location.hash !== "#paper") location.hash = "#paper";
      else render({ top: true });
      return;
    }
    if (action === "make-now") { makeNow(); return; }
    if (action === "back") { ui.reading = "preview"; if (location.hash) history.pushState(null, "", location.pathname + location.search); render(); return; }
    if (action === "check") { checkLatest(); return; }
    if (action === "export") {
      var blob = new Blob([JSON.stringify(publicRecipe(recipe), null, 2)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "pocket-media-recipe.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500);
      return;
    }
  }
  var suppressClick = false;
  function onPointerDown(e) {
    if (e.button) return;
    if (e.target.closest("[data-remove-person]")) return;
    var grip = e.target.closest("[data-drag]");
    var person = !grip && e.target.closest("[data-person]");
    if (!grip && !person) return;
    var el = grip ? grip.closest("[data-sec]") : person;
    drag = { kind: grip ? "section" : "person", id: grip ? grip.getAttribute("data-drag") : person.getAttribute("data-person"), x: e.clientX, y: e.clientY, el: el, moved: false };
    el.classList.add("lifting");
  }
  function onPointerMove(e) {
    if (!drag) return;
    if (Math.abs(e.clientY - drag.y) + Math.abs(e.clientX - drag.x) < 8 && !drag.moved) return;
    drag.moved = true;
    if (drag.kind === "section") drag.el.style.transform = "translateY(" + (e.clientY - drag.y) + "px)";
    var under = document.elementFromPoint(e.clientX, e.clientY);
    document.querySelectorAll(".drop").forEach(function (n) { n.classList.remove("drop"); });
    var card = under && under.closest("[data-sec]");
    if (card) card.classList.add("drop");
  }
  function onPointerUp(e) {
    if (!drag) return;
    var id = drag.id, kind = drag.kind, moved = drag.moved, el = drag.el;
    el.style.transform = "";
    el.classList.remove("lifting");
    document.querySelectorAll(".drop").forEach(function (n) { n.classList.remove("drop"); });
    drag = null;
    if (!moved) return;
    suppressClick = true;
    el.style.visibility = "hidden";
    var under = document.elementFromPoint(e.clientX, e.clientY);
    el.style.visibility = "";
    var card = under && under.closest("[data-sec]");
    if (!card) return;
    var dest = card.getAttribute("data-sec");
    if (kind === "person") {
      var p = findPerson(id);
      if (!p || p.section === dest) return;
      p.section = dest;
      p.pin = true;
      saveRecipe();
      render();
      toast(displayName(id) + " moved to " + sectionMeta(dest, catalog).title);
      return;
    }
    var rect = card.getBoundingClientRect();
    placeSection(id, dest, e.clientY > rect.top + rect.height / 2);
  }

  function boot() {
    if (!catalog || !content) {
      document.getElementById("app").innerHTML = '<p class="card">Pocket Media could not load its catalog.</p>';
      return;
    }
    recipe = loadRecipe();
    ui = loadUi();
    state = { latest: null, madeEdition: null, plan: null };
    applyTheme();
    document.addEventListener("click", onClick);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("input", function (e) {
      if (e.target.id === "q") { ui.query = e.target.value; applyPeopleFilter(); return; }
      if (e.target.id === "length") { recipe.minutes = clamp(e.target.value, 5, 30); paintPlan(); return; }
      if (e.target.getAttribute("data-size")) {
        recipe.sections.forEach(function (s) { if (s.id === e.target.getAttribute("data-size")) s.size = clamp(e.target.value, 1, 10); });
        paintPlan();
      }
    });
    document.addEventListener("change", function (e) {
      if (e.target.id === "length" || e.target.getAttribute("data-size")) saveRecipe();
      if (e.target.id === "file" && e.target.files && e.target.files[0]) {
        var file = e.target.files[0];
        if (file.size > 5e6) { toast("That file is too big to be a follows list."); return; }
        var reader = new FileReader();
        reader.onload = function () { readImportText(String(reader.result || "")); };
        reader.readAsText(file);
      }
      if (e.target.id === "recipe-file" && e.target.files && e.target.files[0]) {
        var reader2 = new FileReader();
        reader2.onload = function () {
          try {
            var next = normalizeRecipe(JSON.parse(String(reader2.result || "")), catalog, false);
            if (!next) { toast("That file isn't a Pocket recipe."); return; }
            next.x = recipe.x;
            recipe = next;
            saveRecipe();
            render();
            toast("Recipe loaded.");
          } catch (err) { toast("That file isn't a Pocket recipe."); }
        };
        reader2.readAsText(e.target.files[0]);
      }
    });
    window.addEventListener("hashchange", function () {
      if (location.hash.indexOf("xf=") >= 0) { readImportText(location.hash); return; }
      render({ top: location.hash === "#paper" });
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && ui.sheet) { ui.sheet = ""; render(); } });
    var hiddenFile = document.createElement("input");
    hiddenFile.type = "file";
    hiddenFile.id = "recipe-file";
    hiddenFile.accept = "application/json,.json";
    hiddenFile.hidden = true;
    document.body.appendChild(hiddenFile);
    if (location.hash.indexOf("xf=") >= 0) readImportText(location.hash);
    render();
    checkLatest();
    if (ui.waiting) startPoll();
  }
  boot();
})(typeof window !== "undefined" ? window : globalThis);
