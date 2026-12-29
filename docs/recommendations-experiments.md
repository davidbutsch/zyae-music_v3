# Recommendation experiments (2026-12-15)

Results of the first round of tests on the ideas in `recommendations-mainstream-bias.md`.
Run on the Pi, inside the API container. Small samples: read them as direction, not as
precise numbers.

## Data

- **Stored analyses:** 484 tracks with a Discogs-EffNet embedding (1280-d mean), from
  liked and played tracks. One account has a real Saved Tracks (202 analyzed tracks,
  ~70% Hip Hop); the taste profile used is that account's (300 artists).
- **Radio test set:** 9 liked tracks as seeds (4 Hip Hop, 3 Electronic, 1 Rock,
  1 Classical), each with YouTube's 49-track radio: 441 tracks. Each has its radio rank, a
  play count, and a 30 s excerpt embedding (tracks on disk used their file, others a
  30 s download).

## 1. Play counts: radios don't have them for tracks

`get_watch_playlist` gives `views` only for music videos (OMV, UGC). Tracks (ATV), which
are nearly all of a track's radio, come without one: 7 of 9 radios had none at all.

| Source | Covers tracks? | Cost |
|---|---|---|
| Radio `views` | no, music videos only | free |
| Album page (`get_album`) track `views` ("4.2M plays") | yes, every track on the album | 1 call per album (~0.3 s, ~0.6 s with the audio-playlist id swap) |
| `get_song` → `videoDetails.viewCount` | yes | 1 call per track (~0.8 s) |

Album pages filled 201 of the missing, `get_song` the rest: 440 of 441.

Distribution over the radios' tracks: p10 611, p25 16k, **median 1.2M**, p75 54M,
p90 218M plays. 39% have 10M+ plays ("hits"), 35% under 100k ("deep cuts").

## 2. 30 s excerpts

40 tracks on disk, excerpt embedding vs the stored full-track mean (cosine):

| Excerpt | Median cos | Min | Finds itself first among 484 | Same top style | Analysis time |
|---|---|---|---|---|---|
| 30 s from 60 s | 0.972 | 0.869 | 98% (100% in top 5) | 70% | 0.8 s |
| 30 s from 30% in | 0.972 | 0.883 | 90% (100%) | 78% | 0.8 s |
| 2 × 15 s (25%, 60%) | 0.975 | 0.865 | 98% (100%) | 72% | 1.0 s |

For scale: different tracks' cosine has a median of 0.61, and a track's nearest *other*
track a median of 0.90. An excerpt is much closer to its own track than to any other.
The top style label is less stable than the embedding (70–78%).

**Download:** a full track took 2.3–2.9 s with the visionos client; a 30 s section
(`--download-sections "*60-90"`) took the same time, at 476 KB instead of 2–3.7 MB.
Time is extraction, not transfer. Excerpt pipeline: ~3.5–4.5 s per track in practice.

**Conclusion:** 30 s from 60 s in is good enough for candidates.

## 3. PCA

On the 474 stored embeddings:

- Variance kept: 2 dims 49%, 16 → 76%, 32 → 84%, **64 → 90%**, 128 → 96%.
- 10-nearest-neighbour overlap with the full (centred) 1280-d space: 64 dims 0.89,
  128 dims 0.94. Neighbour quality (share of neighbours with the same genre/style) is
  unchanged at any size from 8 up: genre ~0.90, style ~0.59.
- Whitening hurts slightly. Centring vs raw changes neighbours (overlap 0.69) without
  changing their quality.
- Fitted on half the tracks, PCA-64 keeps 80% of the variance of the other half. The
  pool is small and mostly Hip Hop, so the fit should be redone as it grows.

**Conclusion:** PCA-64 on centred embeddings, refit nightly. Not needed for speed at
this size; it's for steadier k-means.

## 4. Radio rank: neither popularity nor sound

The doc's premise was that a radio's first tracks are its most popular. Not here:

| Ranks | Median plays | Median similarity to the seed |
|---|---|---|
| 1–10 | 1.0M | 0.745 |
| 11–20 | 1.2M | 0.709 |
| 21–30 | 2.0M | 0.722 |
| 31–49 | 1.4M | 0.662 |

- rank vs plays: ρ = 0.03 (per radio between −0.23 and 0.28)
- rank vs sound similarity to the seed: ρ = −0.09 (a little relevance)
- **plays vs sound similarity to the seed: ρ = −0.39.** The popular tracks in a radio
  sound *less* like the seed. Popularity costs relevance, so a popularity cost should
  not lose any.

## 5. "Distance from the centre" as genericness: no

| Test | ρ with log plays |
|---|---|
| similarity to the liked-track centre, all candidates | 0.49 |
| … within Hip Hop only | 0.23 |
| … within Electronic only | −0.22 |
| similarity to the whole pool's centre | −0.21 |

The 0.49 is genre: the liked centre is Hip Hop, and Hip Hop candidates have more plays.
Within a genre the sign flips. **Dropped.**

## 6. k-means on the liked tracks (spherical, PCA-64)

| k | Silhouette | Sizes | Centre match across restarts |
|---|---|---|---|
| 2 | 0.43 | 135, 67 | 1.00 |
| 3 | 0.34 | 111, 50, 41 | 0.98 |
| 4 | 0.27 | 94, 39, 36, 33 | 0.86 |
| 6 | 0.24 | 48, 41, 38, 31, 31, 13 | 0.92 |
| 9 | 0.23 | 34 … 13 | 0.92 |
| 12 | 0.22 | 37 … 4 | 0.90 |

- Weak structure past k = 3: the liked tracks are more a continuum than separate groups.
- At k = 6 there is one distinct side (Electronic, Frank Ocean, C418, some Rock: the
  chill side) and five Hip Hop subgroups.
- Fresh fits move: centres from different restarts match at 0.86–0.92 for k ≥ 4.
  Named cluster mixes would need warm starts and matching.
- Nearest-centroid similarity vs plays: ρ = 0.03. Clusters are popularity-neutral.

## 7. Simulated radios

Each radio re-picked to 25 tracks with the real scoring (closeness from rank, taste from
the real profile, the skip penalty, 4 per artist), varying:
R (rank decay), λ (popularity cost, pivot 10M), β (bonus × similarity to the nearest of
6 taste clusters), and the taste weights. Pooled over the 9 radios (225 picks).

| Setting | Median plays | Hits | Deep cuts | New artists | Seed sim | Cluster sim |
|---|---|---|---|---|---|---|
| Whole pool (all 49 of each) | 1.29M | 39% | 35% | | | |
| **Today** (R = 60, λ = 0) | 1.39M | 39% | 35% | 66% | 0.627 | 0.675 |
| taste weight 0.3 / 0 | 1.39M | 39% / 38% | 35% | 68% / 69% | 0.631 | 0.676 |
| λ = 0.2 | 1.18M | 35% | 36% | 69% | 0.634 | 0.677 |
| λ = 0.3 | 1.15M | 34% | 36% | 71% | 0.634 | 0.679 |
| β = 1 | 1.15M | 38% | 35% | 65% | 0.642 | 0.709 |
| β = 2 | 1.05M | 38% | 36% | 66% | 0.644 | 0.730 |
| λ = 0.2, β = 1 | 1.10M | 36% | 36% | 67% | 0.645 | 0.709 |
| **R = 150, λ = 0.2**, artist share 0.2 | 1.18M | 36% | 36% | 71% | 0.632 | 0.676 |
| R = 150, λ = 0.2, β = 1, artist share 0.2 | 0.98M | 34% | 36% | 71% | 0.651 | 0.725 |
| R = ∞ (no rank), λ = 0 | | 38% | 31% | 63% | 0.609 | 0.676 |

What it says:

- **Today's scoring is about neutral**: picks are as mainstream as the radio they come
  from (39% hits either way). Taste and rank aren't what makes radios mainstream; the
  **candidate pool** is. Re-ranking 49 tracks into 25 can only move things a few points.
- **λ works, at no cost to relevance:** hits 39% → 34–35%, new artists 66% → 69–71%,
  and seed similarity goes *up* slightly, as the ρ = −0.39 above predicts.
- **The cluster bonus (β) improves fit** (cluster similarity 0.675 → 0.71–0.73, seed
  similarity up too) and lowers median plays, but barely moves the hit share.
- **Dropping rank entirely loses relevance** (seed similarity 0.627 → 0.609), so rank
  keeps a little weight: R = 150.
- Sample: 225 picks, so a 5-point change in a share is about 1.5 standard errors.
  Direction is consistent across settings; size is uncertain.

## 8. Cluster review playlists (2026-12-18)

With the candidate pool at ~8,300 analyzed tracks (30 s excerpts), k-means (k = 6,
spherical, PCA-64 fitted on likes + pool) on the main account's 231 liked tracks. One
temporary playlist per cluster: its 4 most typical liked tracks, then the 25 pool tracks
nearest its centre (pool tracks assigned to their nearest cluster only, at most 2 per
artist, about half by artists new to the user, liked tracks and duplicates left out).
Labels: the styles and moods that score higher in the cluster than across all likes
(plain top tags gave "Cloud Rap, Trap · love" for nearly every cluster).

| Cluster | Liked | Similarity of picks | Median plays of picks |
|---|---|---|---|
| Cloud Rap, Trap · love | 64 | 0.85–0.91 | 1.8M |
| Ambient, Experimental · relaxing | 49 | 0.95–0.96 | 258K |
| Cloud Rap, Hardcore Hip-Hop · slow | 38 | 0.76–0.83 | 25M |
| Trap, Gangsta · energetic | 37 | 0.85–0.91 | 3.7M |
| Gangsta, Grime · energetic | 23 | 0.68–0.78 | 30M |
| Contemporary R&B, RnB/Swing · deep | 20 | 0.74–0.82 | 347M |

The listener's verdict:

- The clusters are real and distinct ("cloud rap" lighter, "gangsta/grime" deeper).
- New tracks fit nearly always ("99% of the time"); a few edge cases (a JVKE track).
- Picks felt more niche than the current recommendations: deep cuts.
- Standout finds included more tracks by a small artist the listener had heard one
  track of. That suggests an artist bonus: how much the user likes an artist times
  how small the artist is (see Next).

So excerpt embeddings plus nearest-centroid search work as a source and a reranker.
One listener, one review: it validates the method, not any constant.

## What changed (radios and the play-next queue only)

- `TUNING.radio = { rankDecay: 150, popularityCost: 0.2 }` (pivot 10M plays).
- Play counts from album pages (`playCounts.ts`), kept 30 days in `trackplays`. A radio
  start looks up at most 8 albums within about 3 s for its best 2 × limit candidates; the
  rest are looked up in the background for next time. The queue uses known counts only.
- Every radio stores its mainstream measure beside YouTube's plain radio
  (`radio.mainstream`), shown on radio pages (temporary).
- Mixes are unchanged (R = 60, no popularity cost): they get no play counts for tracks
  yet, so a cost there would fall on music videos only.

## Daily Moods (2026-12-18)

The review playlists became a home page section, in place of the mood mixes (YouTube
Music's mood pages, retuned per user), which were removed with their data.

- `dailyMoods.ts` gathers the embeddings (every user's liked tracks, then the pool) and
  `soundClusters.py` fits PCA-64 once and, per user, spherical k-means (best of 10).
  k is the largest from 2 to 6 whose clusters all have ≥ 15 liked tracks and whose
  silhouette is ≥ 0.2. Users with fewer liked tracks get no moods.
- Each pool track belongs to its nearest cluster only, so moods share no tracks. 25
  picks per mood come from the 300 nearest by MMR (0.7), at most 2 per artist,
  alternating new and known artists. Liked, skipped, removed and yesterday's tracks are
  left out; tracks from the user's radios of the last 3 days are played down (−0.15).
- Each mood also gets 4 of its own liked tracks, rotated daily among its 12 most typical.
- Named by the most distinctive style (and a mood tag, if one stands out) against all
  the user's liked tracks: (mean in cluster − usual) / √usual. "Lift" alone picked
  rare tags, and the plain mean named every rap cluster "Cloud Rap".
- A new cluster sharing ≥ 50% of its liked tracks (Jaccard) with yesterday's keeps that
  playlist; the rest are deleted unless saved. Covers are the 4-album grid.
- Daily at 10:45 UTC, at start if any are over 26 h old, and right after a rebuild
  for a user who has none. One run for every user takes ~20 s on the Pi.
- All knobs: `DAILY_MOODS` in `dailyMoods.ts`.

## Sound-alikes in radios (2026-12-24)

The first changes (R = 150, λ = 0.2) barely moved real radios: over 73 of them, median
plays 36.5M against 64M for YouTube's, hits 74% against 80% (medians). About 80% of
their tracks were also in YouTube's radios for the same seed: the pool, again.

Now up to half of a radio (`TUNING.radio.soundShare`) is candidate-pool tracks that sound
like the seed (`soundIndex.ts`), spread through it.

- **Sound alone does not tell scenes apart.** Scored by the genre pages' artists, the
  nearest tracks by sound agreed 0.66 with a hip hop seed but ~0.1 with a Latin, K-Pop or
  Caribbean one. The pool is mostly hip hop, so everything else looks alike to it:
  neither a higher similarity threshold, style tags, nor a genre-balanced PCA helped.
- **So a scene check:** a track's genres (its artist's on the genre pages, and those of
  the artists it was found beside) must match those of the seed's own YouTube radio
  (cosine ≥ 0.8). With the artist's own label hidden, average agreement went 0.35 → 0.42.
  A seed whose scene can't be told (under 5 listed artists) gets no sound-alikes.
- **Releases only:** pool tracks on no album are mostly fan uploads (sped-up edits).
  They also made up many of the "deep cuts" in the simulation.
- **Popularity costs from the radio's own scale:** half a power of ten under the median of
  YouTube's radio, between 100k and 10M plays (`radioPivot`).

The real code on 24 stored radios:

| | YouTube's | Before | Now |
|---|---|---|---|
| Median plays (median) | 55M | 58M | **10M** |
| Hits (mean) | 72% | 67% | **45%** |
| Deep cuts (mean) | 6% | 7% | 9% |

"New artists" was measured against the taste profile, whose artists include those of
YouTube's radios of the user's favourites, so it was ~0% for everything. It now counts
artists the user has not liked, saved or played (`knownArtists.ts`).

**The pool's genres:** 78% of it traces to one account's liked tracks; 58% of the analyzed
tracks are hip hop. Every third track the nightly job analyzes is now for one of the 6
genres it has least of (`genreCandidates.ts`), until each has 300. These are left out of
the Daily Moods, which go by sound alone, until a user's own radios find them.

## Next

1. **The candidate pool is the lever.** Sources that are less mainstream to begin with:
   deep radio positions are no better (rank is not popularity), but second hops
   through low-play tracks, related artists under a size ceiling (3c), community
   playlists (3f), ListenBrainz (todos).
2. **Embeddings (β):** worth it for fit. Needs candidates analyzed: a nightly job
   analyzing 30 s excerpts of the top unanalyzed candidates of recent radios and
   mixes (~4 s each), PCA-64 refit nightly, k-means per user (k chosen by silhouette
   and a minimum size of ~10 tracks).
3. Play counts for the mixes, then λ there too.
