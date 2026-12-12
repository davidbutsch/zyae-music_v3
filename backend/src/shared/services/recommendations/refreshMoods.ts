import { Candidates, ProfileIndex, indexProfile, pick, score, taste } from "./scoring";
import { ListenModel, MoodPageModel, PlaylistModel, TasteProfileModel } from "@/models";
import { MoodMix, MoodPage, MoodSection, MoodSlot, TasteProfile, Track } from "@/types";
import { removeCovers, updateGradientCover } from "../covers";

import { Logger } from "@/loaders";
import { createPlaylist } from "../playlists";
import { getRadio } from "./ytSources";
import { radioArtists } from "./startRadio";
import { savedPlaylistIds } from "./refreshMixes";

// Moods (YouTube Music's moods & moments: Chill, Sad, Workout, …). Each mood the user
// follows gets a mix for each of the rows of its page nearest them ("Breakups &
// heartbreak" and "Feeling sad" on Sad; not "Bollywood sad" for someone who never
// plays any).
//
// Which moods are the user's favourites (shown on the home page) goes by their
// artists: how many of the artists in a mood's playlists they like. Until there is
// enough to tell, a few moods most people like stand in. Moods are also followed when
// picked on the explore page. A followed mood stays followed (its mixes are kept), but
// its mixes are only remade while the user plays them: none of them played in two
// weeks, and they are left as they are.

/** moods most people like: followed until the user's artists point elsewhere */
export const DEFAULT_MOODS = ["Chill", "Feel good", "Energize", "Party"];
const FAVORITES = 4;
const MIXES_PER_MOOD = 2;
const MIX_LENGTH = 40;
const MIN_LENGTH = 15;
/** a mood is a favourite from this share of the best mood's relevance on */
const FAVORITE_SHARE = 0.5;
/** below this, a mood's relevance says nothing (too few of the user's artists in it) */
const MIN_RELEVANCE = 0.005;
/** a row gets a mix from this share of the mood's best row's relevance on */
const SECTION_SHARE = 0.4;
const DAY = 24 * 60 * 60 * 1000;
const REFRESH_EVERY = 7 * DAY;
/** a mood's mixes are remade while played in this time, or as long after it was chosen */
const ACTIVE_DAYS = 14;

// --- one refresh of a user's moods at a time

const chains = new Map<string, Promise<unknown>>();
const withLock = <T>(userId: string, task: () => Promise<T>): Promise<T> => {
  const run = (chains.get(userId) || Promise.resolve())
    .catch(() => {})
    .then(task);
  chains.set(userId, run);
  // (the caller handles the task's failure; this only tidies up)
  run
    .catch(() => {})
    .finally(() => chains.get(userId) == run && chains.delete(userId));
  return run;
};

// --- relevance: how many of a mood's artists the user likes

type Weights = Map<string, number>;

const userWeights = (profile: TasteProfile): Weights =>
  new Map(
    profile.artists
      .filter((artist) => artist.weight > 0)
      .map((artist) => [artist.id, artist.weight])
  );

/** the user's liking of the artists in the row, averaged over every time one turns up */
const sectionRelevance = (section: MoodSection, weights: Weights) => {
  let total = 0;
  let liked = 0;
  for (const { id, count } of section.artists) {
    total += count;
    liked += count * (weights.get(id) || 0);
  }
  return total ? liked / total : 0;
};

/** a mood's relevance: its two nearest rows' */
const moodRelevance = (page: MoodPage, weights: Weights) => {
  const best = page.sections
    .map((section) => sectionRelevance(section, weights))
    .sort((a, b) => b - a)
    .slice(0, 2);
  return best.length ? best.reduce((sum, value) => sum + value, 0) / best.length : 0;
};

/**
 * The user's favourite moods (params): those their artists point to most, not
 * seasonal ones or ones they took off, then the default moods to make up the number.
 */
const chooseFavorites = (
  pages: MoodPage[],
  relevance: Map<string, number>,
  slots: MoodSlot[]
) => {
  const removed = (params: string) =>
    slots.some((slot) => slot.params == params && slot.removed);
  const best = Math.max(0, ...relevance.values());
  const favorites = pages
    .filter(
      (page) =>
        !page.seasonal &&
        !removed(page.params) &&
        (relevance.get(page.params) || 0) >= Math.max(MIN_RELEVANCE, best * FAVORITE_SHARE)
    )
    .sort((a, b) => (relevance.get(b.params) || 0) - (relevance.get(a.params) || 0))
    .slice(0, FAVORITES)
    .map((page) => page.params);

  for (const title of DEFAULT_MOODS) {
    if (favorites.length >= FAVORITES) break;
    const page = pages.find((page) => page.title.toLowerCase() == title.toLowerCase());
    if (page && !removed(page.params) && !favorites.includes(page.params))
      favorites.push(page.params);
  }
  return new Set(favorites);
};

// --- the mixes

/** The rows a mood's mixes are made from: the nearest ones, or the first ones for someone new. */
const chooseSections = (page: MoodPage, weights: Weights) => {
  const ranked = page.sections
    .map((section, position) => ({
      section,
      position,
      relevance: sectionRelevance(section, weights),
    }))
    .sort((a, b) => b.relevance - a.relevance || a.position - b.position);
  const best = ranked[0]?.relevance || 0;
  return ranked
    .filter((entry, i) => i == 0 || !best || entry.relevance >= best * SECTION_SHARE)
    .slice(0, MIXES_PER_MOOD)
    .map((entry) => entry.section);
};

/**
 * A mix of one of a mood's rows: the songs of its playlists (those nearest the user
 * most), and a little of the radios of the two songs nearest the user's taste (radios
 * soon drift off the mood), scored by the user's taste.
 */
const buildMoodMix = async (
  section: MoodSection,
  index: ProfileIndex,
  weights: Weights,
  previous: Set<string>
): Promise<Track[]> => {
  const playlistRelevance = (tracks: Track[]) =>
    tracks.reduce((sum, track) => sum + (weights.get(track.artists[0]?.id || "") || 0), 0) /
    Math.max(tracks.length, 1);
  const ranked = [...section.playlists].sort(
    (a, b) => playlistRelevance(b.tracks) - playlistRelevance(a.tracks)
  );

  const candidates = new Candidates();
  ranked.forEach((playlist, i) => {
    const closeness = i < 3 ? 0.75 : 0.45;
    playlist.tracks.forEach((track, rank) =>
      candidates.offer(track, closeness * (1 - rank / (2 * playlist.tracks.length)))
    );
  });

  const nearest = ranked
    .slice(0, 3)
    .flatMap((playlist) => playlist.tracks)
    .map((track) => ({ track, taste: taste(index, track) }))
    .sort((a, b) => b.taste - a.taste)
    .slice(0, 2)
    .map((entry) => entry.track);
  for (const seed of nearest)
    (await getRadio(seed.id)).tracks
      .slice(1)
      .forEach((track, rank) => candidates.offer(track, 0.3 * (1 - rank / 60)));

  const scored = candidates.list().map((candidate) => ({
    track: candidate.track,
    score: score(index, candidate, { previous }),
  }));
  return pick(index, scored, { limit: MIX_LENGTH, perArtist: 2, familiarShare: 0.3 });
};

/**
 * Makes (or remakes) a mood's mixes. A mix made again keeps its playlist; one of a row
 * no longer chosen is deleted, unless the user saved it.
 */
const buildMood = async (
  profile: TasteProfile,
  page: MoodPage,
  slot: MoodSlot,
  saved: Map<string, string>
): Promise<MoodMix[]> => {
  const weights = userWeights(profile);
  const index = indexProfile(profile);
  const mixes: MoodMix[] = [];

  for (const section of chooseSections(page, weights)) {
    const old = slot.mixes.find((mix) => mix.section == section.title);
    const existing = old && (await PlaylistModel.findById(old.playlistId));
    const tracks = await buildMoodMix(section, index, weights, new Set(old?.trackIds || []));
    if (tracks.length < MIN_LENGTH) continue;

    const artists = radioArtists(tracks);
    const description = `${page.title}, made for you from YouTube Music's ${section.title} playlists, with ${artists
      .slice(0, 3)
      .join(", ")} and more.`;
    const playlist =
      existing ||
      (await createPlaylist({
        title: section.title,
        description,
        author: { name: "Zyae Music", id: null },
        tracks,
      }));
    playlist.title = section.title;
    playlist.description = description;
    playlist.tracks = tracks;
    playlist.trackCount = tracks.length;
    await updateGradientCover(playlist, page.title);
    await playlist.save();

    mixes.push({
      section: section.title,
      playlistId: playlist.id,
      trackIds: tracks.map((track) => track.id),
      artists,
    });
  }

  for (const mix of slot.mixes)
    if (!mixes.some((kept) => kept.playlistId == mix.playlistId) && !saved.has(mix.playlistId)) {
      await removeCovers(mix.playlistId);
      await PlaylistModel.deleteOne({ _id: mix.playlistId });
    }
  return mixes;
};

/** Whether the user played any of the mood's mixes lately. */
const playedLately = async (profile: TasteProfile, slot: MoodSlot) =>
  slot.mixes.length > 0 &&
  !!(await ListenModel.exists({
    userId: profile.userId,
    "source.id": { $in: slot.mixes.map((mix) => mix.playlistId) },
    at: { $gte: new Date(Date.now() - ACTIVE_DAYS * DAY) },
  }));

const isFollowed = (slot: MoodSlot) => !slot.removed && (slot.favorite || slot.picked);

/**
 * Whether the mood's mixes are to be made now: never made yet, or a week old and
 * played lately (or chosen lately: new favourites and picks get a fair chance).
 */
const isDue = async (profile: TasteProfile, slot: MoodSlot) => {
  if (slot.removed) return false;
  if (!slot.mixes.length) return isFollowed(slot);
  if (slot.refreshedAt && Date.now() - new Date(slot.refreshedAt).getTime() < REFRESH_EVERY)
    return false;
  const chosenLately = Date.now() - new Date(slot.chosenAt).getTime() < ACTIVE_DAYS * DAY;
  return chosenLately || (await playedLately(profile, slot));
};

const saveSlots = (profile: TasteProfile, slots: MoodSlot[]) =>
  TasteProfileModel.updateOne({ userId: profile.userId }, { $set: { moods: slots } });

/**
 * Works out the user's favourite moods again (from their artists), and makes the mixes
 * that are due. Moods stay followed once followed; the home page shows the favourites.
 */
export const refreshMoods = (profile: TasteProfile) =>
  withLock(String(profile.userId), async () => {
    const pages = await MoodPageModel.find().sort({ position: 1 }).lean();
    if (!pages.length) return profile.moods || [];

    // read again: a pick on the explore page may have come in since the profile was read
    const stored = await TasteProfileModel.findOne({ userId: profile.userId })
      .select({ moods: 1, moodChoices: 1 })
      .lean();
    const slots: MoodSlot[] = [...(stored?.moods || [])];

    // the picks made on the explore page
    for (const choice of stored?.moodChoices || []) {
      const page = pages.find((page) => page.params == choice.params);
      if (!page) continue;
      let slot = slots.find((slot) => slot.params == choice.params);
      if (!slot) {
        slot = {
          params: page.params,
          title: page.title,
          relevance: 0,
          favorite: false,
          chosenAt: choice.at,
          mixes: [],
        };
        slots.push(slot);
      }
      slot.picked = choice.picked;
      slot.removed = !choice.picked;
      if (choice.picked && new Date(choice.at) > new Date(slot.chosenAt))
        slot.chosenAt = choice.at;
    }

    const weights = userWeights(profile);
    const relevance = new Map(pages.map((page) => [page.params, moodRelevance(page, weights)]));
    const best = Math.max(...relevance.values(), 1e-9);
    const favorites = chooseFavorites(pages, relevance, slots);

    for (const page of pages) {
      let slot = slots.find((slot) => slot.params == page.params);
      const favorite = favorites.has(page.params);
      if (!slot && !favorite) continue;
      if (!slot) {
        slot = {
          params: page.params,
          title: page.title,
          relevance: 0,
          favorite: false,
          chosenAt: new Date(),
          mixes: [],
        };
        slots.push(slot);
      }
      // newly a favourite: its mixes get made again for a while, played or not
      if (favorite && !slot.favorite) slot.chosenAt = new Date();
      slot.title = page.title;
      slot.favorite = favorite && !slot.removed;
      slot.relevance = (relevance.get(page.params) || 0) / best;
    }

    const due: MoodSlot[] = [];
    for (const slot of slots) if (await isDue(profile, slot)) due.push(slot);
    due.forEach((slot) => (slot.building = true));
    await saveSlots(profile, slots);

    if (due.length) {
      const saved = await savedPlaylistIds(profile.userId);
      for (const slot of due) {
        const page = pages.find((page) => page.params == slot.params);
        try {
          if (page) {
            slot.mixes = await buildMood(profile, page, slot, saved);
            slot.refreshedAt = new Date();
          }
        } catch (err) {
          Logger.error(`Mood ${slot.title} for ${profile.userId} failed: ${err}`);
        } finally {
          slot.building = false;
          await saveSlots(profile, slots);
        }
      }
    }

    profile.moods = slots;
    return slots;
  });

/**
 * Follows a mood the user picked on the explore page, or stops following one they
 * took off (it is kept, but not chosen again by itself). Kept apart from the moods
 * themselves, so it never waits for (nor is undone by) a refresh running meanwhile;
 * the refresh it starts applies it and makes the mood's mixes, and the explore page
 * asks until they are there.
 */
export const pickMood = async (userId: string, params: string, picked: boolean) => {
  const page = await MoodPageModel.findOne({ params }).select({ title: 1, params: 1 }).lean();
  if (!page) return null;

  await TasteProfileModel.updateOne({ userId }, { $pull: { moodChoices: { params } } });
  await TasteProfileModel.updateOne(
    { userId },
    { $push: { moodChoices: { params, picked, at: new Date() } } }
  );

  const profile = await TasteProfileModel.findOne({ userId }).lean();
  if (profile)
    refreshMoods(profile).catch((err) => Logger.error(`Moods for ${userId} failed: ${err}`));
  return page;
};

/**
 * The moods the user follows (favourites and picks, less those taken off), with the
 * picks not applied yet: in the order they were first followed.
 */
export const followedMoods = (profile: Pick<TasteProfile, "moods" | "moodChoices"> | null) => {
  const slots = [...(profile?.moods || [])];
  const choices = profile?.moodChoices || [];
  const followed = slots.filter((slot) => {
    const choice = choices.find((choice) => choice.params == slot.params);
    return choice ? choice.picked : isFollowed(slot);
  });
  // picked, and not refreshed yet
  for (const choice of choices)
    if (choice.picked && !followed.some((slot) => slot.params == choice.params))
      followed.push({
        params: choice.params,
        title: "",
        relevance: 0,
        favorite: false,
        picked: true,
        chosenAt: choice.at,
        building: true,
        mixes: [],
      });
  return followed;
};
