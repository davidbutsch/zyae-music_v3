import {
  GRADIENT_BANNER_VERSION,
  MIX_BANNER_VERSION,
  NEW_RELEASES_BANNER_VERSION,
  NEW_RELEASES_COVER_VERSION,
  RADIO_BANNER_VERSION,
  bannerVersion,
  mixLeadArtist,
  refreshNewReleases,
  renderGradientBanner,
  renderMixBanner,
  renderRadioCover,
  saveBanner,
  upgradeDiscoverCovers,
} from "@/shared";
import { PlaylistModel, TasteProfileModel } from "@/models";

import { Logger } from "@/loaders";
import { Track } from "@/types";

/** Saves the banner drawn for a playlist, and only that (it may be refreshing meanwhile). */
const setBanner = async (
  playlist: { _id?: unknown; id: string },
  image: Buffer | null,
  version: string
) => {
  if (!image) return;
  const banner = await saveBanner(playlist.id, image, version);
  await PlaylistModel.updateOne({ _id: playlist._id }, { $set: { banner } });
};

/**
 * At start: generated playlists without a banner of the current look (see the
 * *_BANNER_VERSIONs) get one; their refreshes keep it up after that. Mixes, radios and
 * mood playlists are drawn from what they have; Discover playlists and New Releases
 * mixes go through their own updates, which look things up again.
 */
export const backfillPlaylistBanners = async () => {
  try {
    const versions: Record<string, string> = {
      mix: MIX_BANNER_VERSION,
      radio: RADIO_BANNER_VERSION,
      gradient: GRADIENT_BANNER_VERSION,
    };
    const stale = (
      await PlaylistModel.find(
        { "cover.kind": { $in: Object.keys(versions) } },
        { id: 1, title: 1, banner: 1, tracks: 1, cover: 1, radio: 1 }
      ).lean()
    ).filter(
      (playlist) => bannerVersion(playlist.banner) != versions[playlist.cover!.kind]
    );
    if (stale.length) Logger.info(`job#BackfillPlaylistBanners: ${stale.length} playlists`);

    for (const playlist of stale) {
      const tracks = playlist.tracks as Track[];
      try {
        if (playlist.cover?.kind == "mix")
          await setBanner(
            playlist,
            await renderMixBanner(tracks, playlist.id, mixLeadArtist(playlist.title, tracks)),
            MIX_BANNER_VERSION
          );
        else if (playlist.cover?.kind == "gradient")
          await setBanner(playlist, renderGradientBanner(playlist.id), GRADIENT_BANNER_VERSION);
        else if (playlist.cover?.kind == "radio") {
          const seed =
            tracks.find((track) => track.id == playlist.radio?.seedId) || tracks[0];
          if (seed)
            await setBanner(
              playlist,
              await renderRadioCover(seed, playlist.id, { banner: true }),
              RADIO_BANNER_VERSION
            );
        }
      } catch (err) {
        Logger.error(`Banner for ${playlist.id} failed: ${err}`);
      }
    }

    // Discover: its update looks for what is stale itself
    const profiles = await TasteProfileModel.find({ "discover.0": { $exists: true } }).lean();
    for (const profile of profiles)
      try {
        await upgradeDiscoverCovers(profile.discover || []);
      } catch (err) {
        Logger.error(`Discover banners for ${profile.userId} failed: ${err}`);
      }

    // New Releases: remade (looking up the user's releases again) when its banner or
    // its cover is old
    const releases = await PlaylistModel.find(
      { "cover.kind": "newReleases" },
      { id: 1, banner: 1, cover: 1 }
    ).lean();
    for (const mix of releases) {
      if (
        bannerVersion(mix.banner) == NEW_RELEASES_BANNER_VERSION &&
        mix.cover?.key?.startsWith(`${NEW_RELEASES_COVER_VERSION}|`)
      )
        continue;
      const profile = await TasteProfileModel.findOne({
        "releasesMix.playlistId": mix.id,
      }).lean();
      if (!profile) continue;
      try {
        await (await refreshNewReleases(profile)).mix;
      } catch (err) {
        Logger.error(`New Releases banner for ${profile.userId} failed: ${err}`);
      }
    }
  } catch (err) {
    Logger.error(`job#BackfillPlaylistBanners failed: ${err}`);
  }
};
