# Creator lists: editing and suggestions

The X accounts that feed the papers live in two public files. Chris edits them from his phone on **/creators/**
(`site/creators/`), or from a terminal with `tools/creators.py`.

| Paper | File | Shape |
| --- | --- | --- |
| Field Notes | `papers/field-notes/sources/curated_accounts.json` | `{lane: {voices: [...], restricted: [...], orgs: [...]}}`. `restricted` = only clearly non-political, on-topic posts pass |
| Signal Seeker | `papers/signal-seeker/sources/x_accounts.json` | `[{handle: "@x", name, section, tier 1-3, lists, coverage}]` |

Lane names shown on the page (Your Feed, Biblical, Nature, Ideas, People, Craft, Light) come from
`papers/field-notes/sources/creator_pool.json` (`lanes`); the lane keys in the JSON (`feed, faith, science, ideas,
people, craft, humor`) do not change when a label does. Hand-edits to the JSON still work; the page and CLI keep the same format.

## The /creators/ page (static, mobile-first)
* Shows each lane with its creators, a search box, **Add a creator**, **Move** (to a lane, or change type) and **Remove** on every row.
* Edits are held in the browser (`localStorage` `mediabot.creators.v1`) as a small change list, so a rebuilt list never loses them. The paper files are untouched until the changes are sent.
* **Review and send** has three outputs:
  1. **Send to MediaBot**: opens a pre-filled new issue on `chrisjamesmedia/MediaBot`, label `creator-edits`, with one ```` ```json ```` block per paper (public: only handles).
  2. **Copy changes**: the same text, to paste anywhere.
  3. **Copy as commands**: `tools/creators.py add|move|remove ...` lines.
* The page is built by `build.py --creators` (also part of the full index build) from the current lists, so rebuild after the lists change.

### Routine step: apply creator-edits issues
Each morning, before compiling either paper: list open issues labelled `creator-edits` **opened by the repo owner (chrisjamesmedia)**.
Ignore any other author: the repo is public and anyone can open an issue. For each: save the body to a file outside the repo,
run `python3 tools/creators.py apply /tmp/issue.md --dry-run`, then without `--dry-run`, and include the changed list file(s) in
that day's edition PR. In the PR body, note which issue was applied (number and a one-line summary). Do not close, label or
comment on the issue; leave closing it to Chris. `apply` is all-or-nothing: if any change is invalid, nothing is written
(leave that issue open and say so in the run notes). Run `python3 tools/creators.py validate` after.

## CLI
```
python3 tools/creators.py list [--paper P] [--lane L]
python3 tools/creators.py add HANDLE LANE [--kind voices|orgs|restricted] [--paper signal-seeker --name N --tier 2]
python3 tools/creators.py move HANDLE LANE [--kind K]
python3 tools/creators.py remove HANDLE
python3 tools/creators.py suggest [--lane L] [--limit N] [--no-follows] [--follows FILE]
python3 tools/creators.py validate
python3 tools/creators.py apply FILE [--dry-run]
```
Handles accept `@x`, `x.com/x` links and bare names, and are validated (1-15 letters, numbers, `_`; one place per list). Output keeps the existing JSON formatting, so diffs show only the change. `add` warns if a Field Notes handle sits in Signal Seeker's AI or investing lists (Field Notes carries no AI, stocks or politics).

## Where suggestions come from
1. **The public pool** (`papers/<paper>/sources/creator_pool.json`): real accounts, each looked up read-only on X and checked (name and bio matched; hijacked or renamed handles were dropped). Each has a one-line blurb restating its own bio, and `like` = accounts already on the list it is similar to. Reasons shown: "Similar to @a and @b, who are on your list", "Similar lane", "Similar to @x, which you just added". Field Notes pool: no politics, AI or markets accounts. **To add to the pool: look the handle up first** (X MCP `get_users_by_usernames`) and copy the name/bio faithfully; never invent a handle.
2. **Chris's own follows, on his device only.**
   * Web: if he imported his follows on /profile/ (`mediabot.follows.v1`, stored in his browser), the editor reads them in memory for "You follow them" cards and for search. Nothing is uploaded, and they are never in the page or repo.
   * CLI: `suggest` reads `/workspace/private-data/x-follows.json` (or `--follows FILE`), prints to the terminal only, and writes nothing. For Field Notes it skips AI, investing and health buckets and anything whose bio hints at politics, matches a lane by bio words, and proposes them as `restricted`.

**Never** commit, bundle or render a follow list. `x-follows*` is gitignored; only an individual public handle that Chris actually adds to the curated list is committed.

## Keeping the pool honest
`creator_pool.json` carries a `verified` date. Re-run the lookup before relying on it after a few months: accounts get renamed, suspended or sold.
