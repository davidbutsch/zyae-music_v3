# Why recommendations lean mainstream, and what could fix it

Notes for investigation. Claims marked **(verify)** are from memory and should be
checked before relying on them.

> **Update 2026-12-15:** see `recommendations-experiments.md`. Two premises below
> turned out wrong: a radio's rank does not follow popularity (ρ ≈ 0.03), and radios
> give play counts only for music videos, not audio tracks. The candidate pool, not the
> scoring, is what makes radios mainstream. Radios now use a flatter rank decay and a
> popularity cost.

## 1. Where the bias comes from

| Source | Where | Why it pulls toward the mainstream |
|---|---|---|
| Unauthenticated radio (`get_watch_playlist(radio=True)`) | `ytSources.ts` → `getRadio`, used by every mix, Discover, moods, personalized radio | With no signed-in user, YouTube builds the radio from what *most* listeners of the seed play next. Hits by big artists win. |
| Rank-only closeness | `refreshGenreMixes.ts`, `refreshMixes.ts`, `personalizedRadio.ts`: `1 - rank / 60` | A radio's first tracks, usually the most popular, score highest. Nothing in the scoring counts popularity as a cost. |
| Taste score favours known artists | `scoring.ts` → `taste()` (0.4 × artist weight) | Artists the user already likes, and their "related" artists, are usually the well-known ones. |
| Genre and mood pages | `refreshDiscovery.ts`, `refreshMoods.ts` | These are YouTube's editorial and chart lists: mainstream by design. |
| One hop from the seed | every builder | Candidates are only ever the seed's own radio. Going further out from the seed (a radio of a radio) is where less-known music is. |

The unauthenticated radio is the root cause, but the scoring makes it worse: popularity
is never a cost. So even when a radio has deep cuts at positions 30–50, they lose to the
top 10.

## 2. Measure it first

A "mainstream score" per mix would show whether any change helps:

- **Track plays:** YouTube Music's view counts (`get_song` → `videoDetails.viewCount`;
  `script.py` already calls `get_song`). Report the median log10(views) per mix.
- **Artist size:** subscriber counts from `get_artist` (`subscribers`). Report the
  share of a mix's artists over about 1M subscribers.
- **Novelty:** the share of a mix's artists the user has never played or saved.

Log these per mix on each rebuild (a few lines in `refreshGenreMixes` and
`refreshMixes`), then compare before and after each change below. View counts also feed
option 3a directly.

## 3. Options

Ordered from cheapest to most effort.

### 3a. Make popularity a cost in scoring (small, works with what we have)

- Fetch view counts for candidates, and cache them per track in Mongo: they change slowly.
- Subtract `λ · max(0, log10(views) - pivot)` in `score()`, so a track past roughly 50M
  views needs to be a closer match to win.
- Expose λ as an "adventurousness" setting per user, or per mix (e.g. higher for
  Discover).
- **Cost:** one `get_song` per new candidate. That's a lot per rebuild (hundreds), so
  cache aggressively. The radio's own response may already include view counts per
  track **(verify)**.
- **Risk:** low. It's a tuning knob, and λ = 0 is today's behaviour.

### 3b. Go further from the seed, and favour radio positions past the top (small)

- Take radio positions 15–50 rather than 0–15, or flatten the rank decay
  (`1 - rank / 150`).
- **Two hops:** run the radios of a few of the first radio's lesser-known tracks (ones
  below a view-count threshold), and take tracks from those. Each hop drifts away from
  the hits.
- **"You might also like"** (`get_song_related`, already wrapped as `getRelatedTracks`):
  only personalized radio uses it today. Add it to the genre and artist mixes.
- **Cost:** more `get_watch_playlist` calls, which are cached for 6 h. Watch YouTube's
  rate limits.
- **Risk:** a second hop can drift off-genre. Our audio analysis can catch that (3d).

### 3c. Artist graph walks with a size ceiling (small to medium)

- `get_artist` returns related artists ("Fans might also like") **(verify the field
  name in our wrapper)**.
- Walk 2–3 hops out from the user's top artists. Keep the artists under a subscriber
  ceiling (e.g. under 500k) whom the user hasn't played, then take their top tracks.
- This is how "small artists like the ones you like" lists are usually made.
- **Cost:** one `get_artist` per artist visited, and artist pages change slowly, so
  they cache for days.

### 3d. Use our own audio embeddings to rerank by sound (medium, the biggest win)

Every analyzed track already has a Discogs-EffNet mean embedding (1280 numbers) in
`trackanalyses`. That gives a measure of sound similarity that knows nothing about
popularity, which is exactly what's missing.

- **Taste centroids:** for each genre mix (or each liked-track cluster), average the
  embeddings of the user's liked tracks in it. Or keep several centroids per genre:
  k-means over the liked tracks gives "your Cloud Rap side" and "your ambient side".
- **Reranking:** score candidates by cosine similarity to the nearest centroid, and
  blend that into `score()`. A deep cut that *sounds* like what the user likes can beat
  a hit that doesn't.
- **The catch:** candidates must be analyzed, which means downloading audio. On the Pi
  a full track is about 15–20 s to download plus 5–10 s to analyze.
- **Cheaper analysis:** analyze a 30 s excerpt. yt-dlp's `--download-sections "*60-90"`
  fetches only part of the file **(verify speed with the current yt-dlp)**. Analysis of
  30 s is about 1 s. That's enough for genre, mood and a decent embedding.
- **Candidate pool job:** a nightly job like `analyzeLikedTracks` that analyzes
  excerpts of the top unanalyzed candidates from recent mixes (a few hundred a night,
  with pauses). Over time the catalogue of analyzed tracks grows, and so does the reach
  of reranking.
- **Nearest-neighbour search:** once a few thousand tracks have embeddings, search
  them directly (brute force over a few thousand vectors is fine on the Pi). That gives
  recommendations that never touch YouTube's popularity ranking at all.
- An approachability model is parked in `todos.md`.

### 3e. Outside sources of "similar, but less known" (medium)

Each needs mapping results back to YouTube Music video ids: one `search` per track
("artist title", filter tracks). So use them for seeds and candidates, not for whole
playlists.

- **ListenBrainz** **(verify the API details)**
  - What it offers: open data with no key needed for reads. LB Radio takes prompts like
    `artist:(…)` and `tag:(…)` and has *easy / medium / hard* modes; hard mode is meant
    for deep cuts. It also has similar-artist and similar-recording datasets.
  - Fit: probably the best match for this problem.
- **Last.fm API** (free key)
  - What it offers: `track.getSimilar`, `artist.getSimilar` and `tag.getTopTracks`.
    Listener counts come with every track and artist, which makes "similar but under N
    listeners" easy to filter.
  - Fit: tags line up loosely with our Discogs styles (`tag.getTopTracks` with
    "cloud rap").
- **Discogs API** (free key)
  - What it offers: search releases by *style*, which is the same vocabulary as our
    analysis ("Cloud Rap", "Dark Ambient"), plus year and have/want counts, which make
    a popularity proxy.
  - Fit: good for finding less-known releases in a user's exact styles.
- **MusicBrainz:** tags and relationships, with no key. Useful alongside the others
  rather than on its own.
- **Spotify:** its recommendations, related-artists and audio-features endpoints were
  closed to new apps in late 2024 **(verify)**, so it's not an option.

### 3f. YouTube Music community playlists (small)

- `search(filter="community_playlists")` with style and mood words ("cloud rap
  underground", "dark ambient").
- These are made by listeners, not by YouTube's charts, and are often less mainstream.
- Use their tracks as candidates, scored and reranked as usual (best with 3a or 3d).

### 3g. Signed-in YouTube Music (large; think about the risks)

- ytmusicapi supports signed-in use, through browser cookie headers or OAuth **(verify
  the current OAuth requirements; they changed in 2024)**.
- Signed in, radios and "My Supermix"-style lists are personalized to that account's
  history, which fixes the problem at its root.
- **Downsides:**
  - Needs each user's own Google session, or one shared account, which isn't really
    personal.
  - Fragile: cookies expire.
  - It's against YouTube's terms in a way that could get an account flagged.
  - The personalization reflects the account's YouTube history, not ours.
- Probably not worth it for a small self-hosted app, but it's the most direct fix.

### 3h. Our own listeners (later)

Collaborative filtering across our users ("people who saved X also saved Y") won't
help with 7 users, mostly idle. Keep it in mind if usage grows.

## 4. Suggested order

1. **Measure (§2)** so changes can be compared. Small.
2. **3a + 3b together:** popularity as a cost, flatter rank decay, related tracks in more
   places. Hours of work, with immediate effect, tunable by one number.
3. **3d:** analyze excerpts of candidates nightly, and rerank by embedding similarity.
   This is the strongest lever, because it uses something we have that YouTube's
   anonymous radio doesn't: what *this* user's music sounds like. It also improves
   genre fit, which the genre mixes guess at today for unanalyzed radio tracks (`fit()`
   returns 0.5).
4. **3e (ListenBrainz hard mode or Last.fm),** as an extra candidate source where
   YouTube's pool is too thin.

## 5. Open questions to check

- Does `get_watch_playlist` return view counts per track, or only `get_song`?
- How fast is a partial download (`--download-sections`) on the Pi compared with a
  full one, and does YouTube throttle it differently?
- Is a 30 s excerpt's embedding close to the full track's? Test on already-analyzed
  liked tracks: cosine similarity between the excerpt and the full mean.
- ListenBrainz: parked in `todos.md`.
