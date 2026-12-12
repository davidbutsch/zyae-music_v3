import { HomeSectionPlan, TasteProfile } from "@/types";

import { Logger } from "@/loaders";
import { TasteProfileModel } from "@/models";
import { followedMoods } from "./refreshMoods";
import { likedGenres } from "./likedGenres";
import { startRadio } from "./startRadio";

const DAY = 24 * 60 * 60 * 1000;
const RADIOS = 3;
/** the favourites radios are chosen from, a few each day */
const RADIO_SEEDS = 12;

/** A generator seeded by the day, so the page keeps its order all day. */
const dayRandom = (salt: string) => {
  let state = Math.floor(Date.now() / DAY);
  for (const char of salt) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  state = state >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
};

/**
 * Shuffles the sections, then moves them so two of a kind are not next to each
 * other where that can be helped (the radios spread out between the others).
 */
const spread = (sections: HomeSectionPlan[], random: () => number) => {
  const pool = [...sections];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const placed: HomeSectionPlan[] = [];
  while (pool.length) {
    const last = placed[placed.length - 1];
    // the kind with the most left goes first, unless it was just placed
    const counts = new Map<string, number>();
    pool.forEach((s) => counts.set(s.type, (counts.get(s.type) || 0) + 1));
    const candidates = pool
      .map((section, index) => ({ section, index }))
      .filter(({ section }) => section.type != last?.type);
    const pick = candidates.length
      ? candidates.sort(
          (a, b) => counts.get(b.section.type)! - counts.get(a.section.type)!
        )[0].index
      : 0;
    placed.push(pool.splice(pick, 1)[0]);
  }
  return placed;
};

/**
 * Lays out the user's home page for the day, with their profile: up to three
 * radios from favourite songs (by different artists, different ones each day; made
 * now, as playlists) and the order of all the sections after the mixes and "Jump
 * back in".
 */
export const buildHomeLayout = async (profile: TasteProfile) => {
  const userId = String(profile.userId);
  const random = dayRandom(userId);

  const favourites = profile.seeds.slice(0, RADIO_SEEDS);
  const offset = Math.floor(random() * Math.max(favourites.length, 1));
  const artists = new Set<string>();
  const radios: HomeSectionPlan[] = [];

  for (let i = 0; i < favourites.length && radios.length < RADIOS; i++) {
    const seed = favourites[(offset + i) % favourites.length];
    const artist = seed.track.artists[0]?.id || seed.track.artists[0]?.name;
    if (!artist || artists.has(artist)) continue;
    try {
      const playlist = await startRadio(seed.track.id, userId, { profile });
      radios.push({ type: "radio", playlistId: playlist.id });
      artists.add(artist);
    } catch (err) {
      Logger.error(`Home radio for ${seed.track.id} failed: ${err}`);
    }
  }

  // a Discover section for each genre the user likes, and their favourite moods' mixes
  const liked = await likedGenres(profile.userId, profile);
  const discover: HomeSectionPlan[] = liked
    .filter((genre) =>
      profile.discover?.some(
        (set) => set.genre == genre.title && set.playlists.length
      )
    )
    .map((genre) => ({ type: "discover", genre: genre.title }));
  // mood mixes are switched off for now (to be reworked)
  // const moods: HomeSectionPlan[] = followedMoods(profile)
  //   .filter((slot) => slot.favorite && slot.mixes.length)
  //   .map((slot) => ({ type: "mood", params: slot.params }));

  const home = {
    builtAt: new Date(),
    sections: spread(
      [
        ...radios,
        ...discover,
        { type: "newReleases" },
        { type: "trendingVideos" },
      ],
      random
    ),
  };
  await TasteProfileModel.updateOne({ userId: profile.userId }, { $set: { home } });
  return home;
};
