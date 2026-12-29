import { AlbumCard, ReleasesMixSlot, TasteProfile, Track } from "@/types";
import { PlaylistModel, TasteProfileModel } from "@/models";
import {
  NEW_RELEASES_BANNER_VERSION,
  NEW_RELEASES_COVER_VERSION,
  ReleaseArtist,
  bannerVersion,
  renderNewReleasesBanner,
  renderNewReleasesCover,
  saveBanner,
  saveCover,
} from "../covers";
import { getArtistInfo, getReleaseTracks } from "./ytSources";

import { Logger } from "@/loaders";
import { artistKey } from "./scoring";
import { Types } from "mongoose";
import { buildNewReleases } from "./buildNewReleases";
import { createPlaylist } from "../playlists";
import { getColors } from "../getColors";

const MIX_LENGTH = 50;
/** tracks taken from each release, its most played first */
const TRACKS_PER_ALBUM = 3;
const TRACKS_PER_SINGLE = 2;
/** names shown under the mix's cover */
const ARTISTS_SHOWN = 4;

type Release = { card: AlbumCard; artists: { id: string; name: string }[] };

const refreshing = new Set<string>();

/**
 * Makes the New Releases mix from the user's new releases (newest first): the most
 * played tracks of each, taken in turn from each release, so the newest come first
 * and no release takes over. Its cover shows the releases' artists. The mix keeps
 * its playlist, and is only remade when the releases change.
 */
export const refreshReleasesMix = async (
  userId: Types.ObjectId | string,
  releases: Release[],
  weights: Map<string, number>
) => {
  const key = String(userId);
  if (refreshing.has(key)) return;
  refreshing.add(key);

  try {
    const current = (
      await TasteProfileModel.findOne({ userId }, { releasesMix: 1 }).lean()
    )?.releasesMix;
    const releaseIds = releases.map((release) => release.card.id);
    const coverKey = `${NEW_RELEASES_COVER_VERSION}|${releaseIds.join()}`;
    const playlist = current && (await PlaylistModel.findById(current.playlistId));
    if (
      playlist &&
      current?.active &&
      current.releaseIds.join() == releaseIds.join() &&
      bannerVersion(playlist.banner) == NEW_RELEASES_BANNER_VERSION &&
      playlist.cover?.key == coverKey
    )
      return;

    // tracks, a few from each release in turn
    const lists: Track[][] = [];
    for (const release of releases)
      lists.push(
        (await getReleaseTracks(release.card.id)).slice(
          0,
          release.card.type == "Single" ? TRACKS_PER_SINGLE : TRACKS_PER_ALBUM
        )
      );
    // a track out as a single and on an album (each with its own id) counts once
    const releaseKey = (track: Track) =>
      `${track.title.toLowerCase().replace(/[’‘]/g, "'").replace(/\s*[([].*$/, "")}|${artistKey(track)}`;
    const tracks: Track[] = [];
    const seen = new Set<string>();
    for (let round = 0; round < TRACKS_PER_ALBUM; round++)
      for (const list of lists) {
        const track = list[round];
        if (!track || seen.has(track.id) || seen.has(releaseKey(track))) continue;
        if (tracks.length >= MIX_LENGTH) break;
        seen.add(track.id).add(releaseKey(track));
        tracks.push(track);
      }
    // no artist twice in a row where that can be avoided: a track right after one by
    // the same artist swaps with the next one by someone else
    for (let i = 1; i < tracks.length; i++) {
      if (artistKey(tracks[i]) !== artistKey(tracks[i - 1])) continue;
      const swap = tracks.findIndex(
        (track, j) =>
          j > i &&
          artistKey(track) !== artistKey(tracks[i - 1]) &&
          (j + 1 >= tracks.length || artistKey(tracks[j + 1]) !== artistKey(tracks[i]))
      );
      if (swap > i) [tracks[i], tracks[swap]] = [tracks[swap], tracks[i]];
    }

    if (!tracks.length) {
      if (current?.active)
        await TasteProfileModel.updateOne(
          { userId },
          { $set: { "releasesMix.active": false } }
        );
      return;
    }

    // the releases' artists (their main artists, and others on them the user likes),
    // each with their newest release's art (the releases come newest first),
    // weighted by how much the user likes them
    const byId = new Map<string, ReleaseArtist & { id: string }>();
    for (const release of releases)
      for (const [i, artist] of release.artists.entries())
        if (!byId.has(artist.id) && (i == 0 || (weights.get(artist.id) || 0) > 0))
          byId.set(artist.id, {
            id: artist.id,
            name: artist.name,
            weight: weights.get(artist.id) || 0,
            art: release.card.thumbnails[release.card.thumbnails.length - 1]?.url,
          });
    const artists = [...byId.values()].sort((a, b) => b.weight - a.weight);
    for (const artist of artists.slice(0, 15))
      artist.photo = (await getArtistInfo(artist.id))?.thumbnails.at(-1)?.url;

    const names = artists.slice(0, ARTISTS_SHOWN).map((artist) => artist.name);
    const description = `New tracks from ${names.slice(0, 3).join(", ")} and more. Updated every Friday.`;

    const mix =
      playlist ||
      (await createPlaylist({
        title: "New Releases",
        description,
        author: { name: "Zyae Music", id: null },
        tracks,
      }));
    mix.title = "New Releases";
    mix.description = description;
    mix.tracks = tracks;
    mix.trackCount = tracks.length;
    mix.cover = { kind: "newReleases", key: coverKey };

    try {
      const png = await renderNewReleasesCover(artists, mix.id);
      mix.thumbnails = [{ url: await saveCover(mix.id, png), width: 600, height: 600 }];
      mix.palette = await getColors(`data:image/png;base64,${png.toString("base64")}`);
    } catch (err) {
      Logger.error(`Cover for New Releases ${mix.id} failed: ${err}`);
    }
    try {
      mix.banner = await saveBanner(
        mix.id,
        await renderNewReleasesBanner(artists, mix.id),
        NEW_RELEASES_BANNER_VERSION
      );
    } catch (err) {
      Logger.error(`Banner for New Releases ${mix.id} failed: ${err}`);
    }
    await mix.save();

    const slot: ReleasesMixSlot = {
      playlistId: mix.id,
      active: true,
      releaseIds,
      artists: names,
    };
    await TasteProfileModel.updateOne({ userId }, { $set: { releasesMix: slot } });
  } catch (err) {
    Logger.error(`New Releases mix for ${key} failed: ${err}`);
  } finally {
    refreshing.delete(key);
  }
};

/**
 * Music comes out on Fridays (at midnight, local time, around the world): new releases
 * are looked up once a week, after the last of them is out in the US. This is the last
 * such Friday's moment (09:00 UTC, before the nightly rebuild at 10:00).
 */
export const lastReleaseDay = (now = new Date()) => {
  const FRIDAY = 5;
  const at = new Date(now);
  at.setUTCHours(9, 0, 0, 0);
  at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() - FRIDAY + 7) % 7));
  // a Friday before 09:00: last week's
  if (at > now) at.setUTCDate(at.getUTCDate() - 7);
  return at;
};

/** The user's new releases have not been looked up since the last release day. */
export const newReleasesDue = (profile: Pick<TasteProfile, "feed">) =>
  !profile.feed || new Date(profile.feed.builtAt) < lastReleaseDay();

/**
 * Looks up the user's new releases, keeps them as the home feed's "New releases for
 * you", and remakes the New Releases mix from them when they changed. The feed is
 * saved before the mix is made: `mix` is the mix's refresh, for callers that wait.
 */
export const refreshNewReleases = async (profile: TasteProfile) => {
  const { cards, releases, releasesSeen } = await buildNewReleases(profile);

  const feed = { builtAt: new Date(), newReleases: cards };
  await TasteProfileModel.updateOne(
    { userId: profile.userId },
    { $set: { feed, releasesSeen } }
  );

  const weights = new Map(profile.artists.map((artist) => [artist.id, artist.weight]));
  return { feed, mix: refreshReleasesMix(profile.userId, releases, weights) };
};
