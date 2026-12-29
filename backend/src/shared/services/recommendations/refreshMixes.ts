import {
  Candidates,
  artistKey,
  indexProfile,
  pick,
  radioCloseness,
  score,
} from "./scoring";
import { MixSlot, ProfileSeed, TasteProfile, Track } from "@/types";
import { PlaylistModel, TasteProfileModel, UserModel } from "@/models";
import {
  coverThumbnails,
  getArtistInfo,
  getRadio,
  getReleaseTracks,
} from "./ytSources";
import {
  MIX_BANNER_VERSION,
  renderMixBanner,
  renderMixCover,
  saveBanner,
  saveCover,
} from "../covers";

import { Logger } from "@/loaders";
import { createPlaylist } from "../playlists";
import { getColors } from "../getColors";

/** mixes that change with the user's taste; saved ones come on top of these */
const MAX_MIXES = 4;
const MIX_LENGTH = 50;
const SEEDS_PER_MIX = 4;
/** an artist mix is about its anchor: up to this many of its tracks (of MIX_LENGTH) ... */
const ANCHOR_TRACKS = 25;
/** ... and the rest are spread out, this many tracks at most by any other artist */
const OTHER_ARTIST_TRACKS = 3;
/** releases of the anchor whose tracks are looked at, on top of its top tracks */
const ANCHOR_RELEASES = 8;

type MixPlan = {
  /** artists the mix is built around, the anchor first */
  artistIds: string[];
  seeds: ProfileSeed[];
  /** artists in the anchor's seeds' radios: what "near this anchor" means */
  sphere: Set<string>;
};

const radioArtists = (tracks: Track[]) =>
  tracks.flatMap((track) =>
    track.artists.map((artist) => artist.id).filter((id): id is string => !!id)
  );

/**
 * Splits the user's seeds into up to four groups of different flavour: each group
 * starts at a favourite artist (an anchor), and an artist that turns up in an earlier
 * anchor's radios joins that group instead of starting a new one.
 */
const planMixes = async (profile: TasteProfile): Promise<MixPlan[]> => {
  const seedsByArtist = new Map<string, ProfileSeed[]>();
  for (const seed of profile.seeds) {
    const artist = seed.track.artists[0]?.id;
    if (!artist) continue;
    seedsByArtist.set(artist, [...(seedsByArtist.get(artist) || []), seed]);
  }

  const weight = new Map(profile.artists.map((artist) => [artist.id, artist.weight]));
  const anchors = [...seedsByArtist.keys()].sort(
    (a, b) => (weight.get(b) || 0) - (weight.get(a) || 0)
  );

  const plans: MixPlan[] = [];
  for (const artist of anchors) {
    const seeds = seedsByArtist.get(artist)!;
    const nearby = plans.find(
      (plan) => plan.sphere.has(artist) || plan.artistIds.some((id) => id == artist)
    );
    if (nearby) {
      if (nearby.seeds.length < SEEDS_PER_MIX) {
        nearby.seeds.push(...seeds.slice(0, SEEDS_PER_MIX - nearby.seeds.length));
        nearby.artistIds.push(artist);
      }
      continue;
    }
    if (plans.length >= MAX_MIXES) continue;

    const sphere = new Set<string>();
    for (const seed of seeds)
      radioArtists((await getRadio(seed.track.id)).tracks).forEach((id) =>
        sphere.add(id)
      );
    sphere.delete(artist);
    plans.push({ artistIds: [artist], seeds: [...seeds], sphere });
  }

  return plans;
};

/** The playlists the user has saved to their library: id → the title it had then. */
export const savedPlaylistIds = async (userId: TasteProfile["userId"]) => {
  const user = await UserModel.findById(userId)
    .select({ "saved.id": 1, "saved.title": 1 })
    .lean();
  return new Map((user?.saved || []).map((item) => [item.id, item.title]));
};

/**
 * A saved mix's anchor. Mixes made before anchors were kept are known by the name they
 * had when saved ("Drake Mix"), or else their first artist: its id is found among the
 * user's artists or the mix's tracks.
 */
const slotAnchor = async (
  slot: MixSlot,
  profile: TasteProfile,
  savedTitle?: string
) => {
  if (slot.anchor) return slot.anchor;
  const name = savedTitle?.replace(/ Mix$/, "") || slot.artists?.[0];
  if (!name) return undefined;
  const liked = profile.artists.find((artist) => artist.name == name);
  if (liked) return liked.id;
  const playlist = await PlaylistModel.findById(slot.playlistId).select({ tracks: 1 }).lean();
  for (const track of playlist?.tracks || [])
    for (const artist of track.artists) if (artist.name == name && artist.id) return artist.id;
  return undefined;
};

/**
 * The plan for a saved mix: always the same anchor, from the user's tracks by them, or
 * (when there are none any more) the anchor's own top tracks.
 */
const planForArtist = async (profile: TasteProfile, artist: string): Promise<MixPlan> => {
  let seeds = profile.seeds
    .filter((seed) => seed.track.artists[0]?.id == artist)
    .slice(0, SEEDS_PER_MIX);
  if (!seeds.length)
    seeds = ((await getArtistInfo(artist))?.tracks || [])
      .slice(0, 3)
      .map((track) => ({ track, weight: 0.5 }));

  const sphere = new Set<string>();
  for (const seed of seeds)
    radioArtists((await getRadio(seed.track.id)).tracks).forEach((id) => sphere.add(id));
  sphere.delete(artist);
  return { artistIds: [artist], seeds, sphere };
};

const buildMix = async (
  profile: TasteProfile,
  plan: MixPlan,
  previous: Set<string>,
  otherAnchors: Set<string>
) => {
  const index = indexProfile(profile);
  const candidates = new Candidates();

  for (const seed of plan.seeds) {
    candidates.offer(seed.track, 0.8);
    (await getRadio(seed.track.id)).tracks.forEach((track, rank) =>
      candidates.offer(track, radioCloseness(rank) * (0.7 + 0.3 * seed.weight))
    );
  }
  // the anchor's own tracks: its top tracks and its latest releases' most played ones
  const anchor = plan.artistIds[0];
  const info = await getArtistInfo(anchor);
  if (info) {
    const own = [...info.tracks];
    for (const release of info.releases.slice(0, ANCHOR_RELEASES))
      own.push(...(await getReleaseTracks(release.id)).slice(0, 4));
    own.forEach((track, rank) => {
      if (track.artists.some((artist) => artist.id == anchor))
        candidates.offer(track, 0.75 - Math.min(rank, 20) * 0.01);
    });
  }
  // the user's own favourites in this mix's style
  const style = new Set([...plan.artistIds, ...plan.sphere]);
  for (const entry of profile.neighbourhood)
    if (entry.track.artists.some((artist) => artist.id && style.has(artist.id)))
      candidates.offer(entry.track, 0.4 * entry.weight);

  // the artists other mixes are built around stay there, so the mixes stay different
  // (a favourite artist would otherwise score well in every one)
  // the anchor's tracks get a lift, so about half of the mix is the anchor's
  const scored = candidates.list().map((candidate) => ({
    track: candidate.track,
    score:
      score(index, candidate, { previous }) -
      (otherAnchors.has(artistKey(candidate.track)) ? 0.4 : 0) +
      (artistKey(candidate.track) == anchor ? 0.45 : 0),
  }));

  return pick(index, scored, {
    limit: MIX_LENGTH,
    perArtist: OTHER_ARTIST_TRACKS,
    // what the user knows of the anchor is the point of the mix: not held back as much
    familiarShare: 0.4,
    limits: new Map([[anchor, ANCHOR_TRACKS]]),
  });
};

/** The mix's name: its anchor and the artists it plays most, by how much the user likes them. */
const describe = (profile: TasteProfile, plan: MixPlan, tracks: Track[]) => {
  const weight = new Map(profile.artists.map((artist) => [artist.id, artist.weight]));
  const names = new Map<string, string>();
  const plays = new Map<string, number>();
  for (const track of tracks) {
    const artist = track.artists[0];
    names.set(artistKey(track), artist.name);
    plays.set(artistKey(track), (plays.get(artistKey(track)) || 0) + 1);
  }

  const anchor = plan.artistIds[0];
  const others = [...plays.keys()]
    .filter((id) => id != anchor)
    .sort(
      (a, b) =>
        (plays.get(b) || 0) * (1 + (weight.get(b) || 0)) -
        (plays.get(a) || 0) * (1 + (weight.get(a) || 0))
    );
  const artists = [anchor, ...others]
    .map((id) => names.get(id) || profile.artists.find((a) => a.id == id)?.name)
    .filter((name): name is string => !!name)
    .slice(0, 4);

  // named after its anchor (the name is on the cover); the artists go under it
  return {
    title: `${artists[0]} Mix`,
    description: MIX_DESCRIPTION,
    artists,
  };
};

/** the description of every mix (artist and genre), shown under its name */
export const MIX_DESCRIPTION = "Mixed For You";

/**
 * Renders and saves the mix's banner (the art across the top of its page on phones)
 * and puts it on the playlist; without one, the page shows the cover.
 */
export const updateMixBanner = async (
  playlist: InstanceType<typeof PlaylistModel>,
  tracks: Track[],
  anchor?: string
) => {
  try {
    const jpeg = await renderMixBanner(tracks, playlist.id, anchor);
    playlist.banner = jpeg
      ? await saveBanner(playlist.id, jpeg, MIX_BANNER_VERSION)
      : undefined;
  } catch (err) {
    Logger.error(`Banner for mix ${playlist.id} failed: ${err}`);
  }
};

/**
 * Renders and saves the mix's cover and puts it on the playlist (with its colours).
 * Without one (no album art could be loaded) the playlist keeps a plain album cover.
 */
export const updateCover = async (
  playlist: InstanceType<typeof PlaylistModel>,
  tracks: Track[],
  anchor?: string
) => {
  await updateMixBanner(playlist, tracks, anchor);
  try {
    const png = await renderMixCover(playlist.title, tracks, playlist.id, anchor);
    if (png) {
      const url = await saveCover(playlist.id, png);
      playlist.thumbnails = [{ url, width: 600, height: 600 }];
      playlist.palette = await getColors(
        `data:image/png;base64,${png.toString("base64")}`
      );
      return;
    }
  } catch (err) {
    Logger.error(`Cover for mix ${playlist.id} failed: ${err}`);
  }

  const thumbnails = coverThumbnails(tracks);
  if (thumbnails) {
    playlist.thumbnails = thumbnails;
    playlist.palette = await getColors(thumbnails[0].url);
  }
};

/**
 * Refreshes the user's mixes from their profile. Each mix keeps its playlist (its
 * slot) from one refresh to the next, so a mix that was saved or shared stays the
 * same playlist with new tracks; tracks it had last time are played down.
 *
 * A mix the user saved keeps its anchor (and so its name), and stays on top of the
 * MAX_MIXES that change with their taste: the more they save, the more mixes they have.
 */
export const refreshMixes = async (profile: TasteProfile) => {
  const slots: MixSlot[] = [...(profile.mixes || [])];
  const saved = await savedPlaylistIds(profile.userId);

  // the saved mixes' slots, held by their anchors
  const pinned = new Map<number, string>();
  for (let i = 0; i < slots.length; i++) {
    if (!saved.has(slots[i].playlistId)) continue;
    const anchor = await slotAnchor(slots[i], profile, saved.get(slots[i].playlistId));
    if (anchor) pinned.set(i, anchor);
  }
  const pinnedAnchors = new Set(pinned.values());

  // the other mixes, planned without the saved mixes' artists
  const freePlans = await planMixes({
    ...profile,
    seeds: profile.seeds.filter(
      (seed) => !pinnedAnchors.has(seed.track.artists[0]?.id || "")
    ),
  });

  const jobs: { index: number; plan: MixPlan }[] = [];
  for (const [index, anchor] of pinned)
    jobs.push({ index, plan: await planForArtist(profile, anchor) });
  // they take the unsaved slots in order, then new ones
  const freeSlots = slots.map((_, i) => i).filter((i) => !pinned.has(i));
  freePlans.forEach((plan, f) =>
    jobs.push({ index: freeSlots[f] ?? slots.length + (f - freeSlots.length), plan })
  );
  const used = new Set(jobs.map((job) => job.index));

  // a mix's relevance: the share of the user's seeds (by weight) it is made from
  const seedWeight = profile.seeds.reduce((sum, seed) => sum + seed.weight, 0) || 1;

  for (const { index: i, plan } of jobs) {
    const anchor = plan.artistIds[0];
    const previous = new Set(slots[i]?.trackIds || []);
    const otherAnchors = new Set(
      jobs.map((job) => job.plan.artistIds[0]).filter((id) => id != anchor)
    );
    const tracks = await buildMix(profile, plan, previous, otherAnchors);
    if (tracks.length < 10) {
      if (slots[i]) slots[i].active = false;
      continue;
    }

    const { title, description, artists } = describe(profile, plan, tracks);

    // a new slot gets its playlist first: the cover is keyed to the playlist's id
    const playlist =
      (slots[i] && (await PlaylistModel.findById(slots[i].playlistId))) ||
      (await createPlaylist({
        title,
        description,
        author: { name: "Zyae Music", id: null },
        tracks,
      }));

    playlist.title = title;
    playlist.description = description;
    playlist.tracks = tracks;
    playlist.trackCount = tracks.length;
    playlist.cover = { kind: "mix" };
    await updateCover(playlist, tracks, anchor);
    await playlist.save();

    slots[i] = {
      playlistId: playlist.id,
      active: true,
      trackIds: tracks.map((t) => t.id),
      artists,
      anchor,
      relevance:
        plan.seeds
          .filter((seed) => profile.seeds.includes(seed))
          .reduce((sum, seed) => sum + seed.weight, 0) / seedWeight,
    };
  }

  // slots without a mix this time are hidden, and reused if one comes back
  for (let i = 0; i < slots.length; i++)
    if (slots[i] && !used.has(i)) slots[i].active = false;
  // a new slot whose mix could not be made leaves a gap
  const kept = slots.filter((slot): slot is MixSlot => !!slot);

  await TasteProfileModel.updateOne(
    { userId: profile.userId },
    { $set: { mixes: kept } }
  );
  return kept;
};
