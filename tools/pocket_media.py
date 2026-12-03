#!/usr/bin/env python3
"""Build the Pocket Media catalog and the morning content bundle.

Reads the papers already in the repo (paper.yaml, curated accounts, the Signal
Seeker account list, and edition JSON). Writes only:

  site/pocket/catalog.js
  site/pocket/content.js
  site/pocket/editions/morning.json
  site/pocket/editions/latest.json   (only when it is missing or still the morning pointer)

No follow list, no X API, no personal data. Handles and post text come from
files that are already public. See docs/pocket-media.md.

    python3 tools/pocket_media.py
    python3 tools/pocket_media.py --check
"""
import datetime, json, re, sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
PAPERS, SITE = ROOT / "papers", ROOT / "site"
POCKET = SITE / "pocket"
LEGACY_FN = {"making", "nature", "books", "lighter", "feed"}

# One-liners that add something the title does not already say. Field Notes lanes
# prefer the blurb in creator_pool.json when that file has one.
BLURB = {
    "fn:feed": "Voices you read first.",
    "fn:faith": "Scripture, pastors and teachers.",
    "fn:science": "Nature, space and how the world works.",
    "fn:ideas": "Books, essays and big ideas.",
    "fn:people": "Stories, history and good people.",
    "fn:craft": "Making, building, cooking and gardens.",
    "fn:humor": "Something to smile at.",
    "ss:front": "The lead. X only.",
    "ss:x": "The accounts you always check.",
    "ss:goats": "One strong post from each GOAT.",
    "ss:investments": "Grouped by theme, not by author.",
    "ss:holdings": "Material news only. No share counts.",
    "ss:tech": "From the tech and AI accounts.",
    "ss:reading": "Longer pieces worth the time.",
    "ss:evergreen": "Lasting pieces from your own X.",
    "ss:business": "A few business items.",
    "ss:science": "Science and health, kept short.",
    "ss:local": "Boston and nearby, when it matters.",
    "ss:bigstuff": "Only what is front-page major.",
    "ss:worth": "A short list of links.",
    "ss:passage": "One quote, poem, or scripture.",
    "ss:games": "A puzzle, a riddle, and a little math.",
}

# Subsets of Signal Seeker's home_feed topic_words. The writer keeps only words
# that are actually in that list, so a typo here cannot invent a keyword.
SS_TECH = {"ai", "agi", "llm*", "gpt*", "openai", "anthropic", "claude", "gemini", "grok",
           "nvidia", "gpu*", "compute", "chip*", "semiconductor*", "memory", "hbm", "dram",
           "nand", "data center", "datacenter*", "inference", "model", "robot*", "software",
           "code", "coding", "programming", "engineer*", "product", "tesla", "spacex", "starship"}
SS_INVEST = {"invest*", "stock", "market", "earnings", "revenue", "margin*", "valuation*",
             "capex", "hyperscaler*", "cloud", "saas", "vc", "venture", "startup*", "founder*",
             "business", "company"}
SS_SCIENCE = {"science", "scientist*", "research*", "study", "physics", "biology", "health",
              "metabolic", "longevity", "sleep", "exercise", "nutrition", "psychedelic*",
              "space", "rocket*", "math", "energy storage", "battery", "nuclear", "fusion", "quantum"}
SS_SECTION_NAME = {
    "Investments": "ss:investments",
    "Tech & AI": "ss:tech",
    "Worth Reading": "ss:reading",
    "Science & Health": "ss:science",
    "Local": "ss:local",
}
# Follow-import buckets (docs/x-import.md) and the sections they file into, in order.
BUCKETS = [
    {"bucket": 0, "key": "tech", "label": "AI & tech", "sections": ["ss:tech"]},
    {"bucket": 1, "key": "invest", "label": "Investing", "sections": ["ss:investments"]},
    {"bucket": 2, "key": "science", "label": "Science & health", "sections": ["fn:science", "ss:science"]},
    {"bucket": 3, "key": "culture", "label": "Culture & ideas", "sections": ["fn:ideas", "ss:reading"]},
    {"bucket": 4, "key": "other", "label": "Other", "sections": []},
]


def load_yaml(path):
    return yaml.safe_load(Path(path).read_text())


def words(s):
    return len(re.findall(r"\b[\w'’-]+\b", s or ""))


def plain(s):
    return re.sub(r"<[^>]+>", "", s or "").strip()


def handle(h):
    h = (h or "").strip().lstrip("@")
    return h if re.fullmatch(r"[A-Za-z0-9_]{1,15}", h) else ""


def js_assign(name, obj):
    raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    raw = raw.replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    return "window." + name + " = " + raw + ";\n"


def section_rows(paper, prefix):
    rows = []
    for s in paper.get("sections") or []:
        if s.get("private") or s.get("enabled") is False:
            continue
        if prefix == "fn" and s["id"] in LEGACY_FN:
            continue
        sid = prefix + ":" + s["id"]
        dek = (s.get("dek") or "").strip()
        rows.append({
            "id": sid,
            "yamlId": s["id"],
            "title": s.get("title") or s["id"],
            "paper": paper["slug"],
            "paperName": paper["name"],
            "blurb": dek or BLURB.get(sid) or s.get("title") or "",
            "maxItems": int(s.get("max_items") or 4),
            "keywords": [],
        })
    return rows


def catalog():
    fn = load_yaml(PAPERS / "field-notes" / "paper.yaml")
    ss = load_yaml(PAPERS / "signal-seeker" / "paper.yaml")
    sections = section_rows(fn, "fn") + section_rows(ss, "ss")
    by_id = {s["id"]: s for s in sections}
    topics = (((fn.get("sources") or {}).get("x") or {}).get("slow") or {}).get("topics") or {}
    for key, words_ in topics.items():
        sid = "fn:" + key
        if sid in by_id and isinstance(words_, list):
            by_id[sid]["keywords"] = [str(w) for w in words_ if isinstance(w, (str, int))]
    # Humor is never guessed from words (paper.yaml). Leave its list empty.
    topic_words = set(str(w) for w in ((((ss.get("sources") or {}).get("x") or {}).get("home_feed") or {}).get("topic_words") or []))
    for sid, pool in (("ss:tech", SS_TECH), ("ss:investments", SS_INVEST), ("ss:science", SS_SCIENCE)):
        if sid in by_id:
            by_id[sid]["keywords"] = [w for w in sorted(pool) if w in topic_words]

    names = {}
    for ed_path in PAPERS.glob("*/editions/*/edition.json"):
        try:
            ed = json.loads(ed_path.read_text())
        except Exception:
            continue
        for sec in ed.get("sections") or []:
            for it in sec.get("items") or []:
                h = handle(it.get("handle"))
                if h and it.get("author") and h.lower() not in names:
                    names[h.lower()] = str(it["author"]).strip()[:80]

    people = {}

    def add(h, lane, name="", kind="", blurb=""):
        h = handle(h)
        if not h or lane not in by_id:
            return
        key = h.lower()
        p = people.get(key)
        if not p:
            p = people[key] = {"handle": h, "name": (name or names.get(key) or "")[:80],
                               "lanes": [], "kind": kind or "", "blurb": (blurb or "")[:160]}
        if name and not p["name"]:
            p["name"] = name[:80]
        if blurb and not p["blurb"]:
            p["blurb"] = blurb[:160]
        if kind and not p["kind"]:
            p["kind"] = kind
        if lane not in p["lanes"]:
            p["lanes"].append(lane)

    curated = json.loads((PAPERS / "field-notes" / "sources" / "curated_accounts.json").read_text())
    for key, group in curated.items():
        if not isinstance(group, dict):
            continue
        sid = "fn:" + key
        for kind in ("voices", "orgs"):
            for h in group.get(kind) or []:
                add(h, sid, kind="institution" if kind == "orgs" else "voice")

    xsrc = (ss.get("sources") or {}).get("x") or {}
    for h in xsrc.get("goats") or []:
        add(h, "ss:goats")
    for h in xsrc.get("must_read") or []:
        add(h, "ss:x")
    accounts = json.loads((PAPERS / "signal-seeker" / "sources" / "x_accounts.json").read_text())
    for a in accounts:
        sid = SS_SECTION_NAME.get(a.get("section") or "")
        lists = " ".join(a.get("lists") or [])
        if "GOAT" in lists:
            add(a.get("handle"), "ss:goats", a.get("name") or "", blurb=a.get("coverage") or "")
        if sid:
            add(a.get("handle"), sid, a.get("name") or "", blurb=a.get("coverage") or "")

    # Public suggestion pools (papers/*/sources/creator_pool.json). Voices first, file order kept.
    suggest_rows = {}

    def remember(sid, item):
        if sid in by_id or sid in ("everyone-else", "your-feed"):
            suggest_rows.setdefault(sid, []).append(item)

    fn_pool_path = PAPERS / "field-notes" / "sources" / "creator_pool.json"
    if fn_pool_path.exists():
        fn_pool = json.loads(fn_pool_path.read_text())
        for key, lane in (fn_pool.get("lanes") or {}).items():
            sid = "fn:" + key
            if sid in by_id and (lane.get("blurb") or "").strip():
                by_id[sid]["blurb"] = lane["blurb"].strip()
        for item in fn_pool.get("pool") or []:
            sid = "fn:" + (item.get("lane") or "")
            add(item.get("handle"), sid, item.get("name") or "", kind=item.get("kind") or "voice", blurb=item.get("blurb") or "")
            remember(sid, item)
            if item.get("lane") == "feed":
                remember("everyone-else", item)
    ss_pool_path = PAPERS / "signal-seeker" / "sources" / "creator_pool.json"
    if ss_pool_path.exists():
        ss_pool = json.loads(ss_pool_path.read_text())
        for item in ss_pool.get("pool") or []:
            sid = SS_SECTION_NAME.get(item.get("section") or "")
            if not sid:
                continue
            add(item.get("handle"), sid, item.get("name") or "", kind="voice", blurb=item.get("blurb") or "")
            remember(sid, item)

    # Field Notes lanes first (the long-form paper), then the order already appended.
    fn_ids = {s["id"] for s in sections if s["paper"] == "field-notes"}

    def sort_lanes(lanes):
        return sorted(lanes, key=lambda s: (0 if s in fn_ids else 1, lanes.index(s)))

    people_list = []
    for p in people.values():
        p["lanes"] = sort_lanes(p["lanes"])
        p["name"] = p["name"] or names.get(p["handle"].lower(), "")
        people_list.append(p)
    people_list.sort(key=lambda p: (p["lanes"][0], p["kind"] == "institution", (p["name"] or p["handle"]).lower()))

    for s in sections:
        s["people"] = [p["handle"] for p in people_list if s["id"] in p["lanes"]]

    def suggest_handles(sid):
        rows = suggest_rows.get(sid) or []
        rows = sorted(rows, key=lambda r: 0 if (r.get("kind") or "voice") in ("voice", "voices") else 1)
        out = []
        for r in rows:
            h = handle(r.get("handle"))
            if h and h not in out:
                out.append(h)
        if len(out) < 3:
            for h in (by_id.get(sid) or {}).get("people") or []:
                if h not in out:
                    out.append(h)
                if len(out) >= 8:
                    break
        return out[:8]

    suggestions = {"everyone-else": suggest_handles("everyone-else")}
    for s in sections:
        suggestions[s["id"]] = suggest_handles(s["id"])

    return {
        "format": "mediabot-pocket-catalog/1",
        "sections": [{k: s[k] for k in ("id", "title", "paper", "paperName", "blurb", "maxItems", "keywords", "people")} for s in sections],
        "people": people_list,
        "suggestions": suggestions,
        "buckets": BUCKETS,
    }


def norm_item(paper_slug, paper_name, date, section_id, it, pin=False):
    if not isinstance(it, dict):
        return None
    t = it.get("type") or "post"
    title = plain(it.get("title") or it.get("headline") or "")
    text = it.get("text") or it.get("summary") or it.get("why") or ""
    answer = ""
    if t == "line":
        text = plain(text)
    elif t == "riddle":
        text, answer = it.get("q") or "", it.get("a") or ""
    elif t == "mathq":
        probs = it.get("problems") or []
        text = "\n".join(p.get("q") or "" for p in probs if p.get("q"))
        answer = "\n".join((p.get("q") or "") + " = " + (p.get("a") or "") for p in probs if p.get("q"))
    elif t == "wason":
        cards = ", ".join(it.get("cards") or [])
        text = (it.get("rule") or "") + ("\n\nCards: " + cards if cards else "")
        answer = (it.get("answer") or "") + ("\n" + it["explanation"] if it.get("explanation") else "")
    elif t == "crossword":
        lines = []
        for direction in ("across", "down"):
            for c in ((it.get("clues") or {}).get(direction) or []):
                if c.get("clue"):
                    lines.append(str(c.get("n") or "") + " " + direction + ". " + c["clue"])
        text = "\n".join(lines)
        title = title or "Mini crossword"
    elif t == "passage":
        title = title or (it.get("label") or "Passage")
    text = plain(text) if t == "line" else (text or "").strip()
    if not text and not title:
        return None
    h = handle(it.get("handle"))
    image, alt, credit = "", "", ""
    img = it.get("image") if isinstance(it.get("image"), dict) else None
    if img and img.get("file"):
        src = PAPERS / paper_slug / "editions" / date / img["file"]
        web = SITE / paper_slug / date / "images" / Path(img["file"]).name
        if web.exists() or src.exists():
            image = "../" + paper_slug + "/" + date + "/images/" + Path(img["file"]).name
            alt = (img.get("alt") or "")[:180]
            credit = (img.get("credit") or "")[:120]
            if not web.exists():
                image = ""
    quoted = None
    q = it.get("quoted")
    if isinstance(q, dict) and (q.get("text") or "").strip():
        quoted = {"author": (q.get("author") or "")[:80], "handle": handle(q.get("handle")),
                  "text": q.get("text").strip()[:600]}
    body = text or title
    item = {
        "id": str(it.get("id") or section_id + "-" + date),
        "type": t,
        "title": title[:180],
        "text": body,
        "author": (it.get("author") or "")[:80],
        "handle": h,
        "url": it.get("url") or it.get("source_url") or "",
        "date": it.get("date") or date,
        "work": (it.get("work") or it.get("where") or "")[:160],
        "paper": paper_slug,
        "paperName": paper_name,
        "section": section_id,
        "edition": date,
        "words": words(title + " " + body),
        "image": image,
        "imageAlt": alt,
        "credit": credit,
    }
    if quoted:
        item["quoted"] = quoted
    if answer:
        item["answer"] = answer.strip()[:800]
    if pin:
        item["pin"] = True
    if t == "joke":
        item["pin"] = True
    if t == "passage":
        item["pin"] = True
    return item


def content(cat):
    papers = {}
    for slug in ("field-notes", "signal-seeker"):
        latest = json.loads((SITE / slug / "latest" / "latest.json").read_text())
        papers[slug] = {"paper": slug, "name": "Field Notes" if slug == "field-notes" else "Signal Seeker",
                        "date": latest["date"], "built_at": latest.get("built_at") or "",
                        "read_min": latest.get("read_min")}
    items = {}
    by_section = {s["id"]: [] for s in cat["sections"]}
    by_handle = {}

    def add_item(item, to_section=True):
        if not item or item["id"] in items:
            if item and to_section and item["section"] in by_section and item["id"] not in by_section[item["section"]]:
                by_section[item["section"]].append(item["id"])
            return
        items[item["id"]] = item
        if to_section and item["section"] in by_section:
            by_section[item["section"]].append(item["id"])
        h = (item.get("handle") or "").lower()
        if h:
            by_handle.setdefault(h, [])
            if item["id"] not in by_handle[h]:
                by_handle[h].append(item["id"])

    for s in cat["sections"]:
        slug, yaml_id = s["paper"], s["id"].split(":", 1)[1]
        eds = sorted((PAPERS / slug / "editions").glob("*/edition.json"))
        chosen = None
        for path in reversed(eds):
            ed = json.loads(path.read_text())
            for sec in ed.get("sections") or []:
                if sec.get("id") == yaml_id and sec.get("items"):
                    chosen = (path.parent.name, sec["items"], ed)
                    break
            if chosen:
                break
        if not chosen:
            continue
        date, raw_items, ed = chosen
        for it in raw_items:
            add_item(norm_item(slug, s["paperName"], date, s["id"], it))
        if s["id"] == "fn:humor" and isinstance(ed.get("joke"), dict):
            add_item(norm_item(slug, s["paperName"], date, s["id"], ed["joke"], pin=True))

    known = {p["handle"].lower() for p in cat["people"]}
    have = set(by_handle)
    for slug in ("field-notes", "signal-seeker"):
        eds = sorted((PAPERS / slug / "editions").glob("*/edition.json"))[-8:]
        for path in reversed(eds):
            ed = json.loads(path.read_text())
            date = path.parent.name
            name = "Field Notes" if slug == "field-notes" else "Signal Seeker"
            for sec in ed.get("sections") or []:
                sid = ("fn:" if slug == "field-notes" else "ss:") + sec.get("id", "")
                for it in sec.get("items") or []:
                    h = handle(it.get("handle")).lower()
                    if not h or h not in known or h in have:
                        continue
                    if it.get("type") not in (None, "post", "evergreen", "story", "funnypost"):
                        continue
                    item = norm_item(slug, name, date, sid if sid in by_section else "ss:x", it)
                    if not item:
                        continue
                    add_item(item, to_section=False)
                    have.add(h)

    built = [p["built_at"] for p in papers.values() if p.get("built_at")]
    source_built_at = max(built) if built else ""
    return {
        "format": "mediabot-pocket-content/1",
        "source_built_at": source_built_at,
        "papers": list(papers.values()),
        "items": items,
        "byHandle": by_handle,
        "bySection": by_section,
    }


def morning_pointer(bundle):
    dates = [p["date"] for p in bundle["papers"]]
    return {
        "format": "mediabot-pocket-latest/1",
        "id": "morning-" + max(dates),
        "kind": "morning",
        "made": bundle["source_built_at"],
        "source_built_at": bundle["source_built_at"],
        "file": None,
        "papers": bundle["papers"],
    }


def write(site=None):
    site = Path(site) if site else SITE
    pocket = site / "pocket"
    (pocket / "editions").mkdir(parents=True, exist_ok=True)
    cat = catalog()
    bundle = content(cat)
    (pocket / "catalog.js").write_text(js_assign("POCKET_CATALOG", cat))
    (pocket / "content.js").write_text(js_assign("POCKET_CONTENT", bundle))
    pointer = morning_pointer(bundle)
    (pocket / "editions" / "morning.json").write_text(json.dumps(pointer, indent=1) + "\n")
    latest = pocket / "editions" / "latest.json"
    if latest.exists():
        try:
            cur = json.loads(latest.read_text())
        except Exception:
            cur = {}
        if cur.get("kind") == "pocket" and cur.get("file"):
            print("pocket: left editions/latest.json (on-demand edition is current)")
        else:
            latest.write_text(json.dumps(pointer, indent=1) + "\n")
    else:
        latest.write_text(json.dumps(pointer, indent=1) + "\n")
    n_items = len(bundle["items"])
    print(f"pocket: {len(cat['sections'])} sections, {len(cat['people'])} people, {n_items} posts, source {bundle['source_built_at']}")
    return cat, bundle


def check():
    cat, bundle = catalog(), None
    # Rebuild in memory and also confirm the written files match the rules.
    write()
    cat = json.loads(re.sub(r"^window\.POCKET_CATALOG = |;\n$", "", (POCKET / "catalog.js").read_text()))
    text = (POCKET / "content.js").read_text()
    assert "<script" not in text.lower()
    ids = {s["id"] for s in cat["sections"]}
    assert "fn:faith" in ids and "ss:investments" in ids and "ss:personal" not in ids
    assert "fn:making" not in ids
    handles = set()
    for p in cat["people"]:
        assert re.fullmatch(r"[A-Za-z0-9_]{1,15}", p["handle"]), p["handle"]
        assert p["handle"].lower() not in handles
        handles.add(p["handle"].lower())
        assert p["lanes"] and all(l in ids for l in p["lanes"])
    assert any(p["handle"].lower() == "paulg" and "fn:ideas" in p["lanes"] for p in cat["people"])
    assert any("ss:goats" in p["lanes"] and p["handle"].lower() == "gavinsbaker" for p in cat["people"])
    humor = next(s for s in cat["sections"] if s["id"] == "fn:humor")
    assert humor["keywords"] == []
    faith = next(s for s in cat["sections"] if s["id"] == "fn:faith")
    nature = next(s for s in cat["sections"] if s["id"] == "fn:science")
    ideas = next(s for s in cat["sections"] if s["id"] == "fn:ideas")
    assert faith["title"] == "Biblical" and nature["title"] == "Nature" and ideas["title"] == "Ideas"
    assert "nature and science" not in nature["blurb"].lower()
    assert "books and ideas" not in ideas["blurb"].lower()
    assert len(cat["suggestions"].get("fn:faith") or []) >= 2
    assert "fn:feed" not in ids
    assert len(cat["suggestions"].get("everyone-else") or []) >= 2
    assert "prayer" in [k.rstrip("*") for k in faith["keywords"]] or any(k.startswith("pray") for k in faith["keywords"])
    latest = json.loads((POCKET / "editions" / "latest.json").read_text())
    assert latest["kind"] == "morning" and latest["source_built_at"]
    assert latest.get("file") is None
    # The bundle is public edition text plus handles. It must not carry a follow list.
    assert "mediabot.follows" not in text and "x_crowd" not in text
    print("pocket check ok")


if __name__ == "__main__":
    if "--check" in sys.argv:
        check()
    else:
        write()
