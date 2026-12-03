/* PocketMedia. The mix lives in this browser. Follows stay in mediabot.follows.v1.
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
  function toneOf(id) {
    if (id === "for-you") return 0;
    if (id === "everyone-else") return 7;
    var n = 0, s = String(id || "");
    for (var i = 0; i < s.length; i++) n = (n + s.charCodeAt(i) * (i + 3)) % 6;
    return n + 1;
  }
  function toneClass(id) { return "tone-" + toneOf(id); }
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
  function starterById(id) {
    var topics = (root.POCKET_STARTERS && root.POCKET_STARTERS.topics) || [];
    for (var i = 0; i < topics.length; i++) if (topics[i].id === id) return topics[i];
    return null;
  }
  function customIdOk(id) { return /^(starter|custom):[a-z0-9-]{1,40}$/.test(id || ""); }
  function cleanTitle(s) { return String(s || "").replace(/\s+/g, " ").trim().slice(0, 40); }
  function sectionMeta(id, catalog) {
    if (id === "for-you") return { id: "for-you", title: "For You", paper: "", paperName: "", blurb: "", maxItems: 10, keywords: [], people: [] };
    if (id === "everyone-else") return { id: "everyone-else", title: "Everyone else", paper: "", paperName: "", blurb: "Anyone who doesn't fit another section.", maxItems: 8, keywords: [], people: [] };
    if (customIdOk(id)) {
      var title = "";
      if (typeof recipe !== "undefined" && recipe && recipe.sections) {
        recipe.sections.forEach(function (s) { if (s.id === id && s.title) title = s.title; });
      }
      if (!title) { var st = starterById(id); if (st) title = st.title; }
      return { id: id, title: title || id, paper: "", paperName: "", blurb: "", maxItems: 6, keywords: [], people: [] };
    }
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
    var lanes = (person ? person.lanes : []).filter(function (id) { return id !== "fn:feed" && id !== "your-feed" && id !== "everyone-else"; });
    for (i = 0; i < lanes.length; i++) if (on[lanes[i]]) return pack(lanes[i], "lane", false);
    var buckets = follow ? bucketSections(follow.bucket, ctx.catalog) : [];
    for (i = 0; i < buckets.length; i++) if (on[buckets[i]]) return pack(buckets[i], "follows", false);
    var kw = bestKeyword(person, follow, (ctx.catalog.sections || []).filter(function (s) { return on[s.id]; }));
    if (kw && kw.score >= 2) return pack(kw.id, "bio", false);
    if (allow && lanes.length) return pack(lanes[0], "lane", !on[lanes[0]]);
    if (allow && buckets.length) return pack(buckets[0], "follows", !on[buckets[0]]);
    var kw2 = bestKeyword(person, follow, (ctx.catalog.sections || []).filter(function (s) { return (s.keywords || []).length; }));
    if (allow && kw2 && kw2.score >= 2) return pack(kw2.id, "bio", !on[kw2.id]);
    return pack("everyone-else", "else", false);
    function pack(id, why, add) {
      return { id: id, why: why, add: !!add, paper: id.indexOf("fn:") === 0 ? "field-notes" : id.indexOf("ss:") === 0 ? "signal-seeker" : "" };
    }
  }
  function whyText(c) {
    if (c.why === "lane" && c.paper === "field-notes") return "Their section in Field Notes";
    if (c.why === "lane") return "Their section in Signal Seeker";
    if (c.why === "follows") return "From the group on your follows";
    if (c.why === "bio") return "From words in their bio";
    return "They don't fit a section, so they stay in Everyone else";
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
    if (!minutes || minutes < 1 || !maxItems || maxItems < 1) return [];
    var budget = Math.max(80, Math.round(minutes * 230));
    var out = [], words = 0, per = {};
    function add(it, pin) {
      if (out.length >= maxItems) return;
      var h = (it.handle || "").toLowerCase();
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
      if (p.section && p.section !== "everyone-else") m[p.handle.toLowerCase()] = p.section;
    });
    return m;
  }
  function takeFixed(recipe, id, size) {
    var i = -1;
    recipe.sections.forEach(function (s, idx) { if (s.id === id) i = idx; });
    return i < 0 ? { id: id, size: size } : recipe.sections.splice(i, 1)[0];
  }
  function ensureBookends(recipe) {
    var top = takeFixed(recipe, "for-you", 4);
    var tail = takeFixed(recipe, "everyone-else", 4);
    recipe.sections.unshift(top);
    recipe.sections.push(tail);
  }
  function rebalance(ctx) {
    ensureBookends(ctx.recipe);
    var on = {};
    ctx.recipe.sections.forEach(function (s) { on[s.id] = 1; });
    ctx.recipe.people.forEach(function (p) {
      if (p.pin && on[p.section]) return;
      p.pin = false;
      p.section = classify(p.handle, { allowAdd: false }, ctx).id;
    });
  }
  function postsFor(meta, minutes, used, ctx, maxItems) {
    var claimed = claimedMap(ctx.recipe);
    var pool = [], seen = {};
    function push(it) {
      if (!it || seen[it.id] || used[it.id]) return;
      var h = (it.handle || "").toLowerCase();
      if (h && claimed[h] && claimed[h] !== meta.id) return;
      seen[it.id] = 1;
      pool.push(it);
    }
    ctx.recipe.people.filter(function (p) { return p.section === meta.id && p.on !== false; }).forEach(function (p) {
      var ids = (ctx.content.byHandle[p.handle.toLowerCase()] || []).slice();
      ids.sort(function (a, b) {
        var A = ctx.content.items[a], B = ctx.content.items[b];
        return ((A && A.section === meta.id) ? 0 : 1) - ((B && B.section === meta.id) ? 0 : 1)
          || String(B && B.date).localeCompare(String(A && A.date));
      });
      ids.slice(0, 2).forEach(function (id) { push(ctx.content.items[id]); });
    });
    (ctx.content.bySection[meta.id] || []).forEach(function (id) { push(ctx.content.items[id]); });
    return take(pool, minutes, maxItems || meta.maxItems || 4);
  }
  function feedPosts(minutes, used, ctx, maxItems) {
    var claimed = claimedMap(ctx.recipe);
    var want = {}, pool = [], seen = {};
    ctx.recipe.people.forEach(function (p) { if (p.section === "everyone-else" && p.on !== false) want[p.handle.toLowerCase()] = 1; });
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
    return take(pool, minutes, maxItems || 4);
  }
  function compose(ctx) {
    rebalance(ctx);
    var mins = allocate(ctx.recipe.minutes, ctx.recipe.sections.map(function (s) { return s.on === false ? 0 : s.size; }));
    var used = {}, parts = [], rest = null;
    ctx.recipe.sections.forEach(function (s, i) {
      if (s.on === false) return;
      var meta = sectionMeta(s.id, ctx.catalog);
      if (s.id === "for-you") { parts.push({ id: "for-you", title: "For You", paperName: "", blurb: forYouBlurb(), minutes: mins[i], items: [] }); return; }
      if (s.id === "everyone-else") { rest = { minutes: mins[i], size: s.size }; return; }
      var items = postsFor(meta, mins[i], used, ctx, s.size);
      items.forEach(function (it) { used[it.id] = 1; });
      parts.push({ id: s.id, title: meta.title, paperName: meta.paperName || "", blurb: meta.blurb || "", minutes: mins[i], items: items });
    });
    if (rest) {
      var metaElse = sectionMeta("everyone-else", ctx.catalog);
      var items = feedPosts(rest.minutes, used, ctx, rest.size);
      parts.push({ id: "everyone-else", title: metaElse.title, paperName: "", blurb: metaElse.blurb, minutes: rest.minutes, items: items });
    }
    var words = 0;
    parts.forEach(function (p) { p.items.forEach(function (it) { words += it.words || 0; }); });
    return { format: "mediabot-pocket-edition/1", kind: "preview", made: null, source_built_at: (ctx.content && ctx.content.source_built_at) || "", minutes: ctx.recipe.minutes, words: words, sections: parts };
  }
  function normalizeRecipe(o, catalog, keepPin) {
    if (!o || o.format !== "mediabot-pocket-recipe/1") return null;
    function mapSection(id) { return id === "your-feed" || id === "fn:feed" ? "everyone-else" : id; }
    var ids = { "everyone-else": 1, "for-you": 1 };
    ((catalog && catalog.sections) || []).forEach(function (s) { ids[s.id] = 1; });
    var minutes = Math.round(Number(o.minutes));
    if (!(minutes >= 5 && minutes <= 30)) minutes = 12;
    var sections = [], seen = {};
    (Array.isArray(o.sections) ? o.sections : []).forEach(function (s) {
      if (!s) return;
      var id = mapSection(s.id);
      var custom = customIdOk(id);
      if ((!ids[id] && !custom) || seen[id]) return;
      var size = Math.round(Number(s.size));
      var row = { id: id, size: size >= 1 && size <= 10 ? size : 5 };
      if (custom) {
        var known = starterById(id);
        var title = cleanTitle(s.title) || (known && known.title) || "";
        if (!title) return;
        row.title = title;
      }
      row.on = s.on !== false;
      seen[id] = 1;
      sections.push(row);
    });
    var rest = sections.filter(function (s) { return s.id !== "everyone-else" && s.id !== "for-you"; });
    var tail = sections.filter(function (s) { return s.id === "everyone-else"; });
    var top = sections.filter(function (s) { return s.id === "for-you"; });
    sections = (top.length ? top : [{ id: "for-you", size: 4 }]).concat(rest).concat(tail.length ? tail : [{ id: "everyone-else", size: 4 }]);
    var people = [], ph = {};
    (Array.isArray(o.people) ? o.people : []).forEach(function (p) {
      if (!p || people.length >= 300) return;
      var h = String(p.handle || "").replace(/^@/, "");
      if (!handleOk(h) || ph[h.toLowerCase()]) return;
      ph[h.toLowerCase()] = 1;
      var sec = mapSection(p.section);
      if (!ids[sec] && !customIdOk(sec)) sec = "everyone-else";
      if (!sections.some(function (s) { return s.id === sec; })) sec = "everyone-else";
      people.push({ handle: h, section: sec, pin: keepPin ? !!p.pin : true, on: p.on !== false });
    });
    return { format: "mediabot-pocket-recipe/1", minutes: minutes, updated: "", x: { connected: false, handle: "" }, sections: sections, people: people };
  }
  function publicRecipe(recipe) {
    return {
      format: "mediabot-pocket-recipe/1",
      minutes: recipe.minutes,
      sections: recipe.sections.map(function (s) {
        var row = { id: s.id, size: s.size };
        if (s.title && customIdOk(s.id)) row.title = s.title;
        row.on = s.on !== false;
        return row;
      }),
      people: recipe.people.map(function (p) { return { handle: p.handle, section: p.section, on: p.on !== false }; })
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

  function sourcesOf(id) {
    var t = starterById(id);
    return ((t && t.sources) || []).map(function (s) { return { handle: s.handle, section: id, pin: true, on: true }; });
  }
  function blankRecipe() {
    return {
      format: "mediabot-pocket-recipe/1", minutes: 12, updated: "", x: { connected: false, handle: "" },
      sections: [
        { id: "for-you", size: 4, on: true },
        { id: "starter:elon-musk", size: 4, title: "Elon Musk", on: true },
        { id: "starter:standup", size: 4, title: "Stand-up Comedians", on: true },
        { id: "starter:dad-jokes", size: 4, title: "Dad Jokes", on: true },
        { id: "everyone-else", size: 4, on: true }
      ],
      people: [{ handle: "elonmusk", section: "starter:elon-musk", pin: true, on: true }].concat(sourcesOf("starter:standup")).concat(sourcesOf("starter:dad-jokes"))
    };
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
    var themes = { editorial: 1, ink: 1, cream: 1, gradient: 1, contrast: 1 };
    return { theme: themes[o.theme] ? o.theme : "", onboard: 4, waiting: o.waiting || null, sheet: "", query: "", filter: "all", reading: "preview", topic: typeof o.topic === "string" ? o.topic : "all", returnTo: "" };
  }
  function saveUi() {
    try { localStorage.setItem(UI_KEY, JSON.stringify({ theme: ui.theme, onboard: 4, waiting: ui.waiting, topic: ui.topic || "all" })); } catch (e) {}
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

  var THEMES = ["ink", "cream", "editorial", "gradient", "contrast"];
  var THEME_LABEL = { ink: "Midnight", cream: "Cream", editorial: "Editorial", gradient: "Gradient", contrast: "Contrast" };
  var THEME_BAR = { ink: "#0C0E14", cream: "#F6F1E6", editorial: "#F4EFE6", gradient: "#F7F5F2", contrast: "#000000" };
  function mark() {
    var grad = ui && ui.theme === "gradient";
    var stroke = grad ? "url(#pocket-grad)" : "currentColor";
    var defs = grad ? '<defs><linearGradient id="pocket-grad" x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#6D28D9"/><stop offset="1" stop-color="#0F766E"/></linearGradient></defs>' : "";
    return '<svg class="mark" viewBox="0 0 32 32" aria-hidden="true">' + defs +
      '<g fill="none" stroke="' + stroke + '" stroke-width="2.35" stroke-linecap="round">' +
      '<path d="M24.6 8.2c4.2 5.2 2.4 12.4-3.4 15.4-4.4 2.2-9-.2-9.8-4.6-.6-3.4 2.2-6.2 5.4-5.4"/>' +
      '<path d="M7.4 23.8C3.2 18.6 5 11.4 10.8 8.4 15.2 6.2 19.8 8.6 20.6 13 21.2 16.4 18.4 19.2 15.2 18.4"/>' +
      "</g></svg>";
  }
  function themeIcon() {
    var night = currentTheme() === "ink";
    return night
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19" stroke="currentColor" stroke-width="2" fill="none"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 14.5A6.5 6.5 0 0 1 9.5 4 7 7 0 1 0 16 14.5z" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  }
  function systemTheme() {
    try { if (matchMedia("(prefers-color-scheme: light)").matches) return "cream"; } catch (e) {}
    return "ink";
  }
  function currentTheme() { return THEMES.indexOf(ui.theme) >= 0 ? ui.theme : systemTheme(); }
  function applyTheme() {
    var theme = currentTheme();
    document.documentElement.setAttribute("data-theme", theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", THEME_BAR[theme] || "#0C0E14");
  }
  function mast(extra) {
    return '<header class="mast"><div class="topbar"><a class="brand" href="./">' + mark() +
      '<span class="word">PocketMedia</span></a>' +
      (extra || "") +
      '<button type="button" class="iconbtn" data-action="theme" aria-label="' + (currentTheme() === "ink" ? "Day mode" : "Night mode") + '">' + themeIcon() + '</button></div></header>';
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
    return '<div class="connect-line" data-region="connect"><p class="status' + (f.ok ? " ok" : "") + '">' + esc(f.line) + '</p><div class="row-actions">' + f.links + "</div></div>";
  }
  function pieceTotal(plan) {
    var n = 0;
    (plan.sections || []).forEach(function (s) { n += (s.items && s.items.length) || 0; });
    return n;
  }
  function mixSentence(n) {
    var line = recipe.minutes + " minutes, shared";
    if (n > 0) line += " across " + n + (n === 1 ? " piece" : " pieces");
    return line + ". A bigger topic takes more of the feed.";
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
      var color = "var(--accent-ui)";
      return '<span style="width:' + (100 * s.minutes / total) + '%;background:' + color + '"></span>';
    }).join("");
  }
  function switchHtml(attr, id, on, label) {
    return '<button type="button" class="switch" data-toggle-' + attr + '="' + esc(id) + '" aria-pressed="' + (on ? "true" : "false") + '" aria-label="' + (on ? "Mute " : "Show ") + esc(label) + '"><i></i></button>';
  }
  function chipHtml(p) {
    var name = displayName(p.handle);
    var on = p.on !== false;
    return '<span class="source-pill' + (on ? "" : " is-off") + '">' + switchHtml("source", p.handle, on, name) +
      '<button type="button" class="chip-name" data-person="' + esc(p.handle) + '"><span class="avatar">' + esc(initials(name, p.handle)) + '</span>' + esc(name) + '</button>' +
      '<button type="button" class="chip-x" data-remove-person="' + esc(p.handle) + '" aria-label="Remove ' + esc(name) + '">×</button></span>';
  }
  function sectionCard(s, plan) {
    var meta = sectionMeta(s.id, catalog);
    var part = null;
    plan.sections.forEach(function (p) { if (p.id === s.id) part = p; });
    var minutes = part ? part.minutes : 0;
    var n = s.id === "for-you" ? s.size : (part ? part.items.length : 0);
    var unit = s.id === "for-you" ? (n === 1 ? " post" : " posts") : (n === 1 ? " piece" : " pieces");
    var pct = ((s.size - 1) / 9) * 100;
    var stripe = "var(--accent-ui)";
    var people = recipe.people.filter(function (p) { return p.section === s.id; });
    var chips = people.slice(0, 8).map(chipHtml).join("");
    var more = people.length > 8 ? '<span class="lede">+' + (people.length - 8) + ' more</span>' : "";
    var tools = "";
    if (s.id !== "everyone-else" && s.id !== "for-you") {
      tools = '<div class="tools"><button type="button" class="tool" data-up="' + esc(s.id) + '" aria-label="Move ' + esc(meta.title) + ' earlier">↑</button>' +
        '<button type="button" class="tool" data-down="' + esc(s.id) + '" aria-label="Move ' + esc(meta.title) + ' later">↓</button>' +
        '<button type="button" class="tool danger" data-remove-section="' + esc(s.id) + '" aria-label="Remove topic ' + esc(meta.title) + '">×</button></div>';
    }
    var grip = (s.id === "everyone-else" || s.id === "for-you") ? "" : '<button type="button" class="grip" data-drag="' + esc(s.id) + '" aria-label="Drag to reorder ' + esc(meta.title) + '"><svg width="16" height="22" viewBox="0 0 16 22" aria-hidden="true"><circle cx="5" cy="4" r="1.4" fill="currentColor"/><circle cx="11" cy="4" r="1.4" fill="currentColor"/><circle cx="5" cy="11" r="1.4" fill="currentColor"/><circle cx="11" cy="11" r="1.4" fill="currentColor"/><circle cx="5" cy="18" r="1.4" fill="currentColor"/><circle cx="11" cy="18" r="1.4" fill="currentColor"/></svg></button>';
    var blurb = s.id === "for-you" ? forYouBlurb() : usefulBlurb(meta);
    var suggests = s.id === "for-you" ? '<p class="empty">Fills in on the next build. No posts until then.</p>' : (people.length ? "" : suggestHtml(s.id));
    var topicOn = s.on !== false;
    return '<article class="card section' + (topicOn ? "" : " is-off") + '" data-sec="' + esc(s.id) + '" style="--stripe:' + stripe + '"><header class="section-h">' + grip +
      switchHtml("topic", s.id, topicOn, meta.title) +
      '<div class="section-id"><h2>' + esc(meta.title) + '</h2></div>' + tools + '</header>' +
      (blurb ? '<p class="blurb">' + esc(blurb) + "</p>" : "") +
      '<div class="size-row"><label class="size"><span class="vh">How much ' + esc(meta.title) + ' shows in the feed</span>' +
      '<input type="range" min="1" max="10" step="1" value="' + s.size + '" data-size="' + esc(s.id) + '" style="--pct:' + pct + '%" aria-label="How much ' + esc(meta.title) + ' shows in the feed" aria-valuetext="Share ' + s.size + ', ' + minutes + ' minutes, ' + n + ' in the feed"></label>' +
      '<p class="meta"><b data-min>' + minutes + ' min</b> · <b data-pieces>' + n + unit + '</b></p></div>' +
      (chips ? '<div class="source-row">' + chips + more + '</div>' : suggests) + '</article>';
  }
  function forYouBlurb(ed) {
    var iso = ed && ed.for_you_at;
    if (iso) {
      var said = phrase("", iso);
      if (said) return "For You: top posts from people you follow, updated " + said.replace(/^./, function (c) { return c.toLowerCase(); }) + ".";
    }
    return "For You: top posts from people you follow, updated on the next build.";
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
    return '<div class="source-row">' + picks.map(function (h) {
      var name = displayName(h);
      return '<button type="button" class="source-pill" data-suggest="' + esc(h) + '" data-into="' + esc(sectionId) + '"><span class="avatar">' + esc(initials(name, h)) + "</span>" + esc(name) + "</button>";
    }).join("") + "</div>";
  }
  function makingHtml() {
    if (!ui.waiting) return "";
    var link = ui.waiting.url ? '<p><a href="' + esc(ui.waiting.url) + '" target="_blank" rel="noopener">If no tab opened, open the note</a></p>' : "";
    return '<div class="making" role="status" data-region="making"><strong>Making your edition, usually a few minutes.</strong><p>This page checks for it on its own. Pocket is not calling X. When the edition is published, it shows up here.</p>' + link + '<p><button type="button" class="btn btn-ghost" data-action="check">Check now</button></p></div>';
  }
  var XAI_KEY = "mb:qc:key";
  function xaiKey() { try { return localStorage.getItem(XAI_KEY) || ""; } catch (e) { return ""; } }
  function hasTopic(id) { return recipe.sections.some(function (s) { return s.id === id; }); }
  function ensureTopic(id, title) {
    if (hasTopic(id)) {
      if (title) recipe.sections.forEach(function (s) { if (s.id === id && !s.title) s.title = title; });
      return true;
    }
    var row = null;
    if ((id.indexOf("fn:") === 0 || id.indexOf("ss:") === 0) && catalog.sections.some(function (s) { return s.id === id; })) row = { id: id, size: 5 };
    else if (customIdOk(id) && cleanTitle(title)) row = { id: id, size: 4, title: cleanTitle(title) };
    if (!row) return false;
    var idx = recipe.sections.length;
    recipe.sections.forEach(function (s, i) { if (s.id === "everyone-else") idx = i; });
    recipe.sections.splice(idx, 0, row);
    ensureBookends(recipe);
    return true;
  }
  function addSourceTo(handle, id, title) {
    handle = String(handle || "").replace(/^@/, "");
    if (!handleOk(handle) || !ensureTopic(id, title)) return;
    var known = canonical(handle);
    if (handleOk(known)) handle = known;
    var existing = findPerson(handle);
    if (existing) { existing.section = id; existing.pin = true; }
    else recipe.people.push({ handle: handle, section: id, pin: true });
    rebalance(liveCtx());
    var pinned = findPerson(handle);
    if (pinned && pinned.section !== id) { pinned.section = id; pinned.pin = true; }
    saveRecipe();
    render();
    toast((displayName(handle)) + " filed under " + sectionMeta(id, catalog).title);
  }
  function addTopicOnly(id, title) {
    if (hasTopic(id)) { toast(sectionMeta(id, catalog).title + " is already in the mix"); return; }
    if (!ensureTopic(id, title)) return;
    saveRecipe();
    render();
    toast(sectionMeta(id, catalog).title + " added");
  }
  function suggestBlock() {
    var topics = (root.POCKET_STARTERS && root.POCKET_STARTERS.topics) || [];
    var comedy = { "starter:standup": 1, "starter:one-liners": 1, "starter:memes": 1, "starter:sketch": 1, "starter:dad-jokes": 1, "starter:satire": 1 };
    var rows = topics.map(function (t) {
      var on = hasTopic(t.id);
      var sources = (t.sources || []).map(function (src) {
        var name = src.name || src.handle;
        return '<button type="button" class="source-pill" data-add-source="' + esc(src.handle) + '" data-into="' + esc(t.id) + '" data-title="' + esc(t.title) + '">' +
          '<span class="avatar">' + esc(initials(name, src.handle)) + "</span>" + esc(name) + "</button>";
      }).join("");
      return '<div class="starter"' + (comedy[t.id] ? ' data-region="comedy"' : "") + '><button type="button" class="topic-add' + (on ? " on" : "") + '" data-add-topic="' + esc(t.id) + '" data-title="' + esc(t.title) + '">' +
        esc(t.title) + '</button><div class="source-row">' + sources + "</div></div>";
    }).join("");
    var key = xaiKey();
    var keyBox = key
      ? '<p class="ask-note">Key saved on this phone. It is sent only to api.x.ai.</p>'
      : '<p class="ask-note">Add your xAI key to ask. It stays on this phone and is sent only to api.x.ai.</p>' +
        '<input id="xai-key" class="search" type="password" autocomplete="off" placeholder="xai-…">' +
        '<p><button type="button" class="btn btn-ghost" data-action="save-xai-key">Save key</button></p>';
    var asked = "";
    if (ui.askBusy) asked = '<p class="ask-note">Asking…</p>';
    else if (ui.askError) asked = '<p class="ask-note">' + esc(ui.askError) + "</p>";
    else if (ui.askTopics && ui.askTopics.length) {
      asked = '<p class="ask-note">Suggestions to check. Handles can be wrong.</p>' + ui.askTopics.map(function (t) {
        var id = "custom:" + slugId(t.title);
        var handles = (t.handles || []).map(function (src) {
          var name = src.name || src.handle;
          return '<button type="button" class="source-pill" data-add-source="' + esc(src.handle) + '" data-into="' + esc(id) + '" data-title="' + esc(t.title) + '">' +
            '<span class="avatar">' + esc(initials(name, src.handle)) + "</span>" + esc(name) + "</button>";
        }).join("");
        return '<div class="starter"><button type="button" class="topic-add" data-add-topic="' + esc(id) + '" data-title="' + esc(t.title) + '">' + esc(t.title) +
          '</button><div class="source-row">' + handles + "</div></div>";
      }).join("");
    }
    return '<section class="suggest-block" data-region="suggestions"><h3>Suggestions</h3><p class="ask-note">One tap adds a topic. One tap adds a source into the topic named on the chip.</p>' +
      rows + '<h3 class="ask-h">Ask AI</h3>' + keyBox +
      '<input id="ask-q" class="search" placeholder="A topic or a person" value="' + esc(ui.askQuery || "") + '" autocomplete="off">' +
      '<p><button type="button" class="btn btn-primary" data-action="ask-ai"' + (ui.askBusy ? " disabled" : "") + ">Ask AI</button></p>" +
      asked + "</section>";
  }
  function topicChoices() {
    return recipe.sections.map(function (s) {
      return '<option value="' + esc(s.id) + '" data-title="' + esc(sectionMeta(s.id, catalog).title) + '">' + esc(sectionMeta(s.id, catalog).title) + "</option>";
    }).join("");
  }
  function newTopicForm() {
    return '<section class="new-topic" data-region="new-topic"><h3>New topic</h3><p class="ask-note">Any name can be a topic. Any handle can be a source.</p>' +
      '<input id="new-topic" class="search" placeholder="Name the topic" autocomplete="off">' +
      '<p><button type="button" class="btn btn-primary" data-action="create-topic">Add topic</button></p>' +
      '<label class="ask-note" for="new-handle">Add a source</label>' +
      '<input id="new-handle" class="search" placeholder="@handle" autocomplete="off">' +
      '<p class="ask-note" id="source-suggest">Suggested topic appears as you type a handle.</p>' +
      '<select id="new-into" class="search">' + topicChoices() + '</select>' +
      '<p><button type="button" class="btn btn-ghost" data-action="create-source">Add source</button></p></section>';
  }
  function topicForHandle(handle) {
    handle = String(handle || "").replace(/^@/, "").toLowerCase();
    var topics = (root.POCKET_STARTERS && root.POCKET_STARTERS.topics) || [];
    for (var i = 0; i < topics.length; i++) {
      var srcs = topics[i].sources || [];
      for (var j = 0; j < srcs.length; j++) if (String(srcs[j].handle).toLowerCase() === handle) return { id: topics[i].id, title: topics[i].title };
    }
    if (!handleOk(handle)) return { id: "everyone-else", title: "Everyone else" };
    var c = classify(handle, { allowAdd: false }, liveCtx());
    return { id: c.id, title: sectionMeta(c.id, catalog).title };
  }
  function slugId(title) {
    var s = String(title || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32);
    return s || "topic";
  }
  function sheetEdit(plan) {
    var sections = recipe.sections.map(function (s) { return sectionCard(s, plan); }).join("");
    var tools = '<p class="row-actions"><button type="button" class="btn btn-ghost" data-action="add-section">Add a topic</button><button type="button" class="btn btn-ghost" data-action="add-people">Add people</button></p>' +
      '<p class="row-actions"><button type="button" class="btn btn-quiet" data-action="export">Export recipe</button><button type="button" class="btn btn-quiet" data-action="import-recipe">Import recipe</button></p>' +
      '<p class="lede">The recipe file is topics, sizes, and handles. It is not your follow list, and it is not your xAI key.</p>';
    return sheetFrame("Edit", newTopicForm() + '<p class="lede">For You stays first. Everyone else stays at the end. Each slider is how much of that topic shows in the feed. A switch mutes a topic or a person without deleting them.</p>' +
      sections + suggestBlock() + themePicker() + lengthCard(plan) + tools + connectBlock());
  }
  function themePicker() {
    return '<div class="theme-pick" role="radiogroup" aria-label="Theme">' + THEMES.map(function (id) {
      var on = currentTheme() === id;
      return '<button type="button" role="radio" aria-checked="' + on + '" data-theme-set="' + id + '"' + (on ? ' aria-pressed="true"' : "") + '><i class="sw-' + id + '"></i>' + THEME_LABEL[id] + "</button>";
    }).join("") + "</div>";
  }

  function mediaSrc(it) {
    var local = safeSrc(it.image);
    if (local) return local;
    return /^https:\/\/[^\s<>"]+$/.test(it.media_preview_url || "") ? it.media_preview_url : "";
  }
  function currentTopic() {
    var id = ui.topic || "all";
    if (id === "all") return "all";
    return recipe.sections.some(function (s) { return s.id === id; }) ? id : "all";
  }
  function tabIds() {
    var top = [], mid = [], tail = [];
    recipe.sections.forEach(function (s) {
      if (s.on === false) return;
      if (s.id === "for-you") top.push(s.id);
      else if (s.id === "everyone-else") tail.push(s.id);
      else mid.push(s.id);
    });
    if (!top.length) top = ["for-you"];
    if (!tail.length) tail = ["everyone-else"];
    return ["all"].concat(top).concat(mid).concat(tail);
  }
  function tagged(part) {
    var title = part.title || sectionMeta(part.id, catalog).title;
    return (part.items || []).map(function (it) {
      return { item: it, topicId: part.id, topicTitle: title };
    });
  }
  function rowsFor(plan, topic) {
    var parts = plan.sections || [];
    if (topic !== "all") {
      var part = null;
      parts.forEach(function (s) { if (s.id === topic) part = s; });
      var rows = part ? tagged(part) : [];
      if (topic === "for-you" && !rows.length) rows = [{ placeholder: true, topicId: "for-you", topicTitle: "For You" }];
      return rows;
    }
    var queues = parts.map(function (s) {
      var q = tagged(s);
      if (s.id === "for-you" && !q.length) q = [{ placeholder: true, topicId: "for-you", topicTitle: "For You" }];
      return q;
    });
    var out = [], guard = 0, moved = true;
    while (moved && guard < 500) {
      moved = false;
      guard++;
      queues.forEach(function (q) { if (q.length) { out.push(q.shift()); moved = true; } });
    }
    return out;
  }
  function postCard(row, plan) {
    if (row.placeholder) {
      return '<article class="post" data-region="for-you-placeholder"><header class="post-top"><span class="avatar" aria-hidden="true">FY</span><div class="post-who"><strong>For You</strong><span class="byline">From people you follow</span></div></header>' +
        '<p class="post-label">' + esc(forYouBlurb(plan)) + '</p><p class="empty">Fills in on the next build. No posts until then.</p></article>';
    }
    var it = row.item;
    var name = it.author || (it.handle ? "@" + it.handle : sectionMeta(row.topicId, catalog).title);
    var bits = ['<header class="post-top"><span class="avatar" aria-hidden="true">' + esc(initials(it.author, it.handle || row.topicTitle)) + '</span><div class="post-who"><strong>' + esc(name) + "</strong>"];
    var meta = [];
    if (it.handle) meta.push("@" + it.handle);
    var sd = shortDate(it.date);
    if (sd) meta.push(sd);
    bits.push('<span class="byline">' + esc(meta.join(" · ")) + "</span></div></header>");
    if (it.title && it.type !== "post") bits.push("<h3>" + esc(it.title) + "</h3>");
    var src = mediaSrc(it);
    if (src) bits.push('<figure><img src="' + esc(src) + '" alt="' + esc(it.imageAlt || "") + '">' + (it.credit ? "<figcaption>" + esc(it.credit) + "</figcaption>" : "") + "</figure>");
    if (it.text) bits.push('<div class="prose">' + paras(it.text) + "</div>");
    if (it.quoted && it.quoted.text) bits.push('<blockquote class="quoted">' + paras(it.quoted.text) + "<footer>" + esc(it.quoted.author || "") + (it.quoted.handle ? " @" + esc(it.quoted.handle) : "") + "</footer></blockquote>");
    if (it.work) bits.push('<p class="byline">' + esc(it.work) + "</p>");
    var url = safeUrl(it.url);
    if (url) bits.push('<p class="byline"><a class="source-link" href="' + esc(url) + '">Source</a></p>');
    if (it.answer) bits.push("<details><summary>Show the answer</summary>" + paras(it.answer) + "</details>");
    return '<article class="post">' + bits.join("") + "</article>";
  }
  function tabsHtml() {
    var topic = currentTopic();
    return '<div class="tabs" role="tablist" aria-label="Topics">' + tabIds().map(function (id) {
      var label = id === "all" ? "All" : sectionMeta(id, catalog).title;
      var on = id === topic;
      return '<button type="button" role="tab" id="tab-' + esc(id) + '" aria-selected="' + (on ? "true" : "false") + '" class="' + (on ? "on" : "") + '" data-topic="' + esc(id) + '">' + esc(label) + "</button>";
    }).join("") + "</div>";
  }
  function feed(plan) {
    var topic = currentTopic();
    var rows = rowsFor(plan, topic);
    var cards = rows.map(function (row) { return postCard(row, plan); }).join("");
    var empty = "";
    if (!rows.length) {
      empty = '<p class="empty">' + (topic === "everyone-else"
        ? "Everyone else holds people who don't fit another topic. Nothing qualified this time."
        : "Nothing from this morning landed in this topic. Add it in Edit, or raise its slider.") + "</p>";
    }
    var forYouPart = null;
    (plan.sections || []).forEach(function (s) { if (s.id === "for-you") forYouPart = s; });
    var caption = topic === "for-you" && forYouPart && forYouPart.items && forYouPart.items.length ? '<p class="for-you-line">' + esc(forYouBlurb(plan)) + "</p>" : "";
    var made = ui.reading === "made"
      ? '<p class="made" data-made>' + esc(madeLine()) + '</p><p><button type="button" class="btn btn-quiet" data-action="show-mix">Back to the mix</button></p>'
      : '<p class="made" data-made>' + esc(madeLine()) + "</p>";
    return '<div class="app feed-app" data-region="feed"><header class="mast"><div class="topbar"><a class="brand" href="./">' + mark() +
      '<span class="word">PocketMedia</span></a><div class="mast-actions">' +
      '<button type="button" class="btn btn-quiet" data-action="make-now">Make one now</button>' +
      '<button type="button" class="btn btn-ghost" data-action="edit">Edit</button>' +
      '<button type="button" class="iconbtn" data-action="theme" aria-label="' + (currentTheme() === "ink" ? "Day mode" : "Night mode") + '">' + themeIcon() + "</button></div></div>" +
      tabsHtml() + '</header>' + makingHtml() +
      '<p class="fresh" data-fresh>' + esc(freshLine()) + "</p>" + made + caption +
      '<div class="stream" data-region="stream">' + cards + empty + "</div></div>";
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
    return sheetFrame("Add a topic", '<p class="lede">Tap a tile to add it. Tap again to take it out. For You stays first. Everyone else stays at the end.</p>' + chips + '<div class="tiles" id="tiles">' + tiles + "</div>");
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
      var pill = added ? "Added · " + meta.title : (c.add && c.id !== "everyone-else" ? "Adds " + meta.title : meta.title);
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
    return sheetFrame("Add people", '<p class="lede">Tap someone and they file themselves into one topic. Anyone who does not fit goes to Everyone else.</p>' +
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
  function sheet(plan) {
    if (ui.sheet === "edit") return sheetEdit(plan);
    if (ui.sheet === "sections") return sheetSections();
    if (ui.sheet === "people") return sheetPeople();
    if (ui.sheet === "connect") return sheetConnect();
    return "";
  }
  function closeSheet() {
    if (ui.returnTo && ui.sheet !== "edit") { ui.sheet = ui.returnTo; ui.returnTo = ""; }
    else { ui.sheet = ""; ui.returnTo = ""; }
    render();
  }

  function render(opt) {
    var y = window.scrollY;
    var box = document.querySelector(".sheet-body");
    var st = box ? box.scrollTop : 0;
    var plan = compose(liveCtx());
    state.plan = plan;
    var shown = ui.reading === "made" && state.madeEdition ? state.madeEdition : plan;
    document.getElementById("app").innerHTML = feed(shown);
    if (ui.sheet) document.getElementById("app").insertAdjacentHTML("beforeend", sheet(plan));
    applyPeopleFilter();
    applySectionFilter();
    var box2 = document.querySelector(".sheet-body");
    if (box2) box2.scrollTop = st;
    if (opt && opt.top) window.scrollTo(0, 0);
    else window.scrollTo(0, y);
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
      var sec = null;
      recipe.sections.forEach(function (s) { if (s.id === part.id) sec = s; });
      if (min) min.textContent = part.minutes + " min";
      if (pcs) {
        if (part.id === "for-you") {
          var posts = sec && sec.size ? sec.size : 4;
          pcs.textContent = posts + (posts === 1 ? " post" : " posts");
        } else pcs.textContent = part.items.length + (part.items.length === 1 ? " piece" : " pieces");
      }
      var range = card.querySelector("input[type=range]");
      if (range) {
        if (sec) range.style.setProperty("--pct", ((sec.size - 1) / 9 * 100) + "%");
        range.setAttribute("aria-valuetext", "Share " + (sec ? sec.size : "") + ", " + part.minutes + " minutes, " + (part.id === "for-you" ? (sec && sec.size) || 4 : part.items.length) + " in the feed");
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
    if (ui.sheet === "edit" && name && name !== "edit") ui.returnTo = "edit";
    ui.sheet = name;
    ui.focusSheet = name !== "edit";
    if (name !== "people") ui.query = "";
    if (name === "sections" && ui.filter === "follows") ui.filter = "all";
    render();
  }
  function addSection(id) {
    if (id === "everyone-else" || id === "for-you") return;
    if (recipe.sections.some(function (s) { return s.id === id; })) { removeSection(id); return; }
    recipe.sections.push({ id: id, size: 5 });
    rebalance(liveCtx());
    saveRecipe();
    render();
    toast(sectionMeta(id, catalog).title + " added");
  }
  function removeSection(id) {
    if (id === "everyone-else" || id === "for-you") return;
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
    if (id === "everyone-else" || id === "for-you" || i < 0 || j < 0 || j >= recipe.sections.length) return;
    if (recipe.sections[j].id === "everyone-else" || recipe.sections[j].id === "for-you") return;
    var row = recipe.sections.splice(i, 1)[0];
    recipe.sections.splice(j, 0, row);
    saveRecipe();
    render();
  }
  function placeSection(id, beforeId, after) {
    if (!id || id === "everyone-else" || id === "for-you" || id === beforeId) return;
    var row = null;
    recipe.sections = recipe.sections.filter(function (s) { if (s.id === id) { row = s; return false; } return true; });
    if (!row) return;
    var idx = recipe.sections.length;
    if (beforeId) recipe.sections.forEach(function (s, i) { if (s.id === beforeId) idx = i; });
    if (after) idx += 1;
    if (idx < 0) idx = 0;
    var elseAt = recipe.sections.length;
    recipe.sections.forEach(function (s, n) { if (s.id === "everyone-else") elseAt = n; });
    if (idx > elseAt) idx = elseAt;
    recipe.sections.splice(idx, 0, row);
    if (idx < 1) idx = 1;
    ensureBookends(recipe);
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
    if (c.add && c.id !== "everyone-else" && !recipe.sections.some(function (s) { return s.id === c.id; })) recipe.sections.push({ id: c.id, size: 5 });
    recipe.people.push({ handle: h, section: c.id, pin: false });
    rebalance(liveCtx());
    saveRecipe();
    render();
    toast(displayName(h) + " filed under " + sectionMeta(c.id, catalog).title);
  }
  function addSuggested(h, sectionId) {
    h = canonical(h);
    if (!sectionId || findPerson(h)) return;
    if (sectionId !== "everyone-else" && !recipe.sections.some(function (s) { return s.id === sectionId; })) recipe.sections.push({ id: sectionId, size: 5 });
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
    var body = ["Pocket request", "", "Recipe:", "```json", JSON.stringify(out, null, 2), "```", "", "Asked at: " + new Date().toISOString(), "", "---", "From: PocketMedia (https://chrisjamesmedia.github.io/MediaBot/pocket/)", "This note is public. It lists handles only, never a follow list.", "Only issues opened by chrisjamesmedia are built."].join("\n");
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
    ui.sheet = "";
    ui.returnTo = "";
    saveUi();
    ui.reading = "preview";
    render({ top: true });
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
          render({ top: true });
          return;
        }
        paintTimes();
      });
    }).catch(function () {});
  }
  function startPoll() { if (!pollTimer) pollTimer = setInterval(checkLatest, 15000); }
  function stopPoll() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }

  function parseAsk(text) {
    text = String(text || "").replace(/```(?:json)?/gi, "");
    var a = text.indexOf("{"), b = text.lastIndexOf("}");
    if (a < 0 || b <= a) return [];
    var parsed;
    try { parsed = JSON.parse(text.slice(a, b + 1)); } catch (e) { return []; }
    var topics = Array.isArray(parsed.topics) ? parsed.topics : [];
    var out = [];
    topics.slice(0, 4).forEach(function (t) {
      var title = cleanTitle(t && t.title);
      if (!title) return;
      var handles = [], seen = {};
      (Array.isArray(t.handles) ? t.handles : []).forEach(function (h) {
        if (handles.length >= 4 || !h) return;
        var handle = String(h.handle || "").replace(/^@/, "");
        if (!handleOk(handle) || seen[handle.toLowerCase()]) return;
        seen[handle.toLowerCase()] = 1;
        handles.push({ handle: handle, name: cleanTitle(h.name) || handle });
      });
      if (handles.length) out.push({ title: title, handles: handles });
    });
    return out;
  }
  function askAi() {
    var qEl = document.getElementById("ask-q");
    var q = qEl ? String(qEl.value || "").trim() : "";
    ui.askQuery = q.slice(0, 200);
    var key = xaiKey();
    if (!key) { ui.askError = "Add your xAI key first. It stays on this phone."; ui.askTopics = null; render(); return; }
    if (!q) { ui.askError = "Type a topic or a person first."; ui.askTopics = null; render(); return; }
    ui.askBusy = true;
    ui.askError = "";
    ui.askTopics = null;
    render();
    var model = "grok-4.7";
    try { model = localStorage.getItem("mb:qc:model") || model; } catch (e) {}
    fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
      body: JSON.stringify({
        model: model,
        messages: [
          { role: "system", content: "Suggest public X topics and accounts for a personal feed. Reply with JSON only, no markdown: {\"topics\":[{\"title\":\"Short name\",\"handles\":[{\"handle\":\"username\",\"name\":\"Display name\"}]}]}. At most 4 topics and 4 handles each. handle is a public X username without @. If you are not sure a handle exists, leave it out." },
          { role: "user", content: q.slice(0, 200) }
        ]
      })
    }).then(function (r) {
      if (!r.ok) throw new Error("bad");
      return r.json();
    }).then(function (data) {
      var msg = data && data.choices && data.choices[0] && data.choices[0].message;
      ui.askTopics = parseAsk(msg && msg.content);
      ui.askBusy = false;
      if (!ui.askTopics.length) ui.askError = "No suggestions came back. Try a different phrase.";
      render();
    }).catch(function () {
      ui.askBusy = false;
      ui.askError = "That didn't work. Check the key and try again.";
      ui.askTopics = null;
      render();
    });
  }
  function onClick(e) {
    if (suppressClick) { suppressClick = false; return; }
    var t = e.target.closest("[data-action], [data-add-section], [data-add], [data-suggest], [data-add-topic], [data-add-source], [data-toggle-topic], [data-toggle-source], [data-remove-section], [data-remove-person], [data-up], [data-down], [data-person], [data-filter], [data-topic], [data-theme-set]");
    if (!t) return;
    var action = t.getAttribute("data-action");
    if (t.hasAttribute("data-toggle-topic")) {
      var tid = t.getAttribute("data-toggle-topic");
      recipe.sections.forEach(function (s) { if (s.id === tid) s.on = s.on === false; });
      saveRecipe();
      render();
      return;
    }
    if (t.hasAttribute("data-toggle-source")) {
      var sh = t.getAttribute("data-toggle-source").toLowerCase();
      recipe.people.forEach(function (p) { if (p.handle.toLowerCase() === sh) p.on = p.on === false; });
      saveRecipe();
      render();
      return;
    }
    if (t.hasAttribute("data-add-topic")) { addTopicOnly(t.getAttribute("data-add-topic"), t.getAttribute("data-title")); return; }
    if (t.hasAttribute("data-add-source")) { addSourceTo(t.getAttribute("data-add-source"), t.getAttribute("data-into"), t.getAttribute("data-title")); return; }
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
    if (t.hasAttribute("data-topic")) {
      ui.topic = t.getAttribute("data-topic") || "all";
      saveUi();
      render({ top: true });
      return;
    }
    if (t.hasAttribute("data-filter")) {
      ui.filter = t.getAttribute("data-filter");
      document.querySelectorAll(".filters button").forEach(function (b) { b.classList.toggle("on", b === t); });
      applyPeopleFilter();
      applySectionFilter();
      return;
    }
    if (action === "theme") {
      ui.theme = currentTheme() === "ink" ? "cream" : "ink";
      saveUi();
      applyTheme();
      render();
      return;
    }
    if (t.hasAttribute("data-theme-set")) {
      ui.theme = t.getAttribute("data-theme-set");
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
    if (action === "close-sheet") { closeSheet(); return; }
    if (action === "edit") { ui.returnTo = ""; openSheet("edit"); return; }
    if (action === "save-xai-key") {
      var keyEl = document.getElementById("xai-key");
      var key = keyEl ? String(keyEl.value || "").trim() : "";
      if (!key) { toast("Paste a key first."); return; }
      try { localStorage.setItem(XAI_KEY, key); } catch (err) { toast("This browser wouldn't save the key."); return; }
      if (keyEl) keyEl.value = "";
      toast("Key saved on this phone.");
      render();
      return;
    }
    if (action === "ask-ai") { askAi(); return; }
    if (action === "create-topic") {
      var nameEl = document.getElementById("new-topic");
      var name = cleanTitle(nameEl && nameEl.value);
      if (!name) { toast("Name the topic first."); return; }
      var nid = "custom:" + slugId(name);
      var n = 2;
      while (hasTopic(nid)) { nid = "custom:" + slugId(name).slice(0, 28) + "-" + n; n++; }
      addTopicOnly(nid, name);
      return;
    }
    if (action === "create-source") {
      var handleEl = document.getElementById("new-handle");
      var handle = String(handleEl && handleEl.value || "").replace(/^@/, "").trim();
      if (!handleOk(handle)) { toast("That handle doesn't look right."); return; }
      var sel = document.getElementById("new-into");
      var into = sel && sel.value;
      var opt = sel && sel.selectedOptions && sel.selectedOptions[0];
      var title = opt ? (opt.getAttribute("data-title") || opt.textContent) : "";
      if (!into) { var guess = topicForHandle(handle); into = guess.id; title = guess.title; }
      addSourceTo(handle, into, title);
      return;
    }
    if (action === "show-mix") { ui.reading = "preview"; render({ top: true }); return; }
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
    if (action === "make-now") { makeNow(); return; }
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
      document.getElementById("app").innerHTML = '<p class="card">PocketMedia could not load its catalog.</p>';
      return;
    }
    recipe = loadRecipe();
    ui = loadUi();
    ui.askQuery = "";
    ui.askTopics = null;
    ui.askBusy = false;
    ui.askError = "";
    state = { latest: null, madeEdition: null, plan: null };
    applyTheme();
    try {
      matchMedia("(prefers-color-scheme: light)").addEventListener("change", function () {
        if (!ui.theme) { applyTheme(); render(); }
      });
    } catch (e) {}
    document.addEventListener("click", onClick);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("input", function (e) {
      if (e.target.id === "q") { ui.query = e.target.value; applyPeopleFilter(); return; }
      if (e.target.id === "new-handle") {
        var sug = topicForHandle(e.target.value);
        var note = document.getElementById("source-suggest");
        if (note) note.textContent = handleOk(String(e.target.value || "").replace(/^@/, "")) ? "Suggested topic: " + sug.title : "Suggested topic appears as you type a handle.";
        var sel = document.getElementById("new-into");
        if (sel && sug.id) {
          var found = false, i;
          for (i = 0; i < sel.options.length; i++) if (sel.options[i].value === sug.id) { sel.selectedIndex = i; found = true; }
          if (!found) {
            var opt = document.createElement("option");
            opt.value = sug.id;
            opt.setAttribute("data-title", sug.title);
            opt.textContent = "Adds " + sug.title;
            sel.insertBefore(opt, sel.firstChild);
            sel.selectedIndex = 0;
          }
        }
        return;
      }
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
      if (location.hash.indexOf("xf=") >= 0) readImportText(location.hash);
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && ui.sheet) closeSheet(); });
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
