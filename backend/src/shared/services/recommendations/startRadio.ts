import { NotFoundError, TasteProfile, Track } from "@/types";
import { PlaylistModel, TasteProfileModel } from "@/models";
import {
  RADIO_BANNER_VERSION,
  artUrl,
  bannerVersion,
  renderRadioCover,
  saveBanner,
  saveCover,
} from "../covers";

import { Logger } from "@/loaders";
import { coverThumbnails, getRadio, trackThumbnails } from "./ytSources";
import { measureMainstream } from "./mainstream";
import { fillPlayCounts } from "./playCounts";
import { createPlaylist } from "../playlists";
import { getColors } from "../getColors";
import { personalizedRadio } from "./personalizedRadio";
import { knownArtistIds } from "./knownArtists";
import { recentPlayCounts } from "./recentPlayCounts";

const HOUR = 60 * 60 * 1000;
/** a radio's tracks are chosen again when it is started after this */
const RADIO_TTL = 12 * HOUR;
const RADIO_LENGTH = 50;
/** raised when how radios are chosen changes: older ones are chosen again when started */
const RADIO_VERSION = 2;

type RadioPlaylist = InstanceType<typeof PlaylistModel>;

/** The artists a radio plays most, the track's own first. */
export const radioArtists = (tracks: Track[], max = 4) => {
  const plays = new Map<string, number>();
  tracks.forEach((track, i) => {
    const name = track.artists[0]?.name;
    // the track's artist stays first
    if (name) plays.set(name, (plays.get(name) || 0) + (i == 0 ? 1000 : 1));
  });
  return [...plays.keys()]
    .sort((a, b) => plays.get(b)! - plays.get(a)!)
    .slice(0, max);
};

const describe = (seed: Track, tracks: Track[]) => {
  const others = radioArtists(tracks).slice(1, 4);
  const by = seed.artists.map((artist) => artist.name).join(", ");
  return (
    `Based on ${seed.title} by ${by}.` +
    (others.length ? ` With ${others.join(", ")} and more.` : "")
  );
};

/** Draws the radio's cover from its track, unless it already has that track's. */
const updateCover = async (playlist: RadioPlaylist, seed: Track) => {
  // the style's version first: a new style redraws every radio's cover
  const key = `radio-6:${artUrl(seed, 0)}`;
  const bannerCurrent =
    bannerVersion(playlist.banner) == RADIO_BANNER_VERSION &&
    playlist.cover?.key == key;
  if (!bannerCurrent)
    try {
      const jpeg = await renderRadioCover(seed, playlist.id, { banner: true });
      playlist.banner = jpeg
        ? await saveBanner(playlist.id, jpeg, RADIO_BANNER_VERSION)
        : undefined;
    } catch (err) {
      Logger.error(`Banner for radio ${playlist.id} failed: ${err}`);
    }
  if (playlist.cover?.key == key) return;
  try {
    const png = await renderRadioCover(seed, playlist.id);
    if (png) {
      playlist.thumbnails = [
        { url: await saveCover(playlist.id, png), width: 600, height: 600 },
      ];
      playlist.palette = await getColors(
        `data:image/png;base64,${png.toString("base64")}`
      );
      playlist.cover = { kind: "radio", key };
      return;
    }
  } catch (err) {
    Logger.error(`Cover for radio ${playlist.id} failed: ${err}`);
  }
  // without one, the track's own art
  const thumbnails = coverThumbnails([seed]);
  if (thumbnails) {
    playlist.thumbnails = thumbnails;
    playlist.palette = await getColors(thumbnails[0].url);
  }
};

const build = async (
  trackId: string,
  userId: string | null,
  profile?: TasteProfile | null
): Promise<RadioPlaylist> => {
  const existing = await PlaylistModel.findOne({
    "radio.userId": userId,
    "radio.seedId": trackId,
  });
  const now = new Date();

  if (
    existing?.radio?.version == RADIO_VERSION &&
    now.getTime() - new Date(existing.radio.builtAt).getTime() < RADIO_TTL
  ) {
    existing.radio.usedAt = now;
    // a cover in an older style is redrawn
    const seed =
      existing.tracks.find((track) => track.id == trackId) || existing.tracks[0];
    if (seed) await updateCover(existing, seed);
    await existing.save();
    return existing;
  }

  if (userId && profile === undefined)
    profile = await TasteProfileModel.findOne({ userId }).lean();
  const found = await personalizedRadio(trackId, profile || null, {
    limit: RADIO_LENGTH,
    recentPlays: userId ? await recentPlayCounts(userId) : undefined,
  });
  // tracks kept in the taste profile may predate trackThumbnails
  const tracks = found.map((track) => ({
    ...track,
    thumbnails: trackThumbnails(track.thumbnails),
  }));
  if (tracks.length < 2) throw new NotFoundError("No radio for this track");

  const seed = tracks.find((track) => track.id == trackId) || tracks[0];
  // YouTube's own radio is cached, so this asks nothing new
  const knownArtists = userId ? await knownArtistIds(userId) : null;
  // play counts: the radio's own were looked up while choosing; YouTube's are
  // mostly the same albums, so known by now (the rest are looked up for next time)
  const youtube = await fillPlayCounts((await getRadio(trackId)).tracks, {
    maxAlbums: 0,
  });
  const compare = { knownArtists, youtube: new Set(youtube.map((t) => t.id)) };
  const mainstream = {
    radio: measureMainstream(tracks.filter((t) => t.id != trackId), compare),
    youtube: measureMainstream(youtube.filter((t) => t.id != trackId), compare),
  };
  const title = `${seed.title} Radio`;
  const description = describe(seed, tracks);

  // a new radio gets its playlist first: the cover is keyed to the playlist's id
  const playlist =
    existing ||
    (await createPlaylist({
      title,
      description,
      author: { name: "Zyae Music", id: null },
      thumbnails: coverThumbnails([seed]),
      tracks,
      cover: { kind: "radio" },
    }));

  playlist.title = title;
  playlist.description = description;
  playlist.tracks = tracks;
  playlist.trackCount = tracks.length;
  playlist.radio = {
    seedId: trackId,
    userId,
    builtAt: now,
    usedAt: now,
    version: RADIO_VERSION,
    mainstream,
  };
  await updateCover(playlist, seed);
  await playlist.save();
  return playlist;
};

const starting = new Map<string, Promise<RadioPlaylist>>();

/**
 * A track's radio as a playlist: tracks like it, chosen with the user's taste when
 * signed in, with a cover drawn from the track's album. Each user has one radio per
 * track, kept and reused; its tracks are chosen again once it is a few hours old.
 * Asking again while one is being made waits for that one.
 */
export const startRadio = (
  trackId: string,
  userId: string | null,
  { profile }: { profile?: TasteProfile | null } = {}
): Promise<RadioPlaylist> => {
  const key = `${userId}:${trackId}`;
  const pending = starting.get(key);
  if (pending) return pending;

  const promise = build(trackId, userId, profile).finally(() =>
    starting.delete(key)
  );
  starting.set(key, promise);
  return promise;
};
