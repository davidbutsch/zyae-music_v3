import { ArtistInfo, getAlbumArtists, getArtistInfo, getRadio } from "./ytSources";
import { ListenModel, PlaylistModel, TasteProfileModel, UserModel } from "@/models";
import { ProfileSeed, TasteProfile, Track, WeightedArtist } from "@/types";
import { isRemoved } from "./scoring";

import { Types } from "mongoose";

const DAY = 24 * 60 * 60 * 1000;

// listening from the last half year counts, halving in weight every month
const LISTEN_WINDOW_DAYS = 180;
const HALF_LIFE_DAYS = 30;

const MAX_SEEDS = 15;
const MIN_SEEDS = 8;
const SEEDS_PER_ARTIST = 2;
const NEIGHBOURHOOD_SIZE = 400;
const MAX_ARTISTS = 300;

const decay = (at: Date | string | number) =>
  0.5 ** ((Date.now() - new Date(at).getTime()) / (HALF_LIFE_DAYS * DAY));

/**
 * What one listen says about a track: played through is a like, a few seconds and
 * skipped is a dislike, in between says little.
 */
export const listenValue = ({
  listenedSeconds,
  durationSeconds,
  ended,
}: {
  listenedSeconds: number;
  durationSeconds: number;
  ended: boolean;
}) => {
  const share = durationSeconds ? listenedSeconds / durationSeconds : 0;
  if (ended || share >= 0.8) return 1;
  if (listenedSeconds >= 60 || share >= 0.5) return 0.5;
  if (listenedSeconds < 30 && share < 0.3) return -0.5;
  return 0.1;
};

/** Scales values so the largest is 1 (negative values keep their sign). */
const normalize = (values: Map<string, number>) => {
  const max = Math.max(0, ...values.values());
  if (max > 0) for (const [key, value] of values) values.set(key, value / max);
  return values;
};

/**
 * Builds (or rebuilds) a user's taste profile from what they listened to, liked
 * (the Saved Tracks playlist) and saved, and the radios of their favourite tracks.
 * Takes a few dozen YouTube Music lookups, one after the other: run it in the background.
 */
export const buildTasteProfile = async (
  userId: Types.ObjectId | string
): Promise<TasteProfile | null> => {
  const user = await UserModel.findById(userId).lean();
  if (!user) return null;

  // what the user took out of their taste stays out, whatever they played or saved
  const previous = await TasteProfileModel.findOne({ userId: user._id })
    .select({ removed: 1 })
    .lean();
  const removedItems = previous?.removed || [];
  const removed = new Set(removedItems.map((item) => item.id));

  const tracks = new Map<string, Track>();
  const trackScores = new Map<string, number>();
  const artistScores = new Map<string, number>();
  const artistNames = new Map<string, string>();

  const addArtist = (id: string | null, name: string, score: number) => {
    if (!id || removed.has(id)) return;
    artistScores.set(id, (artistScores.get(id) || 0) + score);
    artistNames.set(id, name);
  };
  const addTrack = (track: Track, score: number) => {
    if (removed.has(track.id)) return;
    if (!tracks.has(track.id)) tracks.set(track.id, track);
    trackScores.set(track.id, (trackScores.get(track.id) || 0) + score);
    // the main artist counts fully, featured artists half
    track.artists.forEach((artist, i) =>
      addArtist(artist.id, artist.name, score * (i == 0 ? 1 : 0.5))
    );
  };

  // --- what the user played, liked and saved ---

  const listens = await ListenModel.find({
    userId: user._id,
    at: { $gte: new Date(Date.now() - LISTEN_WINDOW_DAYS * DAY) },
  })
    .sort({ at: -1 })
    .limit(5000)
    .lean();
  for (const listen of listens)
    addTrack(listen.track, listenValue(listen) * decay(listen.at));

  const likedTracks = await PlaylistModel.findById(user.tracksId)
    .lean()
    .catch(() => null);
  for (const track of likedTracks?.tracks || []) addTrack(track, 1.5);

  for (const item of user.saved) {
    const played = item.lastPlayedAt ? decay(item.lastPlayedAt) : 0;
    if (item.type == "artist") addArtist(item.id, item.title, 3 + 2 * played);
    if (item.type == "album")
      (await getAlbumArtists(item.id)).forEach((artist, i) =>
        addArtist(artist.id, artist.name, (2 + 2 * played) * (i == 0 ? 1 : 0.5))
      );
  }

  const topArtists = [...artistScores]
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1]);

  const artistInfo = new Map<string, ArtistInfo>();
  for (const [id] of topArtists.slice(0, 8)) {
    const info = await getArtistInfo(id);
    if (info) artistInfo.set(id, info);
  }

  // --- seeds: the best liked tracks, a couple per artist ---

  const seeds: ProfileSeed[] = [];
  const seedsByArtist = new Map<string, number>();
  const addSeed = (track: Track, weight: number) => {
    const artist = track.artists[0]?.id || track.artists[0]?.name;
    if (seeds.some((seed) => seed.track.id == track.id)) return;
    if (isRemoved(removed, track)) return;
    if ((seedsByArtist.get(artist) || 0) >= SEEDS_PER_ARTIST) return;
    seedsByArtist.set(artist, (seedsByArtist.get(artist) || 0) + 1);
    seeds.push({ track, weight });
  };

  for (const [id, score] of [...trackScores].sort((a, b) => b[1] - a[1])) {
    if (seeds.length >= MAX_SEEDS || score <= 0) break;
    addSeed(tracks.get(id)!, score);
  }

  // little listening yet: the favourite artists' top tracks stand in
  const maxScore = Math.max(1, ...seeds.map((seed) => seed.weight));
  for (const [id, score] of topArtists) {
    if (seeds.length >= MIN_SEEDS) break;
    const info = artistInfo.get(id) || (await getArtistInfo(id));
    for (const track of info?.tracks.slice(0, SEEDS_PER_ARTIST) || [])
      addSeed(track, Math.min(maxScore, score) * 0.5);
  }

  const seedMax = Math.max(...seeds.map((seed) => seed.weight), 1e-9);
  seeds.forEach((seed) => (seed.weight /= seedMax));

  // --- the neighbourhood: what the seeds' radios have in common ---

  const neighbourhood = new Map<string, { track: Track; weight: number }>();
  const neighbourhoodArtists = new Map<string, number>();

  for (const seed of seeds) {
    const { tracks: radio } = await getRadio(seed.track.id);
    radio.forEach((track, rank) => {
      if (rank == 0) return; // the seed itself
      if (isRemoved(removed, track)) return;
      const weight = seed.weight / (1 + rank / 8);
      const entry = neighbourhood.get(track.id) || { track, weight: 0 };
      entry.weight += weight;
      neighbourhood.set(track.id, entry);

      const artist = track.artists[0];
      if (artist?.id) {
        neighbourhoodArtists.set(
          artist.id,
          (neighbourhoodArtists.get(artist.id) || 0) + weight
        );
        artistNames.set(artist.id, artist.name);
      }
    });
  }

  // --- artists: liked directly, related to liked ones, or common in the neighbourhood ---

  const direct = normalize(new Map(artistScores));
  const related = new Map<string, number>();
  for (const [id, info] of artistInfo)
    for (const artist of info.related) {
      if (removed.has(artist.id)) continue;
      related.set(
        artist.id,
        (related.get(artist.id) || 0) + Math.max(0, direct.get(id) || 0)
      );
      artistNames.set(artist.id, artist.name);
    }
  normalize(related);
  normalize(neighbourhoodArtists);

  const artistWeights = new Map<string, number>();
  for (const id of new Set([
    ...direct.keys(),
    ...related.keys(),
    ...neighbourhoodArtists.keys(),
  ]))
    artistWeights.set(
      id,
      (direct.get(id) || 0) +
        0.35 * (related.get(id) || 0) +
        0.2 * (neighbourhoodArtists.get(id) || 0)
    );
  normalize(artistWeights);

  // square root: one artist liked far more than the rest (saved, and their albums,
  // and their tracks) would otherwise outweigh everyone else in every recommendation
  const artists: WeightedArtist[] = [...artistWeights]
    .map(([id, weight]) => ({
      id,
      name: artistNames.get(id) || "",
      weight: Math.sign(weight) * Math.sqrt(Math.min(1, Math.abs(weight))),
    }))
    .filter((artist) => Math.abs(artist.weight) > 0.01)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, MAX_ARTISTS)
    // the ones taken out, held at -1: counted against wherever they turn up
    .concat(
      removedItems
        .filter((item) => item.type == "artist")
        .map((item) => ({ id: item.id, name: item.name, weight: -1 }))
    );

  const neighbourhoodMax = Math.max(
    ...[...neighbourhood.values()].map((entry) => entry.weight),
    1e-9
  );

  const profile = {
    userId: user._id,
    builtAt: new Date(),
    listensSinceBuild: 0,
    artists,
    seeds,
    neighbourhood: [...neighbourhood.values()]
      .sort((a, b) => b.weight - a.weight)
      .slice(0, NEIGHBOURHOOD_SIZE)
      .map((entry) => ({ ...entry, weight: entry.weight / neighbourhoodMax })),
    trackScores: [
      ...[...trackScores].map(([id, score]) => ({ id, score })),
      ...removedItems
        .filter((item) => item.type == "track")
        .map((item) => ({ id: item.id, score: -1 })),
    ]
      .sort((a, b) => Math.abs(b.score) - Math.abs(a.score))
      .slice(0, 2000),
  };

  return TasteProfileModel.findOneAndUpdate(
    { userId: user._id },
    { $set: profile },
    { upsert: true, new: true }
  ).lean();
};
