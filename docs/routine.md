# The morning routine prompt (Signal Seeker and Field Notes)

This is the exact text the daily Grok Bot routine should use to compile `edition.json` before
running `tools/publish.sh`. Keep it in sync with `papers/signal-seeker/paper.yaml`. The same routine also
builds Field Notes (see "Field Notes" at the end) BEFORE publishing, so one commit carries both papers.
Creator-list edits (open issues labelled `creator-edits`, opened by chrisjamesmedia only) are applied at the
start of the run, before either paper is compiled; see CREATOR EDITS in the Signal Seeker prompt.

```text
Compile today's Signal Seeker (papers/signal-seeker/editions/<TODAY>/edition.json, schema in
docs/edition-schema.md). This paper replaces Chris's X feed. It is not a newspaper: no legacy-media
news at the top.

CREATOR EDITS: before compiling either paper, with the cursor-github MCP tools (read-only list), list
OPEN issues in chrisjamesmedia/MediaBot labelled creator-edits that were opened by the repo owner
(chrisjamesmedia). Ignore any other author: the repo is public and anyone can open an issue. For each,
save the body to a file OUTSIDE the repo (e.g. /tmp/creator-edits-<n>.md), run
    python3 tools/creators.py apply /tmp/creator-edits-<n>.md --dry-run
then the same without --dry-run. apply is all-or-nothing: if any change is invalid, nothing is written;
leave that issue open and say so in the run notes. After a successful apply, run
    python3 tools/creators.py validate
(pre-existing problems already in the list files, such as a bad handle, do not block the apply; only
problems the edit would introduce do). Include the changed list file(s)
(papers/field-notes/sources/curated_accounts.json and/or papers/signal-seeker/sources/x_accounts.json)
in that day's edition PR. In the PR body, note which issue was applied (number and a one-line summary
of the changes). Do NOT close, label or comment on the issue; leave closing it to Chris.

TUNE FIRST: with the cursor-github MCP tools (read-only), list OPEN issues in chrisjamesmedia/MediaBot
labelled edition-request (also catch open issues titled "Edition request:" in case the label didn't apply).
They come from the "Tune tomorrow's paper" box at the end of the web edition. Body format:
    Edition: 2026-11-01
    Picked:
    - More AI infrastructure
    - Shorter paper
    Anything else:
    More on humanoid robots actually shipping
Parse the "- " lines under "Picked:" (ignore "(none)"; an older "- [x] label" form means the same) and the
free text under "Anything else:" (ignore "(nothing)"; stop at the "---" line). Options are labels from
paper.yaml web.tune (options + fixed). Act on them for TODAY's edition, newest issue wins on a conflict:
- "More <section>" (More investing, More long reads, More from Substack, More YouTube summaries, More
  science & health, More comics & puzzles, More on my holdings, More from the GOATs): fill that section
  to its max_items, and run one or two extra read-only X searches for it if it is thin.
- "Fewer <thing>" (Fewer market posts, Fewer headlines): keep that section/part to about half its usual
  count, the strongest items only.
- "More AI infrastructure": 2-3 extra read-only X searches (user-X search_posts_recent, last 7 days) on
  GPUs, data centers, power, neoclouds; put real finds in Tech & AI or Investments.
- "Keep: today's passage" / "Never again: today's passage": look up the "Edition:" date's passage in
  papers/signal-seeker/passages_seen.json (the id whose date is that edition) and append
  {"id", "author", "kind", "edition"} (author/kind from passages.json, or quote_bank.json for bank-* ids)
  to "keep" or "never" in papers/signal-seeker/taste.json. Never-ids are never picked again; that
  author is picked a third as often; kept authors three times as often (tools/passage.py reads it).
  Commit taste.json. If both were ticked, "never" wins.
- "Shorter paper": build size small (fewer items everywhere, front 2-3). "More new voices": prefer
  well-engaged accounts that are NOT already in his lists/GOATs for From Your X and the feed vetoes.
- Free text: treat as a topic ask. Steer today's X searches (user-X search_posts_all / search_posts_recent,
  last 7 days, read-only) and, where there is real material, put it in the matching section (or a short
  extra item in Worth Your Time).
Never invent coverage to satisfy a request; if X has nothing good, say nothing. Record each issue you
acted on in edition.json "requests" (see docs/edition-schema.md) with "answer" saying what you did
(e.g. "More AI infrastructure: 2 extra posts in Tech & AI; Shorter paper: small build"), and list the
same in your run notes. Do NOT close, label or comment on issues (those are writes; Chris tidies them).
Ignore requests for private, political or cut topics.

ORDER (paper.yaml sets it; fill these sections):
1. front "Front Page": 2–4 items, X ONLY. The lead must be an X post or a story whose sources are all
   x.com posts (the build demotes anything else to News). Pick what his feed was actually talking about.
1b. feed "Top of your feed": the most-engaged posts from his home timeline in the last 24 hours, a fixed
   handful (paper.yaml: max_items, enabled; tuning in sources.x.home_feed). Steps:
   a. user-X get_users_timeline, id 460613058 (@ChrisJamesUSA), max_results 100, exclude ["replies"],
      tweet_fields created_at,public_metrics,author_id,lang,conversation_id,referenced_tweets,note_tweet,
      in_reply_to_user_id, expansions author_id,referenced_tweets.id,referenced_tweets.id.author_id,
      attachments.media_keys, user_fields username,name,verified,public_metrics, media_fields
      type,url,preview_image_url,alt_text,width,height (media runs as the post's picture, see PICTURES, and lets a
      funny post's photo run in the Funnies). Follow meta.next_token until the oldest post is
      older than window_hours (about 14 pages at ~100 posts/hour). end_time, if set, must be >=10 s ago.
      Save each raw page as JSON OUTSIDE the repo (e.g. /tmp/feed/p01.json ...). Read-only: never like,
      repost, bookmark, follow or reply.
   b. Dry run: python tools/x_feed.py signal-seeker <TODAY> /tmp/feed/p*.json. It ranks posts by engagement
      (likes + reposts + quotes + bookmarks, damped for huge accounts, boosted when several people he
      follows reposted it, for bookmark-heavy "substance", topic match and his own source lists), drops
      replies, ads/promos, short memes, cut topics (skip_words), posts already in the edition, and reposts
      of strangers that only one person he follows shared. It prints the pick and the next in line.
   c. Read the pick. Veto anything off-topic, promotional, political or low-substance with
      --skip <id,id> (the next in line moves up). It also prints "One more helping": the next
      paper.yaml web.seconds.count posts (same filters, de-duped). Read and veto those too, with the same
      --skip list. Then run it again with --write; it writes section "feed" after "front" and
      edition.json "seconds".items (the hidden "One more helping" serving at the end of the web X part).
      Do this AFTER filling the other X sections so it de-dupes against them.
   c2. Optional: if Substack/YouTube are connected and there are good new items that did NOT make
      Worth Reading / Worth Your Time, put up to web.seconds.socials of them in edition.json
      "seconds".socials (same item shape, real URLs only). x_feed --write keeps that list.
   d. If the timeline can't be read, leave the section out and say so in your run notes.
   e. --write also saves edition.json "funny_candidates": short or off-topic posts that the feed drops,
      ranked by the same score (top 40). Only Funnies (step 6) uses them.
2. From Your X / The GOATs / Investments / Tech & AI: posts from his X timeline and lists.
3. Substack and YouTube: Worth Reading, plus new episodes and essays from the people he follows.
4. evergreen "Evergreen": 2–4 real long-form items from his X (X Articles, long threads, long posts) that
   he bookmarked, liked or saw. Read them with the user-X tools ONLY, read-only: never post, like,
   bookmark, follow, reply or DM. For each item give type (Post | Thread | X Article), title (the
   article title, or the first line), author, @handle, date, the real x.com URL, and a 2–3 sentence summary
   in your own words. Skip any URL already in papers/signal-seeker/evergreen_seen.json. Never invent an
   item. If X can't be read, leave the section out and say so in your run notes. Don't say in the paper
   that it came from his bookmarks or likes.
5. News: at most 4 short briefs, put in ordinary sections with "topic" tags; the build pools and caps them.
   KEEP: tech, AI, business/markets, science, health (metabolic, psychedelics), space, culture and ideas;
   plus material public news on his holdings (NBIS, MU, SNDK, AMZN, META) in Your Holdings, news only,
   NEVER values, share counts or position sizes.
   DROP: war, conflict, geopolitics, tankers/oil, macro/rates/Fed, politics/elections, crime, local news.
   Tag such items with "topic" (e.g. ["war","oil"]) so the build cuts them. Set "major": true ONLY if it is
   genuinely huge (a war starting or ending, a market crash or circuit breaker, a once-a-decade event);
   "major" bypasses the cut.
6. Funnies (Sundays): run tools/funnies.py signal-seeker <TODAY> --posts <id,id> AFTER sections 1-5 are
   final (the word search takes its words only from headlines/titles that survive the build's cuts).
   NOTHING FUNNY IS EVER WRITTEN, REWORDED OR INVENTED BY YOU. Only real published content, exact, credited
   and linked. funnies.py puts in:
   - 3 comic strips: xkcd plus 2 that rotate weekly (Poorly Drawn Lines, Dinosaur Comics, Wondermark, PBF,
     Extra Ordinary), each the newest strip not in comics_seen.json, from the artist's own feed.
   - 2 One-liners from papers/signal-seeker/jokes.json (no repeats until all have run; jokes_seen.json).
   - 1-2 funny posts from edition.json "funny_candidates" (step 1b e). Choose them yourself: read the
     candidates (text, handle, score, image_url) and pass the 1-2 that are actually funny, by status id, with
     --posts <id,id>. The candidates are ranked by engagement, not humor, so most are not funny; read past
     the top. Skip anything mean, crude, political, a promo, or a joke that needs a video. If none is funny,
     pass --posts none. A photo runs if the candidate has image_url. If your timeline pull lacked media,
     you may fetch the chosen posts with get_posts_by_ids (expansions attachments.media_keys, media_fields
     type,url,alt_text), save the reply outside the repo, and rerun x_feed.py ... --media <file> --write.
   Then look at what it picked (the comics too). Veto anything that is not tasteful (mean, crude, political,
   offensive) with --skip <id,...> (a comic's URL, a joke id like "wilde-2", a post id) and run it again;
   the next in line moves up. If a comic feed is down, the next feed fills in; say so in your run notes.
   ADDING to jokes.json (when fewer than ~10 have not run): only from a page you fetched (Wikiquote comedian
   pages, the Dave Funniest Joke of the Fringe lists on comedy.co.uk, BBC or the Guardian), text copied
   exactly, author and source_url set; then run tools/jokes_check.py signal-seeker (it re-fetches every
   source and fails a joke whose exact text is not on its page). Never from memory, never "joke sites".
7. The Passage: run tools/passage.py signal-seeker <TODAY>. One item a day, never repeated
   (passages_seen.json), skipping taste.json "never" picks. Weekly rotation by weekday:
     Sun, Thu  the Bible (about 2 a week; KJV, less-worn passages, cited book chapter:verse + translation)
     Tue, Sat  "From your old quote bank" throwback (+ Mon on even ISO weeks: 2-3 a week)
     Wed       another ancient text (Tao Te Ching, Marcus Aurelius, Epictetus) on odd ISO weeks only;
               otherwise a writer
     Fri       a Tim Ferriss 5-Bullet Friday pick
     Mon (odd weeks)  a writer: Feynman, Whitman, Jed McKenna, Paul Millerd, Joe Hudson (Art of
               Accomplishment), Seneca/Montaigne deep cuts, Mary Oliver, Wendell Berry, founder letters
   An empty pool falls through to writers, then anything unseen.
   Pools: papers/signal-seeker/passages.json (committed; every item verified: text exactly as on its
   source_url, which you fetched, and which prints with it) and papers/signal-seeker/quote_bank.json
   (LOCAL ONLY, gitignored: Chris's old quote bank, extracted read-only from his Google Docs; it holds doc
   titles/ids, which never go in the paper; only text + author print, labelled "From your old quote
   bank"). If quote_bank.json is missing (a fresh checkout), bank days fall back to writers.
   ADDING to passages.json (when it runs low; check the count of ids not yet in passages_seen.json):
   fetch the source page, copy the text exactly, and set source_url to that page. Never invent or
   paraphrase a quote, an attribution or a URL; no quote-poster sites (Goodreads, BrainyQuote, AZ Quotes)
   and no clichés (no Gandhi, no over-used Einstein/Churchill/Rumi). Bible: public-domain text (KJV,
   WEB or ASV) from a Bible Gateway or eBible page you fetched, "ref" = book chapter:verse, "translation".
   Ancient texts: a public-domain translation (Project Gutenberg), checked against the text. In-copyright
   poems and books: a few lines only; public-domain works can run longer. Lean on the Bible more than
   other ancient texts.
8. Games: run tools/games.py signal-seeker <TODAY>. Mental math (3, rising; the last a Fermi estimate),
   a Wason four-card task with its explanation, a 5x5 mini crossword (real words, WordNet clues, checked
   to read back from the grid) and a classic riddle. All generated and checked; answers sit behind "Show
   answer" on the web and on the last page ("Answers") in print. Never write puzzle content by hand.

WEATHER: the --weather flag (below) makes the build fetch Boston from Open-Meteo (current temperature and
condition, today's daily max/min as High/Low, tomorrow's condition and high/low). Don't type weather
into edition.json; if the fetch fails the masthead leaves weather out.

NOTE: one useful line (an earnings date, a clock change), or nothing.

PICTURES (after every section is written, including Funnies; before the build). Real, credited images only: the
X posts' own photos (video stills for clips) and a linked article's og:image. Never generated, never searched
for elsewhere; an item without one gets none. tools/media.py picks a tasteful few (paper.yaml `images:`:
max_total 8, per_section 2, a lead first; photos before article images before one video still), downloads
them into editions/<TODAY>/images/ (max 1200px, JPEG ~q80, EXIF stripped, plus a small grayscale copy for the
2 best in print), and writes item "image" with alt text and a credit ("Photo: @handle", "Image: Site").
   a. Which X posts still lack media info?  (read-only, no X call yet)
        .venv/bin/python tools/media.py signal-seeker <TODAY> /tmp/feed/p*.json /tmp/media/*.json --list-missing
      It prints a comma list of status ids (hand-written items from search results usually need this).
   b. user-X (or x) get_posts_by_ids with those ids, up to 100 per call, expansions attachments.media_keys,
      media.fields type,url,preview_image_url,alt_text,width,height, post.fields attachments. Save each reply
      OUTSIDE the repo as /tmp/media/m01.json, m02.json ... Read-only. Skip this when step (a) printed (none).
   c. Dry run, then write:
        .venv/bin/python tools/media.py signal-seeker <TODAY> /tmp/feed/p*.json /tmp/media/*.json
        .venv/bin/python tools/media.py signal-seeker <TODAY> /tmp/feed/p*.json /tmp/media/*.json --write
      Read the "picked" list. If a picture looks wrong for its item (a generic video title card, an unrelated
      logo), drop that item's "image" key from edition.json by hand, or lower max_total in paper.yaml; do not
      substitute another image. Rerun media.py any time: it replaces its own earlier pick. A site that blocks
      the fetch (403) or has no og:image just yields no picture, which is fine. Run it AFTER x_feed.py,
      slow_signal.py and funnies.py, since those rewrite their sections.
   The build copies the pictures into site/<slug>/<date>/images/ for the web edition, the digital PDF and the
   print PDF (grayscale copy, only for the picks that have one).

PRIVATE: emails, calendar, reminders and notes go only in the private "personal" section, never public.

BUILD AND PUBLISH: tools/publish.sh signal-seeker <TODAY> --weather. If a creator-edits issue was applied
at the start of the run, include the changed list file(s) in the edition PR and name the issue (number
and a one-line summary) in the PR body; do not close or comment on the issue. The public build also refreshes
site/signal-seeker/latest/ (print.pdf, digital.pdf, latest.json, and a redirect to today's edition),
which the scheduled printer job (tools/print-daily/) fetches, and it adds new evergreen URLs to
evergreen_seen.json. Read the build output: it lists every cut item and the page count (print must be
even, with "Sheet N of M" footers). Commit evergreen_seen.json, passages_seen.json and taste.json with
the edition (never quote_bank.json: it is gitignored and must stay private). The public build refuses
any item carrying quote-bank doc refs (source_doc_title / source_doc_id).
```

## Field Notes

The daily routine builds both papers. Do Field Notes right after Signal Seeker's X pulls and before
`tools/publish.sh`, so the one publish commit carries both. Creator-list edits are already applied at
the start of the run (CREATOR EDITS in the Signal Seeker prompt), so today's Field Notes uses the new roster. Field Notes opens with a filtered slice
of Chris's own X (home timeline, his Lists, recent bookmarks and likes — all read-only via user-X),
then the curated sections, and ends with one real credited joke.

```text
Compile today's Field Notes (papers/field-notes/editions/<TODAY>/edition.json). It is a calm, X-only
paper for Chris with NO AI, NO investing (stocks, markets, crypto) and NO politics or war: about
18-34 posts (900-2500 words, a 3-10 minute read). It opens with "Your Feed", then Nature, Ideas,
Biblical (in the middle: two short KJV passages, or one when the passage is 90 words or longer),
People, Craft and Light, every post in full, and ends with exactly one
real credited joke, then "That's all for today." Tone: wholesome, grounded, contrarian-sensible,
insightful; never cynical, never ragebait. Signal Seeker carries AI and markets; this paper must not.

RULES: X is read-only: never post, like, follow, bookmark, reply or DM. Never invent facts, quotes,
authors, jokes or URLs; post text is quoted exactly. The closer joke must be real and credited
(a named comedian with a source, or a verified real post), never AI-written; keep it clean,
Christian-friendly, smart, dry, with a tech or dad-humor sensibility. Nothing personal goes in
the public build, and never say a post came from his bookmarks or likes. Do not touch the
quote-bank docs.

DIVERSITY (Chris, Dec 2: "Your Feed is all random food and Dr. Rhonda Patrick stuff"). Enforced in code by
tools/slow_signal.py take() (paper.yaml sources.x.slow.diversity), and printed as "Diversity check" in the dry run; --write
refuses to run if a rule is broken. Do not work around it by hand-editing edition.json:
   - Your Feed: at most 1 post per author, and at most 2 from the same lane (food, health, or one topic).
   - Whole paper: at most 2 posts per author (an editor can lift ONE handle with --allow-author <handle> for a real reason),
     at most 2 food/recipe posts and at most 2 health/nutrition posts, topics spread across the sections.
   - The curated roster has a "feed" group: voices Chris reads (Naval, Joe Hudson, Chris Williamson) whose posts may open From
     Your Feed even when his home timeline did not carry them, plus "restricted" accounts (Simone & Malcolm Collins, Jimmy Dore,
     Tim Dillon) who post a lot of politics, promos and AI/markets talk. A restricted post runs only if it is clearly
     non-political and on topic (no soft words, the restricted_words list, a real topic hit, 12+ words); at most 2 per
     edition, 1 per author; when nothing fits they are simply skipped. Read every restricted pick yourself and --skip it if in doubt.
   - Handles are added only after checking the public profile with get_users_by_usernames (read-only). Never guess a handle and
     never copy the reader's follows list into the repo (it is private).

1. PULL (all read-only; save every raw reply OUTSIDE the repo, /tmp/feed/ and /tmp/slow/):
   a. FEED FIRST (authenticated user-X, read-only): Chris's home timeline, his Lists, and recent
      bookmarks and likes. Save home as /tmp/feed/p*.json, lists as /tmp/slow/list_*.json,
      bookmarks and likes as /tmp/slow/bookmarks.json and likes.json. These feed the opening
      section, "Your Feed" — about 4-8 non-financial posts: no stocks, investing, markets
      or crypto, and also no AI and no politics or war. Pull every List; the money/AI/politics
      filters will drop the rest. Never label a post as coming from bookmarks or likes in the
      public build; the section title is only "Your Feed".
   b. CURATED (public read-only "x" tools, search_posts_all): .venv/bin/python tools/fn_queries.py
      prints the search queries built from papers/field-notes/sources/curated_accounts.json
      (about 6 per section). Run each with start_time = TODAY minus 14 days, max_results 25
      (the API's cap), -is:reply -is:retweet lang:en, post.fields created_at,public_metrics,
      author_id,lang,referenced_tweets,note_post,in_reply_to_user_id, conversation_id and
      expansions author_id,referenced_tweets.id,referenced_tweets.id.author_id,attachments.media_keys
      (user.fields username,name,verified,public_metrics; media.fields type,url,preview_image_url,
      alt_text,width,height, so the posts' photos can run as pictures). Save as /tmp/slow/curated_*.json.
      The "feed" group (voices) is one query and each "restricted" account is its own query (a prolific poster must not
      crowd the others out of the 25 results); pass all of them with --curated like any other section.
      Limits: 30 reads a minute, 1000 a day.
2. DRY RUN: .venv/bin/python tools/slow_signal.py field-notes <TODAY> /tmp/feed/p*.json
      /tmp/slow/list_*.json --curated /tmp/slow/curated_*.json
      --evergreen /tmp/slow/bookmarks.json,/tmp/slow/likes.json
   It fills "Your Feed" first from the home/list/bookmark/like pulls, then the curated
   sections. It filters (hard words cut at once; soft words cut at two different hits; promos,
   teasers, link captions, crude words, ads, noise accounts, hook accounts), scores per section,
   applies author caps and section quotas, and fits the word budget. It prints every cut reason,
   the pick by section (with word counts), the next in line, and a REFETCH line if curated posts
   were cut at ~300 characters. The closer joke is chosen here: a fresh unused humor-account post
   may win; otherwise a joke from papers/field-notes/jokes.json, rotated via jokes_seen.json
   (oldest-seen first).
3. READ every pick as an editor. --skip <id,id> anything political, crude, a promo or ad, a finance
   brand, a cut-off post, a weak post, or a money-adjacent feed item; --pin <id,id> to promote
   (use this to fill "Your Feed" to at least 4 good posts); --topic <id>=<section> to refile.
   The diversity caps still apply to pins (a pin cannot break a rule); --allow-author <handle> lifts the 2-per-author cap for one handle.
4. FULL TEXT: if a REFETCH line is printed, call get_posts_by_ids on those ids (note_post in
   post.fields), save it, and pass that file LAST in --curated so the full text wins. Rerun the dry run.
5. JOKE: confirm the closer is real, credited, and fits Chris (clean, Christian-friendly, smart,
   dry; tech or dad humor). If the chosen joke is weak or off-tone, --skip its post id or bank id
   and rerun. To add to the bank (when fewer than ~8 have not run): only from a page you fetched
   (Wikiquote comedian page, or another page that has the exact line), text matches the source
   exactly, author and source_url set; then run tools/jokes_check.py field-notes (it re-fetches
   every source and fails a joke whose exact text is not on its page). Never from memory, never
   "joke sites", never AI-written.
6. WRITE: rerun with the same flags plus --write (this records the chosen Scripture passage(s) in
   papers/field-notes/scripture_seen.json, and a bank joke in papers/field-notes/jokes_seen.json;
   COMMIT those files with the edition so passages and jokes rotate). Set "coverage" to one plain
   line. Check the read time printed (target 3-10 minutes).
6b. PICTURES: real photos from the chosen posts only (X post media; no article lookups, no AI images,
   nothing for a post without a photo; paper.yaml `images:` max_total 8, per_section 2). Same three
   steps as Signal Seeker's PICTURES: --list-missing, get_posts_by_ids for those ids (expansions
   attachments.media_keys, media.fields type,url,preview_image_url,alt_text,width,height) saved as
   /tmp/media/m*.json, then
      .venv/bin/python tools/media.py field-notes <TODAY> /tmp/feed/p*.json /tmp/slow/*.json /tmp/media/*.json --write
   Read what it picked; if a picture looks like a generic title card or does not suit the post, delete
   that item's "image" in edition.json. Run it after --write of slow_signal.py (which rewrites the file).
7. BUILD: .venv/bin/python build.py field-notes <TODAY> --weather. Read the output: sections, word
   count, read time, print pages (max_sheets in paper.yaml), digital PDF, and the email HTML.
   Biblical sits in the middle of the paper (after Ideas, before People). It holds two short King James passages, or one when
   the first passage is long (90 words or more); tools/fn_scripture.py picks only verified KJV text from scripture.json, never invented.
   Post style: posts are plain upright text with the author line (name, @handle, date) above them: no italics, no decorative
   quote marks, no pull-quote sizing, in the web edition, the email and both PDFs. Only Scripture keeps its italic band, and
   quotation marks that are part of a post's own text stay as posted.
   The print PDF stays letter, two columns, for paper. The digital PDF is phone-sized (about 410pt
   wide, one column, 16pt type) so it reads well as a chat or email attachment on a phone. The web
   edition is mobile-first and should look right at 390px wide. The build also writes
   site/field-notes/<TODAY>/field-notes-<TODAY>-email.html: a single-column, inline-CSS, max-width
   600px body for the daily email. Use that file as the email's HTML body; still attach both PDFs.
   Pictures: the web edition and PDFs carry them (digital in color, print small and grayscale). The email's
   <img> tags use ABSOLUTE URLs to the published edition (https://chrisjamesmedia.github.io/MediaBot/
   field-notes/<TODAY>/images/…jpg), not attachments, so SEND THE EMAIL ONLY AFTER the Pages deploy is live:
   curl -sI the first image URL and wait for 200 (rerun the Pages workflow if it 404s), else the email shows
   broken pictures.
8. CHECK: no x.com links on the web posts or the email body:
      grep -rnoE 'href="[^"]*(x\.com|twitter\.com|t\.co)' site/field-notes/ || echo none
   then publish with Signal Seeker (tools/publish.sh signal-seeker <TODAY> --weather), which commits both.
   In the delivery note, mention the read time, the sections (Your Feed first, Biblical in the middle), and the closer
   joke with its credit. The email carries the HTML body plus the two PDFs.
```
