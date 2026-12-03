#!/usr/bin/env python3
"""Rank a public X home timeline into PocketMedia's For You section.

The browser never calls X. The morning routine fetches the reader's reverse-chronological
home timeline (read-only) and passes that JSON here. This script keeps public posts only,
drops replies, and writes the top N into an edition file.

    python3 tools/pocket_for_you.py papers/pocket/sources/timeline.json site/pocket/editions/<id>.json --n 4

--n is the For You slider (default 4). Posts already used in other sections of the edition
are skipped. A follow list is never read or written.

Score = (bookmarks * 6 + likes * 2 + reposts * 1) * 0.5 ** (age_hours / 18).
Bookmarks weigh the most, then likes, then reposts. The half-life is 18 hours.
"""
import argparse, datetime, json, sys
from pathlib import Path

HALF_LIFE_HOURS = 18


def load(path):
    return json.loads(Path(path).read_text())


def metrics(raw):
    m = raw.get("public_metrics") or raw.get("metrics") or {}
    return {
        "like_count": int(m.get("like_count") or raw.get("like_count") or 0),
        "bookmark_count": int(m.get("bookmark_count") or raw.get("bookmark_count") or 0),
        "repost_count": int(m.get("repost_count") or m.get("retweet_count") or raw.get("repost_count") or 0),
    }


def is_reply(raw):
    if raw.get("reply") is True or raw.get("in_reply_to_user_id"):
        return True
    for ref in raw.get("referenced_tweets") or []:
        if isinstance(ref, dict) and ref.get("type") == "replied_to":
            return True
    return False


def text_of(raw):
    note = raw.get("note_tweet")
    if isinstance(note, dict) and (note.get("text") or "").strip():
        return note["text"].strip()
    if isinstance(note, str) and note.strip():
        return note.strip()
    return (raw.get("text") or "").strip()


def normalize(doc):
    """Accept the pocket timeline file or a raw X API timeline payload."""
    if isinstance(doc, dict) and isinstance(doc.get("posts"), list) and "data" not in doc:
        posts = []
        for raw in doc["posts"]:
            if not isinstance(raw, dict) or is_reply(raw):
                continue
            author = raw.get("author") or {}
            handle = (author.get("handle") or raw.get("handle") or "").lstrip("@")
            text = text_of(raw)
            if not raw.get("id") or not handle or not text:
                continue
            posts.append({
                "id": str(raw["id"]),
                "url": raw.get("url") or "https://x.com/%s/status/%s" % (handle, raw["id"]),
                "handle": handle,
                "name": author.get("name") or raw.get("name") or "",
                "created_at": raw.get("created_at") or "",
                "text": text,
                "metrics": metrics(raw),
                "media_preview_url": raw.get("media_preview_url") or "",
            })
        return posts, doc.get("fetched_at")
    data = (doc or {}).get("data") or []
    includes = (doc or {}).get("includes") or {}
    users = {u.get("id"): u for u in includes.get("users") or [] if isinstance(u, dict)}
    media = {m.get("media_key"): m for m in includes.get("media") or [] if isinstance(m, dict)}
    tweets = {t.get("id"): t for t in includes.get("tweets") or [] if isinstance(t, dict)}
    posts = []
    for raw in data:
        if not isinstance(raw, dict) or is_reply(raw):
            continue
        source = raw
        for ref in raw.get("referenced_tweets") or []:
            if isinstance(ref, dict) and ref.get("type") == "retweeted" and tweets.get(ref.get("id")):
                source = tweets[ref["id"]]
                break
        user = users.get(source.get("author_id")) or users.get(raw.get("author_id")) or {}
        handle = (user.get("username") or "").lstrip("@")
        text = text_of(source)
        if not source.get("id") or not handle or not text:
            continue
        preview = ""
        keys = ((source.get("attachments") or {}).get("media_keys") or [])
        if keys and media.get(keys[0]):
            preview = media[keys[0]].get("preview_image_url") or media[keys[0]].get("url") or ""
        posts.append({
            "id": str(source["id"]),
            "url": "https://x.com/%s/status/%s" % (handle, source["id"]),
            "handle": handle,
            "name": user.get("name") or "",
            "created_at": source.get("created_at") or raw.get("created_at") or "",
            "text": text,
            "metrics": metrics(source),
            "media_preview_url": preview,
        })
    return posts, (doc or {}).get("fetched_at")


def age_hours(created, now):
    if not created:
        return HALF_LIFE_HOURS
    try:
        dt = datetime.datetime.fromisoformat(created.replace("Z", "+00:00"))
    except ValueError:
        return HALF_LIFE_HOURS
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    delta = (now - dt).total_seconds() / 3600
    return max(0, delta)


def score(post, now):
    m = post["metrics"]
    weight = m["bookmark_count"] * 6 + m["like_count"] * 2 + m["repost_count"]
    decay = 0.5 ** (age_hours(post["created_at"], now) / HALF_LIFE_HOURS)
    return weight * decay


def used_keys(edition):
    keys = set()
    for sec in (edition or {}).get("sections") or []:
        if sec.get("id") in ("for-you", "your-feed"):
            continue
        for it in sec.get("items") or []:
            if it.get("id"):
                keys.add(str(it["id"]))
            if it.get("url"):
                keys.add(it["url"])
            handle = (it.get("handle") or "").lstrip("@").lower()
            if handle and it.get("text"):
                keys.add(handle + ":" + it["text"].strip()[:80])
    return keys


def rank(posts, now, n, skip):
    ranked = []
    seen = set()
    for post in posts:
        key = post["handle"].lower() + ":" + post["text"][:80]
        if post["id"] in skip or post["url"] in skip or key in skip or post["id"] in seen:
            continue
        seen.add(post["id"])
        ranked.append((score(post, now), post))
    ranked.sort(key=lambda pair: (-pair[0], pair[1]["created_at"] or ""))
    return [post for _, post in ranked[:n]]


def as_items(posts):
    items = []
    for post in posts:
        item = {
            "id": "for-you-" + post["id"],
            "type": "post",
            "title": "",
            "text": post["text"],
            "author": post["name"],
            "handle": post["handle"],
            "url": post["url"],
            "date": post["created_at"],
            "words": len(post["text"].split()),
        }
        if post.get("media_preview_url"):
            item["media_preview_url"] = post["media_preview_url"]
        items.append(item)
    return items


def write_section(edition, items, updated):
    edition = dict(edition or {})
    edition.setdefault("format", "mediabot-pocket-edition/1")
    sections = [s for s in (edition.get("sections") or []) if s.get("id") not in ("for-you", "your-feed")]
    section = {
        "id": "for-you",
        "title": "For You",
        "blurb": "For You: top posts from people you follow, updated %s." % (updated or "on the next build"),
        "items": items,
    }
    sections.insert(0, section)
    edition["sections"] = sections
    if updated:
        edition["for_you_at"] = updated
    return edition


def main(argv):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("timeline")
    p.add_argument("edition")
    p.add_argument("--n", type=int, default=4)
    p.add_argument("--now", default="")
    args = p.parse_args(argv)
    n = args.n if args.n and args.n > 0 else 4
    now = datetime.datetime.fromisoformat(args.now.replace("Z", "+00:00")) if args.now else datetime.datetime.now(datetime.timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=datetime.timezone.utc)
    posts, fetched = normalize(load(args.timeline))
    dest = Path(args.edition)
    edition = load(dest) if dest.exists() else {}
    picked = rank(posts, now, n, used_keys(edition))
    updated = fetched or now.isoformat()
    out = write_section(edition, as_items(picked), updated)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    print("for you: %d post(s) -> %s" % (len(picked), dest))


def self_check():
    now = datetime.datetime(2026, 12, 2, 18, 0, tzinfo=datetime.timezone.utc)
    raw = {"data": [
        {"id": "1", "text": "A reply", "created_at": "2026-12-02T17:00:00Z", "author_id": "u",
         "referenced_tweets": [{"type": "replied_to", "id": "9"}], "public_metrics": {"like_count": 100, "bookmark_count": 100, "retweet_count": 100}},
        {"id": "2", "text": "Loved and bookmarked", "created_at": "2026-12-02T16:00:00Z", "author_id": "u",
         "public_metrics": {"like_count": 10, "bookmark_count": 30, "retweet_count": 1}},
        {"id": "3", "text": "Just likes", "created_at": "2026-12-02T17:30:00Z", "author_id": "u",
         "public_metrics": {"like_count": 40, "bookmark_count": 0, "retweet_count": 0}},
        {"id": "4", "text": "Already used", "created_at": "2026-12-02T17:00:00Z", "author_id": "u",
         "public_metrics": {"like_count": 1, "bookmark_count": 50, "retweet_count": 1}},
    ], "includes": {"users": [{"id": "u", "username": "paulg", "name": "Paul Graham"}]}}
    posts, _ = normalize(raw)
    assert [p["id"] for p in posts] == ["2", "3", "4"]
    edition = {"sections": [{"id": "fn:ideas", "items": [{"id": "4", "handle": "paulg", "text": "Already used"}]}]}
    picked = rank(posts, now, 4, used_keys(edition))
    assert [p["id"] for p in picked] == ["2", "3"], picked
    assert score(posts[0], now) > score(posts[1], now)
    print("pocket_for_you self-check ok")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--self-check":
        self_check()
    else:
        main(sys.argv[1:])
