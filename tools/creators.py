#!/usr/bin/env python3
"""Edit and suggest the creator lists that feed MediaBot's papers.

    python3 tools/creators.py list     [--paper field-notes|signal-seeker] [--lane L] [--json]
    python3 tools/creators.py add      HANDLE LANE [--kind voices|orgs|restricted] [--paper P] [--name N --tier 1-3 --coverage TEXT]
    python3 tools/creators.py remove   HANDLE [--paper P]
    python3 tools/creators.py move     HANDLE LANE [--kind K] [--paper P]
    python3 tools/creators.py suggest  [--paper P] [--lane L] [--limit N] [--no-follows] [--follows FILE]
    python3 tools/creators.py validate [--paper P]
    python3 tools/creators.py apply    CHANGES.json     # what the /creators/ page exports (add / move / remove)
    python3 tools/creators.py site-data                 # JSON the /creators/ page is built from (build.py uses it)

Lists (both are public files in the repo):
    field-notes    papers/field-notes/sources/curated_accounts.json   {lane: {voices|orgs|restricted: [handle, ...]}}
    signal-seeker  papers/signal-seeker/sources/x_accounts.json       [{handle, name, section, tier, lists, coverage}]

Suggestions:
    * the public pool, papers/<paper>/sources/creator_pool.json: real accounts that were looked up read-only on X
      (name and bio matched). Safe to publish.
    * YOUR follows, from /workspace/private-data/x-follows.json (or --follows FILE). Local only: this command reads
      the file, prints to your terminal and never writes it anywhere. That file is personal data and must never be
      committed or bundled into the site (.gitignore blocks x-follows*).
Nothing here posts, follows, likes or messages anyone on X.
"""
import argparse, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = {"field-notes": ROOT / "papers/field-notes/sources/curated_accounts.json",
       "signal-seeker": ROOT / "papers/signal-seeker/sources/x_accounts.json"}
POOL = {p: ROOT / f"papers/{p}/sources/creator_pool.json" for p in SRC}
DEFAULT_FOLLOWS = Path("/workspace/private-data/x-follows.json")
HANDLE_RE = re.compile(r"^[A-Za-z0-9_]{1,15}$")
KINDS = ("voices", "orgs", "restricted")
FN_LANES = ["feed", "faith", "science", "ideas", "people", "craft", "humor"]
REPO = "chrisjamesmedia/MediaBot"


class Err(Exception):
    pass


# ---------- helpers ----------
def norm_handle(s):
    """'@Name', 'x.com/Name', 'https://twitter.com/Name/status/1' -> 'Name'. Raises Err when it is not a real-looking handle."""
    s = (s or "").strip()
    m = re.match(r"^(?:https?://)?(?:www\.|mobile\.)?(?:x|twitter)\.com/@?([^/?#\s]+)", s, re.I)
    if m: s = m.group(1)
    s = s.lstrip("@").strip()
    if not HANDLE_RE.match(s):
        raise Err(f"'{s}' is not an X handle (1-15 letters, numbers or _).")
    return s


def read_json(p):
    return json.loads(Path(p).read_text())


def write_json(p, data, like_text):
    out = json.dumps(data, indent=1, ensure_ascii=False)
    if like_text.endswith("\n"): out += "\n"
    Path(p).write_text(out)


def load_pool(paper):
    try: return read_json(POOL[paper])
    except Exception: return {"pool": [], "lanes": {}}


# ---------- Field Notes (lane -> kind -> [handles]) ----------
def fn_entries(d):
    """Yield (lane, kind, handle) for every account."""
    for lane, g in d.items():
        if lane.startswith("_") or not isinstance(g, dict): continue
        for kind in KINDS:
            for h in g.get(kind) or []: yield lane, kind, h


def fn_find(d, handle):
    for lane, kind, h in fn_entries(d):
        if h.lower() == handle.lower(): return lane, kind, h
    return None


def fn_remove(d, handle):
    f = fn_find(d, handle)
    if not f: raise Err(f"@{handle} is not in Field Notes' list.")
    lane, kind, h = f
    d[lane][kind].remove(h)
    if not d[lane][kind]: d[lane][kind] = []   # keep the key, like the humor lane keeps "orgs": []
    return f


def fn_add(d, handle, lane, kind):
    if kind not in KINDS: raise Err(f"type must be one of {', '.join(KINDS)}.")
    if lane.startswith("_"): raise Err("bad lane")
    if lane not in d and lane not in FN_LANES:
        raise Err(f"unknown lane '{lane}'. Lanes: {', '.join(fn_lanes(d))}.")
    if fn_find(d, handle): raise Err(f"@{handle} is already in the list ({fn_find(d, handle)[0]}). Use move.")
    g = d.setdefault(lane, {})
    g.setdefault(kind, []).append(handle)
    d[lane] = {**{k: g[k] for k in KINDS if k in g}, **{k: v for k, v in g.items() if k not in KINDS}}   # voices, restricted, orgs


def fn_lanes(d):
    return FN_LANES + [k for k in d if not k.startswith("_") and k not in FN_LANES]


# ---------- Signal Seeker (list of dicts) ----------
def ss_sections(d, pool=None):
    out = []
    for x in d:
        if x["section"] not in out: out.append(x["section"])
    for p in (pool or {}).get("pool", []):
        if p.get("section") and p["section"] not in out: out.append(p["section"])
    return out


def ss_find(d, handle):
    for x in d:
        if x["handle"].lstrip("@").lower() == handle.lower(): return x
    return None


# ---------- load / save ----------
def load(paper):
    p = SRC[paper]
    text = p.read_text()
    return json.loads(text), text


def validate(paper, d=None):
    """Return a list of problems (empty = fine)."""
    probs = []
    if d is None: d, _ = load(paper)
    seen = {}
    if paper == "field-notes":
        if not isinstance(d, dict): return ["curated_accounts.json must be an object"]
        for lane, g in d.items():
            if lane.startswith("_"): continue
            if not isinstance(g, dict): probs.append(f"{lane}: must be an object"); continue
            for kind, hs in g.items():
                if kind not in KINDS: probs.append(f"{lane}: unknown list '{kind}'"); continue
                if not isinstance(hs, list): probs.append(f"{lane}.{kind}: must be a list"); continue
                for h in hs:
                    if not isinstance(h, str) or not HANDLE_RE.match(h): probs.append(f"{lane}.{kind}: bad handle {h!r}"); continue
                    k = h.lower()
                    if k in seen: probs.append(f"@{h} appears twice ({seen[k]} and {lane}.{kind})")
                    seen[k] = f"{lane}.{kind}"
    else:
        if not isinstance(d, list): return ["x_accounts.json must be a list"]
        for i, x in enumerate(d):
            h = str(x.get("handle", ""))
            if not h.startswith("@") or not HANDLE_RE.match(h[1:]): probs.append(f"#{i}: bad handle {h!r}")
            elif h.lower() in seen: probs.append(f"{h} appears twice")
            seen[h.lower()] = 1
            if not x.get("section"): probs.append(f"{h}: missing section")
            if x.get("tier") not in (1, 2, 3): probs.append(f"{h}: tier must be 1, 2 or 3")
            if not isinstance(x.get("lists", []), list): probs.append(f"{h}: lists must be a list")
    return probs


def save(paper, d, like_text):
    """Refuse to write when the edit introduces a problem. Problems already in the file (see `validate`) do not block edits."""
    before = set(validate(paper))
    probs = [p for p in validate(paper, d) if p not in before]
    if probs: raise Err("not saved, problems:\n  " + "\n  ".join(probs))
    write_json(SRC[paper], d, like_text)


# ---------- operations (shared by the CLI and `apply`) ----------
def do_add(paper, d, handle, lane, kind=None, name=None, tier=None, coverage=None):
    h = norm_handle(handle)
    if paper == "field-notes":
        fn_add(d, h, lane, kind or "voices")
        warn = ss_overlap(h)
        return f"added @{h} to {lane} ({kind or 'voices'})" + (f"\n  note: {warn}" if warn else "")
    if ss_find(d, h): raise Err(f"@{h} is already in Signal Seeker's list.")
    if lane not in ss_sections(d, load_pool(paper)): raise Err(f"unknown section '{lane}'. Sections: {', '.join(ss_sections(d))}.")
    d.append({"handle": "@" + h, "name": (name or h)[:80], "section": lane, "tier": int(tier or 2), "lists": [], "coverage": (coverage or "")[:200]})
    return f"added @{h} to {lane}"


def ss_overlap(h):
    """Field Notes has no AI or stocks: warn when a handle sits in Signal Seeker's AI / investing sections."""
    try: d = read_json(SRC["signal-seeker"])
    except Exception: return ""
    x = ss_find(d, h)
    return f"@{h} is in Signal Seeker's '{x['section']}' list. Field Notes carries no AI, stocks or politics." if x and x["section"] in ("Investments", "Tech & AI") else ""


def do_remove(paper, d, handle):
    h = norm_handle(handle)
    if paper == "field-notes":
        lane, kind, _ = fn_remove(d, h)
        return f"removed @{h} from {lane}"
    x = ss_find(d, h)
    if not x: raise Err(f"@{h} is not in Signal Seeker's list.")
    d.remove(x)
    return f"removed @{h}"


def do_move(paper, d, handle, lane, kind=None):
    h = norm_handle(handle)
    if paper == "field-notes":
        f = fn_find(d, h)
        if not f: raise Err(f"@{h} is not in Field Notes' list.")
        old_lane, old_kind, real = f
        fn_remove(d, h); fn_add(d, real, lane, kind or old_kind)
        return f"moved @{h}: {old_lane} -> {lane} ({kind or old_kind})"
    x = ss_find(d, h)
    if not x: raise Err(f"@{h} is not in Signal Seeker's list.")
    if lane not in ss_sections(d, load_pool(paper)): raise Err(f"unknown section '{lane}'.")
    old = x["section"]; x["section"] = lane
    return f"moved @{h}: {old} -> {lane}"


def apply_changes(payload, write=True):
    """payload = {"v":1,"paper":"field-notes","changes":[{"op":"add|move|remove","handle":..,"lane":..,"kind":..}]}.
    All-or-nothing: nothing is written unless every change is valid."""
    paper = payload.get("paper")
    if paper not in SRC: raise Err("paper must be field-notes or signal-seeker")
    ch = payload.get("changes")
    if not isinstance(ch, list) or not ch or len(ch) > 200: raise Err("changes must be a list of 1-200 items")
    d, text = load(paper)
    log = []
    for c in ch:
        op = c.get("op")
        if op == "add": log.append(do_add(paper, d, c.get("handle"), str(c.get("lane", "")), c.get("kind"), c.get("name"), c.get("tier"), c.get("coverage")))
        elif op == "move": log.append(do_move(paper, d, c.get("handle"), str(c.get("lane", "")), c.get("kind")))
        elif op == "remove": log.append(do_remove(paper, d, c.get("handle")))
        else: raise Err(f"unknown op {op!r}")
    if write: save(paper, d, text)
    else:
        before = set(validate(paper)); probs = [p for p in validate(paper, d) if p not in before]
        if probs: raise Err("would not save: " + "; ".join(probs))
    return log


def extract_payloads(text):
    """A bare JSON file, or an issue body with one ```json fenced block per paper -> list of payloads."""
    blocks = re.findall(r"```json\s*(.*?)```", text, re.S)
    out = [json.loads(b) for b in blocks] if blocks else [json.loads(text)]
    for o in out:
        if isinstance(o, dict) and "batch" in o: out = o["batch"]; break
    return out


# ---------- suggestions ----------
POLITICS = re.compile(r"\b(trump|biden|maga|democrat\w*|republican\w*|liberal\w*|conservative\w*|congress\w*|senat\w*|politic\w*|election\w*|gop|leftist|woke|activis\w*|policy|governor|campaign|presidential|president|intelligence|patriot\w*|america first|freedom|liberty|subversive|banned|truth|maha|declaration|vigilant|pro-?life|border|nation(al)? ?security)\b", re.I)
# Field Notes has no AI, stocks, money or health-product accounts (best-effort screen on the bio and name)
NOT_FN = re.compile(r"\b(ai|a\.i\.|llms?|agents?|crypto|bitcoin|btc|stocks?|trader|trading|investor|investing|invest\w*|hedge|portfolio|vc|venture|markets?|fintech|startup|founder|co-?founder|ceo|bridgewater|amazon|insurance|md|ph\.?d|doctor|physician|clinical|health\w*|protocols?|carnivore|keto|metabolic|longevity|newsletter|business|money|a16z)\b", re.I)
LANE_WORDS = {
    "faith": r"\b(christian|jesus|bible|pastor|church|gospel|theolog\w*|priest|catholic|scripture)\b",
    "science": r"\b(scien\w*|physic\w*|astronom\w*|astronaut|nature|birds?|wildlife|ocean|space|biolog\w*|ecolog\w*|geolog\w*|hiking|outdoors?)\b",
    "ideas": r"\b(philosoph\w*|poet\w*|essays?|novels?|novelist|stoic\w*|thinker|books?|author|writer|scholar)\b",
    "people": r"\b(stor(y|ies)|history|historian|humans|interviews?|documentar\w*|journalis\w*|memoir\w*|portraits?)\b",
    "craft": r"\b(woodwork\w*|cook\w*|chef|recipes?|garden\w*|design\w*|makers?|craft\w*|bak\w*|knit\w*|architect\w*)\b",
    "humor": r"\b(comed\w*|humou?r\w*|funny|satire|jokes?|cartoon\w*|laugh\w*)\b",
}


def load_follows(path):
    p = Path(path)
    if not p.exists(): return []
    d = json.loads(p.read_text())
    return d.get("follows", d) if isinstance(d, dict) else d


def guess_lane(text):
    """-> (lane, matched word) or (None, None)."""
    best, n, word = None, 0, None
    for lane, rx in LANE_WORDS.items():
        ms = list(re.finditer(rx, text or "", re.I))
        if len(ms) > n: best, n, word = lane, len(ms), ms[0].group(0).lower()
    return best, word


def suggest(paper, lane=None, limit=8, follows_path=None, use_follows=True):
    """-> list of {handle, name, lane, kind, reason, source}. Pool first (public), then local follows."""
    d, _ = load(paper)
    pool = load_pool(paper)
    out, have = [], set()
    if paper == "field-notes":
        have = {h.lower() for _, _, h in fn_entries(d)}
        meta = pool.get("lanes", {})
        for p in pool.get("pool", []):
            if p["handle"].lower() in have or (lane and p["lane"] != lane): continue
            like = [h for h in p.get("like", []) if h.lower() in have]
            lab = meta.get(p["lane"], {}).get("label", p["lane"])
            why = (f"Similar to {' and '.join('@' + h for h in like[:2])}, who are on your list" if like else f"Similar lane: {lab}") + f". {p['blurb']}."
            out.append({"handle": p["handle"], "name": p["name"], "lane": p["lane"], "kind": p["kind"] + "s" if p["kind"] in ("voice", "org") else p["kind"], "reason": why, "source": "pool", "score": 2 if like else 1})
    else:
        have = {x["handle"].lstrip("@").lower() for x in d}
        for p in pool.get("pool", []):
            if p["handle"].lower() in have or (lane and p["section"] != lane): continue
            out.append({"handle": p["handle"], "name": p["name"], "lane": p["section"], "kind": "", "reason": f"Similar lane: {p['section']}. {p['blurb']}.", "source": "pool", "score": 1})
    seen = {o["handle"].lower() for o in out}
    if use_follows:
        path = Path(follows_path) if follows_path else DEFAULT_FOLLOWS
        fl = sorted(load_follows(path), key=lambda f: -(f.get("followers") or 0)) if path.exists() else []
        for f in fl:
            h = f.get("handle", "")
            if not HANDLE_RE.match(h) or h.lower() in have or h.lower() in seen: continue
            bio = f.get("bio") or ""
            if paper == "field-notes":
                if f.get("bucket") in ("ai_tech", "investing", "science_health"): continue
                if POLITICS.search(bio + " " + f.get("name", "")) or NOT_FN.search(bio + " " + f.get("name", "")): continue
                gl, word = guess_lane(bio + " " + f.get("name", ""))
                if not gl or (lane and gl != lane): continue
                out.append({"handle": h, "name": f.get("name", ""), "lane": gl, "kind": "restricted",
                            "reason": f"You follow them; their bio mentions '{word}'. Suggested as 'restricted' (non-political posts only) until you've read a few.", "source": "follows", "score": 3})
            else:
                sec = {"ai_tech": "Tech & AI", "investing": "Investments", "science_health": "Science & Health", "culture": "Worth Reading"}.get(f.get("bucket"))
                if not sec or (lane and sec != lane): continue
                out.append({"handle": h, "name": f.get("name", ""), "lane": sec, "kind": "", "reason": f"You follow them ({sec}).", "source": "follows", "score": 3})
    out.sort(key=lambda o: -o["score"])
    # keep a mix: at most 2 per lane in the first pass so one lane doesn't fill the list
    res, per = [], {}
    for o in out:
        if per.get(o["lane"], 0) < 2: res.append(o); per[o["lane"]] = per.get(o["lane"], 0) + 1
    for o in out:
        if o not in res: res.append(o)
    return res[:limit]


# ---------- the data the /creators/ page is built from (public: no follows) ----------
def site_data():
    fn, _ = load("field-notes"); ss, _ = load("signal-seeker")
    fp, sp = load_pool("field-notes"), load_pool("signal-seeker")
    meta = fp.get("lanes", {})
    lane_keys = [k for k in meta] + [k for k in fn if not k.startswith("_") and k not in meta]
    lanes = []
    for k in lane_keys:
        m = meta.get(k, {})
        accts = [{"h": h, "k": kind} for lane, kind, h in fn_entries(fn) if lane == k]
        lanes.append({"key": k, "label": m.get("label") or k.title(), "blurb": m.get("blurb", ""), "accounts": accts})
    ss_lanes = []
    for s in ss_sections(ss, sp):
        ss_lanes.append({"key": s, "label": s, "blurb": "", "accounts": [
            {"h": x["handle"].lstrip("@"), "n": x.get("name", ""), "c": x.get("coverage", ""), "t": x.get("tier", 2)} for x in ss if x["section"] == s]})
    return {"v": 1, "repo": REPO, "verified": fp.get("verified", ""),
            "papers": {
                "field-notes": {"title": "Field Notes", "lanes": lanes,
                                "pool": [{"h": p["handle"], "n": p["name"], "l": p["lane"], "k": p["kind"] + "s" if p["kind"] in ("voice", "org") else p["kind"], "b": p["blurb"], "like": p.get("like", [])} for p in fp.get("pool", [])]},
                "signal-seeker": {"title": "Signal Seeker", "lanes": ss_lanes,
                                  "pool": [{"h": p["handle"], "n": p["name"], "l": p["section"], "k": "", "b": p["blurb"], "like": []} for p in sp.get("pool", [])]}}}


# ---------- CLI ----------
def cmd_list(a):
    for paper in ([a.paper] if a.paper else list(SRC)):
        d, _ = load(paper)
        print(f"== {paper}")
        if paper == "field-notes":
            if a.json: print(json.dumps({k: v for k, v in d.items() if not k.startswith("_")}, indent=1)); continue
            for lane in fn_lanes(d):
                if a.lane and lane != a.lane: continue
                g = d.get(lane) or {}
                for kind in KINDS:
                    if g.get(kind): print(f"{lane:8} {kind:10} " + " ".join("@" + h for h in g[kind]))
        else:
            rows = [x for x in d if not a.lane or x["section"] == a.lane]
            if a.json: print(json.dumps(rows, indent=1)); continue
            for x in rows: print(f"{x['section']:17} t{x['tier']} {x['handle']:20} {x['name']}")


def mutate(a, fn):
    paper = a.paper
    d, text = load(paper)
    msg = fn(paper, d)
    save(paper, d, text)
    print(msg)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    def P(name, default="field-notes"):
        s = sub.add_parser(name); s.add_argument("--paper", choices=list(SRC), default=default); return s
    s = P("list", None); s.add_argument("--lane"); s.add_argument("--json", action="store_true")
    s = P("add"); s.add_argument("handle"); s.add_argument("lane"); s.add_argument("--kind", choices=KINDS, default="voices")
    s.add_argument("--name"); s.add_argument("--tier", type=int, choices=(1, 2, 3)); s.add_argument("--coverage")
    s = P("remove"); s.add_argument("handle")
    s = P("move"); s.add_argument("handle"); s.add_argument("lane"); s.add_argument("--kind", choices=KINDS)
    s = P("suggest"); s.add_argument("--lane"); s.add_argument("--limit", type=int, default=8); s.add_argument("--no-follows", action="store_true"); s.add_argument("--follows"); s.add_argument("--json", action="store_true")
    s = P("validate", None)
    s = sub.add_parser("apply"); s.add_argument("file"); s.add_argument("--dry-run", action="store_true")
    sub.add_parser("site-data")
    a = ap.parse_args(argv)
    try:
        if a.cmd == "list": cmd_list(a)
        elif a.cmd == "add": mutate(a, lambda p, d: do_add(p, d, a.handle, a.lane, a.kind, a.name, a.tier, a.coverage))
        elif a.cmd == "remove": mutate(a, lambda p, d: do_remove(p, d, a.handle))
        elif a.cmd == "move": mutate(a, lambda p, d: do_move(p, d, a.handle, a.lane, a.kind))
        elif a.cmd == "suggest":
            rows = suggest(a.paper, a.lane, a.limit, a.follows, not a.no_follows)
            if a.json: print(json.dumps(rows, indent=1)); return 0
            for r in rows: print(f"@{r['handle']:16} {r['lane']:14} [{r['source']}] {r['name']}\n    {r['reason']}")
            if not rows: print("no suggestions (everything in the pool is already in the list).")
        elif a.cmd == "validate":
            bad = False
            for paper in ([a.paper] if a.paper else list(SRC)):
                probs = validate(paper)
                print(f"{paper}: " + ("ok" if not probs else "PROBLEMS\n  " + "\n  ".join(probs))); bad = bad or bool(probs)
            return 1 if bad else 0
        elif a.cmd == "apply":
            for payload in extract_payloads(Path(a.file).read_text()):
                if a.dry_run: print("\n".join(apply_changes(payload, write=False)) + "\n(dry run: nothing written)")
                else: print("\n".join(apply_changes(payload)))
        elif a.cmd == "site-data": print(json.dumps(site_data(), ensure_ascii=False))
    except Err as e:
        print("error: " + str(e), file=sys.stderr); return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
