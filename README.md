# Zyae Music: recommendations

How Zyae Music learns what a user likes and turns that into recommendations: the
**taste profile** (the profile builder) and the **recommendation engine** that reads it
(personalized Similar, mixes, new releases and the signed-in home page).

All recommendation data comes from YouTube Music through ytmusicapi. No third-party
recommendation service is involved: no public service accepts an arbitrary user profile
and returns recommendations (`P(x | profile)`), but YouTube Music answers "what is
similar to this one item" (`P(x | seed)`). The engine asks that question for many items
of the user's profile and combines the answers with the profile's weights:

```
P(x | profile)  ≈  Σ over seeds s:  P(x | s) · P(s | profile)
```

The code lives in
[backend/src/shared/services/recommendations/](backend/src/shared/services/recommendations/).

## Overview

```
 player ──(each track played)──▶ POST /api/users/me/listens ──▶ Listen collection
                                                                    │
 saved artists/albums, Saved Tracks playlist, listens ──▶ buildTasteProfile ──▶ TasteProfile
                                                                    │
                       ┌────────────────────────────┬───────────────┴──────────┐
                       ▼                            ▼                          ▼
          GET /api/tracks/:id/queue         refreshMixes              GET /api/home/feed
          (Similar, and any single       (mix playlists, one slot     (mixes, jump back in,
           track's queue)                  per mix, kept per user)      more like, new releases)
```

## 1. Recording what is played

The player ([client/src/features/player/components/Audio.tsx](client/src/features/player/components/Audio.tsx),
`trackListening` / `sendListen`) measures how long each track really played. Time skipped
by seeking does not count. It also records whether the track reached its end. It sends
one listen per track when the player moves to another track, when a track ends, and when
the page closes (with `keepalive`, so the request survives the page closing). Only
signed-in users are recorded.

The server ([recordListen.ts](backend/src/routers/users/controllers/recordListen.ts))
stores it in the `listens` collection (`ListenModel`):

| Field | Meaning |
|---|---|
| `track` | The track's metadata: id, title, artists, album, thumbnails |
| `listenedSeconds` / `durationSeconds` | How much of it played |
| `ended` | Played to the end |
| `source` | What the queue was started from (playlist, album, …), if anything |
| `at` | When; listens expire after a year (TTL index) |

Each listen increments `listensSinceBuild` on the user's profile. At 15
(`LISTENS_PER_REBUILD`), the profile and mixes are rebuilt in the background. A user's
first listen starts their first build.

Saved items also carry `lastPlayedAt`, set when a saved playlist, album or artist is
played. It drives the Saved page's "Recently played" sort, Jump back in, and the
profile's weighting of saved items.

## 2. The taste profile (profile builder)

[buildTasteProfile.ts](backend/src/shared/services/recommendations/buildTasteProfile.ts)
builds one `TasteProfile` document per user (`tasteprofiles` collection). Every weight in
it is between 0 and 1 (negative for dislikes).

### Signals

| Signal | Score |
|---|---|
| Listen played to the end, or ≥ 80% | +1 (like) |
| Listen ≥ 60 s, or ≥ 50% | +0.5 |
| Listen < 30 s and < 30% | −0.5 (skip) |
| Anything else | +0.1 |
| Track in the user's Saved Tracks playlist | +1.5 |
| Saved artist | +3, plus up to +2 if recently played |
| Saved album | +2 to its artists (featured artists half), plus up to +2 if recently played |

Listens from the last 180 days count, and their weight halves every 30 days
(`HALF_LIFE_DAYS`). A track's score is credited to its main artist in full and to
featured artists at half.

### What the profile holds

- **`seeds`**: the tracks the profile is built around. These are the best-scored tracks,
  at most 15, with at most 2 per artist so one artist can't fill them. With little
  listening (fewer than 8 seeds), the favourite artists' top tracks fill in.
- **`neighbourhood`**: about 400 tracks near the user's taste. These are the radios
  (YouTube Music "watch playlist") of every seed, combined: a track at position `r` in a
  seed's radio adds `seedWeight / (1 + r/8)`. A track in several seeds' radios scores
  highest.
- **`artists`**: affinity per artist, up to 300. It combines:
  - direct score (listens, likes, saves): weight 1
  - related artists of the top 8 artists (YouTube Music's "Fans might also like"): 0.35
  - how often the artist appears in the neighbourhood: 0.2

  The result is normalized, then square-rooted so one heavily saved artist cannot
  outweigh everyone else.
- **`trackScores`**: the user's own score per track listened to. Above 0 means liked,
  below 0 means skipped.
- **`mixes`**, **`releasesSeen`** and **`feed`**: state for the features below.

A build takes 20–30 YouTube Music lookups, made one after another (around 15 seconds).
It always runs in the background
([rebuildRecommendations.ts](backend/src/shared/services/recommendations/rebuildRecommendations.ts),
at most one build per user at a time).

## 3. The recommendation engine

### Scoring

All features share one scorer
([scoring.ts](backend/src/shared/services/recommendations/scoring.ts)). Each feature
first gathers **candidates**, each with a **closeness** (0–1: how near it is to what was
asked for). The profile then ranks them:

```
score = closeness + 0.6 · taste − penalties
taste = 0.6 · neighbourhood weight + 0.4 · artist affinity
```

- A disliked artist on a track counts against it, even if another artist on it is liked.
- **Penalties:**
  - −0.6 for a track the user skipped
  - −0.3 for a track played twice or more in the last 3 days
  - −0.35 for a track that was in the same mix last time

**Picking** (`pick`) takes the best-scored tracks while enforcing:
- a cap per artist
- a cap on **familiar** tracks (ones the user already likes, so there is always something
  new)
- no artist twice in a row, where it can be avoided

### Similar tracks and track radios

[personalizedRadio.ts](backend/src/shared/services/recommendations/personalizedRadio.ts),
served by `GET /api/tracks/:trackId/queue`. This is the queue for the Similar button and
for any single track played. Signed out, it is YouTube Music's plain radio. Signed in, the
candidates are:

| Candidate source | Closeness |
|---|---|
| The track's radio, by position | 1 → 0.17 |
| Its "You might also like" tracks | 0.7 → 0.37 |
| Radios of up to 2 of the user's seeds that share an artist with the track's radio (similar music, starting from what the user already likes) | 0.5 → 0 |
| Neighbourhood tracks by artists in the track's radio | 0.35 × weight |

It returns 50 tracks: the track itself first, at most 4 per artist, at most 40% familiar.

YouTube Music's radio for a track is what most of that track's listeners like, so on its
own it leans mainstream. The bridge radios and the neighbourhood bring in what this user
likes in the same style.

### Mixes

[refreshMixes.ts](backend/src/shared/services/recommendations/refreshMixes.ts) runs after
every profile build.

1. **Plan.** Seeds are grouped by main artist. Favourite artists become **anchors**, up to
   4 (`MAX_MIXES`). An artist that turns up in an earlier anchor's radios joins that
   anchor's mix instead of starting its own. Each mix then has a distinct style.
2. **Build.** A mix's candidates are its seeds' radios, its seeds themselves, and
   neighbourhood tracks by artists in its style. Other mixes' anchor artists are held
   back (−0.4), or a favourite artist would score well in every mix. Each mix has 50
   tracks: at most 4 per artist, at most 30% familiar.
3. **Name.** The mix is named after its anchor ("JID Mix"). The name is printed on
   its cover, so the home page shows only the cover, with the artists the mix plays
   most underneath (kept in the slot as `artists`).
4. **Store.** Each mix is a normal Zyae playlist (`playlists` collection, author
   "Zyae Music") in a **slot** recorded in `profile.mixes`. A refresh rewrites the
   playlist in place: same id, new tracks, title and cover. Links and saves to a mix
   keep working, and a saved mix keeps changing. A slot with no mix this time is hidden
   (`active: false`) and reused later. Playlists hold track metadata only; audio is
   downloaded when a track is first played, as everywhere else.

### Mix covers

[mixCover/](backend/src/shared/services/recommendations/mixCover/) renders each mix's
cover after every refresh (about 1.5 s per cover):

1. **Albums.** The album art of the mix's first five artists, as square 544 px images.
   Music video stills are skipped because they are not square.
2. **Gradient.** A still frame of the player's gradient
   ([meshFrame.ts](backend/src/shared/services/recommendations/mixCover/meshFrame.ts)).
   This is whatamesh ported to the CPU: the same mesh, noise, settings and draw order,
   so it looks like the player. Its colours follow the player's recipe, from the
   albums: the base is the most common colour, pulled 55% towards the app background,
   and the waves are the most striking distinct colours. Of 4 frames, the one with the
   clearest fold (sharp edge) is kept. The frames and the grain are seeded with the
   playlist id, so a mix keeps its shapes while its colours follow its albums.
3. **Finish.**
   - The gradient is toned down (30% less saturated, pulled 42% towards the background)
     so the albums stand out.
   - Film grain is added: grey noise with a standard deviation of 7 levels
     ("medium"); the player's gradient uses a lighter 6.
4. **Layout.**
   - The title in Roboto Medium (the app's font, at its headings' weight), top left.
     The font is bundled in
     [backend/assets/fonts/](backend/assets/fonts/), under the SIL Open Font License.
     The name (artist, genre, …) only ever takes one line: "Drake Mix" fits whole;
     a longer name gets the first line, shrunk until it fits, and "Mix" the next at
     the same size (at full size when the name had to shrink below 60%).
   - The title is mostly white, tinted with 28% of the gradient's colours, blending
     from one to the other across it.
   - The five albums stacked from the bottom left, climbing towards the top right,
     the lead artist's album in front.
   - The logo, all white and see-through, small in the bottom right corner. It is
     made from the colour logo by
     [backend/assets/logo/make-cover-logo.py](backend/assets/logo/make-cover-logo.py)
     (the usage is at the top of the script).

The PNG is saved in the media volume (`MEDIA_PATH/covers/<playlist id>-<version>.png`)
and served from `/api/covers/`, cached for a year. Each version gets a new name, so
browsers and lock screens show the new cover at once; older versions of the mix's cover
are deleted. The playlist's thumbnail and colours (palette) are set from it. If no album
art can be loaded, the mix falls back to its first square album cover.

### New releases

[buildNewReleases.ts](backend/src/shared/services/recommendations/buildNewReleases.ts)
gathers releases from two sources:
- the albums and singles of the user's top 10 artists from the current year (also last
  year, in January and February)
- YouTube Music's new releases (`get_explore`) by any artist the user likes, related
  artists included

YouTube Music gives only release years. So releases are ordered by when this server
first noticed them (`releasesSeen`), newest first, then by artist affinity. On a user's
first build, every release counts as noticed that day.

### New Releases mix

[refreshNewReleases.ts](backend/src/shared/services/recommendations/refreshNewReleases.ts)
turns the same releases (up to 20) into a playlist, "New Releases", shown first in
the "New releases for you" row:
- Tracks: each release's most played tracks (3 from an album, 2 from a single), taken
  in turn from each release, newest release first, up to 50. A track out both as a
  single and on an album counts once (same title and main artist). No artist plays
  twice in a row where that can be avoided.
- It keeps its playlist (`profile.releasesMix`) and is remade only when the list of
  releases changes (their ids, in order). Without any tracks it is hidden.
- Cover ([renderNewReleasesCover.ts](backend/src/shared/services/covers/renderNewReleasesCover.ts)):
  nothing padded but "RELEASES", 3% off the bottom to clear the card's rounded corners.
  "NEW" above "RELEASES" (Roboto Black, bundled), "RELEASES" across the whole width. The logo, padded like on the mix covers, top left. The releases' artists
  (main artists, and others on a release the user likes) as photo circles in an upper
  triangle from the top right: rows of n, n-1, n-2, …, at most 15 artists. The better
  liked the artist, the bigger the circle (up to 1.9 times across), the favourite in
  the corner and the rest outwards diagonal by diagonal. Together the circles aim to
  cover 40% of the cover, shrinking until they clear "NEW" and the logo. The favourite
  artist's photo sets the colours: a near-black gradient with two of its colours, and
  the text 18% tinted with them. An artist without a photo gets their newest release's
  art.

### Home feed

`GET /api/home/feed`
([buildHomeFeed.ts](backend/src/shared/services/recommendations/buildHomeFeed.ts)),
shown by [UserHome.tsx](client/src/features/home/components/UserHome.tsx):

| Section | Source | Freshness |
|---|---|---|
| Your mixes | The user's active mix slots | Read each request |
| Jump back in | Saved items by `lastPlayedAt` | Read each request |
| More like … | Personalized radio of one of the top 5 seeds, a different one each day | Cached 3 h |
| New releases for you | See above | Cached 3 h |

The cached sections are stored in `profile.feed`. Once stale they are served anyway and
refreshed in the background. A user with no profile yet gets `building: true`, and the
page asks again every 15 seconds until the mixes are there.

## 4. When things are rebuilt

| Trigger | What |
|---|---|
| 15 new listens | Profile, mixes, new releases and the New Releases mix |
| First listen, or first home visit, with no profile | The same |
| Home visit with a profile older than 24 h | The same, in the background |
| Home visit with a feed older than 3 h | New releases, in the background; the New Releases mix too when they changed |
| Daily at 10:00 UTC ([refreshRecommendations.ts](backend/src/jobs/recommendations/refreshRecommendations.ts), scheduled in [schedule.ts](backend/src/loaders/schedule.ts)) | Profile, mixes, new releases and the New Releases mix for everyone who listened in the last 30 days or has a profile, one user at a time |

Each rebuild looks new releases up again; the New Releases mix is remade only when they
changed. YouTube Music lookups are cached for 6 hours (see below), so a release can take
up to that long to be noticed after YouTube Music lists it.

## 5. YouTube Music lookups

[ytSources.ts](backend/src/shared/services/recommendations/ytSources.ts) wraps the
ytmusicapi calls the engine uses:

| Call | Used for |
|---|---|
| `get_watch_playlist(radio=True)` | Radios |
| `get_song_related` | "You might also like" |
| `get_artist` | Top tracks, related artists, releases |
| `get_album` | Artists of saved albums |
| `get_explore` | New releases |

Each wrapper returns nothing instead of throwing, so one failed lookup only means fewer
candidates.

The bridge to the Python process
([ytmusicapi.ts](backend/src/loaders/ytmusicapi.ts)) reuses answers for 6 hours, keeping
at most 3,000. Radios and releases therefore change over time, and a rebuild soon after
another mostly reads from memory.

## 6. Tuning

| Constant | Where | Default |
|---|---|---|
| `LISTENS_PER_REBUILD` | rebuildRecommendations.ts | 15 |
| `HALF_LIFE_DAYS`, `LISTEN_WINDOW_DAYS` | buildTasteProfile.ts | 30, 180 |
| `MAX_SEEDS`, `MIN_SEEDS`, `SEEDS_PER_ARTIST` | buildTasteProfile.ts | 15, 8, 2 |
| `NEIGHBOURHOOD_SIZE`, `MAX_ARTISTS` | buildTasteProfile.ts | 400, 300 |
| `TASTE_WEIGHT` | scoring.ts | 0.6 |
| `MAX_MIXES`, `MIX_LENGTH`, `SEEDS_PER_MIX` | refreshMixes.ts | 4, 50, 4 |
| `FEED_TTL`, `PROFILE_TTL` | buildHomeFeed.ts | 3 h, 24 h |
| Similar: per-artist cap, familiar share | personalizedRadio.ts | 4, 40% |

Raising `TASTE_WEIGHT` makes Similar follow the user's taste more and the track less.

## 7. Limitations

- **Thin profiles.** With little listening, the profile leans on saved artists and
  albums. A style the user has few tracks of (for example one indie artist among mostly
  rap) has little neighbourhood, so Similar on such a track stays close to YouTube Music's
  own radio.
- **Release dates.** YouTube Music gives only years, so "new" means "first noticed here
  recently".
- **Rebuild cost.** Each rebuild makes a few dozen lookups one at a time, which is fine
  for a handful of users. Many users would need the nightly job spread out.
- **Single-user taste only.** Nothing is learned across users yet: "people who like X
  also like Y" would need more users.
