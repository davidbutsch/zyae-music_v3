# Tech debt: features no longer used

Features that are switched off or taken out, and what they left behind in the code or the
database. Use it to decide what to delete, or what to pick back up.

## Mood mixes (switched off)

Personal mixes made from YouTube Music's "Moods & moments" pages (Chill, Feel good,
Energize, ...). A weekly job read each mood's page and a sample of its playlists. For each
user, every night, the moods closest to their artists were chosen and a mix was made from
each row of the mood's page. These showed up as mood sections on the home page and as chips
that opened a mood's mixes.

Switched off "to be reworked". It is turned off in three places, all marked with a comment:

- `backend/src/loaders/schedule.ts`: the weekly `refreshMoodCatalog` job is not scheduled.
- `backend/src/shared/services/recommendations/rebuildRecommendations.ts`: `refreshMoods(profile)`
  is commented out of the nightly rebuild.
- `backend/src/shared/services/recommendations/buildHomeLayout.ts`: mood sections are not
  planned. In `buildHomeFeed.ts`, `moodSlots` is always empty, so layouts built earlier
  show no mood sections either.

What is left:

**Backend**
- `shared/services/moods/refreshMoodCatalog.ts`: the weekly catalog job. It is the only user of
  `ytMusic.getMoodCategories()` (`loaders/ytmusicapi.ts`, `getMoodCategories` in
  `loaders/ytmusicapi/script.py`). `getMoodContent` stays: genres use it too.
- `shared/services/recommendations/refreshMoods.ts`: choosing a user's moods, making and
  refreshing their mixes, `pickMood`, `followedMoods`, `DEFAULT_MOODS`. `buildHomeFeed.ts`
  and `buildHomeLayout.ts` still import `followedMoods`.
- `shared/services/covers/renderGradientCover.ts`: the stand-in gradient cover. Only mood
  mixes use it now, since Discover playlists have their own covers. The `"gradient"` cover
  kind is in `models/playlists/Playlist.ts` and `types/playlists/Playlist.ts`.
- `models/moods/MoodPage.ts`, `types/moods/MoodPage.ts`: the catalog (the `moodpages` collection).
- `types/recommendations/TasteProfile.ts`: `MoodMix`, `MoodSlot`, `MoodChoice`, and the
  profile's `moods` and `moodChoices` fields (also in `models/recommendations/TasteProfile.ts`).
- `types/recommendations/HomeFeed.ts`: the `"mood"` home section and section plan.
- Routes in `routers/moods/index.ts`: `GET /moods/youtube`, `PUT /moods/youtube/:params`,
  `GET /moods/youtube/:params` (controllers `getMoods`, `pickMood`, `getMoodMixes`). They
  are still mounted. They answer from data that is no longer refreshed.

**Client**
- `features/moods/api/youtubeMoods.ts`: `useMoods`, `useMoodMixes`, picking a mood.
- `features/moods/components/MoodChips.tsx`: not rendered anywhere.
- `features/moods/components/MoodMixesPage.tsx`: still routed at `/explore/moods/:params`
  (`features/explore/routes/index.tsx`), but nothing links to it any more.
- `features/home/components/UserHome.tsx`, `features/home/api/getHomeFeed.ts`: handling for the
  `"mood"` home section.

**Database** (probably still there; not checked)
- The `moodpages` collection.
- `moods` and `moodChoices` on taste profiles.
- The users' mood mix playlists, with `cover.kind: "gradient"`. Saved ones would need to be
  kept or handled.

## Hand-made mood boxes (original 2023 code, mostly dormant)

Not the same as mood mixes. These are the original "Mood" boxes: curated rows of tracks,
playlists or albums attached to a genre and shown at the bottom of its page. They were
created by hand with `POST /moods`. They are still wired up end to end, but nothing creates
new ones.

- Backend: `routers/moods/controllers/postMood.ts`, `routers/moods/services/createMood.ts`,
  `models/moods/Mood.ts`, `types/moods/Mood.ts`, `types/moods/MoodTemplate.ts`,
  `schemas/joi/mood.ts`, and `moods` on `Genre` (populated in `routers/genres/services/fetchGenre.ts`).
- `jobs/genres/refreshGenres.ts` gives Hip-Hop four mood ids, but its schedule is commented out
  in `loaders/schedule.ts`.
- Empty stubs: `routers/moods/controllers/getMood.ts` and `routers/moods/services/fetchMood.ts`.
- Client: `features/moods/components/MoodBox.tsx`, rendered by `features/genres/components/GenrePage.tsx`,
  and `features/moods/types/Mood.ts`.

This is original code. Keep it unless it is deliberately retired.

## Discover artists (removed)

Discover sections used to put up to six artist cards among their playlists: artists related
to the user's favourites in the genre that they had hardly played. The code was removed
(December 2026). Discover sections are playlists only now.

What is left:

- **Database:** Discover sections built before the removal still have an `artists` list in
  each taste profile's `discover` field. Nothing reads it. It goes away as each section is
  rebuilt (weekly per genre).
- Nothing in the code. `getArtistInfo` and its related artists, and `loadGenres`, stay: the
  taste profile, new releases and genre mixes use them.
