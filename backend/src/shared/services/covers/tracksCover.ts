import { Palette, Playlist, Thumbnail } from "@/types";
import { artUrl, distinctArt } from "./art";
import { removeCovers, saveCover } from "./saveCover";

import { Logger } from "@/loaders";
import { getColors } from "../getColors";
import { renderGridCover } from "./renderGridCover";

export const DEFAULT_PLAYLIST_COVER: Thumbnail = {
  url: "/images/playlists/default-playlist.png",
  height: 512,
  width: 512,
};

type CoveredPlaylist = Pick<Playlist, "id" | "tracks" | "cover"> & {
  thumbnails: Thumbnail[];
  palette: Palette;
};

/**
 * Brings the cover of a playlist the user made in line with its tracks: four of its
 * albums in a grid, one album's art with fewer, the default cover when empty. It is
 * redrawn only when the albums it shows change. Changes the playlist in place (the
 * caller saves it) and says whether it changed.
 */
export const updateTracksCover = async (playlist: CoveredPlaylist) => {
  if (playlist.cover?.kind != "tracks") return false;

  const albums = distinctArt(playlist.tracks, 4);
  const shown = albums.length >= 4 ? albums : albums.slice(0, 1);
  const key = shown.map((track) => artUrl(track, 0)).join("|") || "default";
  if (playlist.cover.key == key) return false;

  try {
    let png: Buffer | null = null;
    if (shown.length >= 4) png = await renderGridCover(playlist.tracks);

    if (png) {
      playlist.thumbnails = [
        { url: await saveCover(playlist.id, png), width: 600, height: 600 },
      ];
      playlist.palette = await getColors(
        `data:image/png;base64,${png.toString("base64")}`
      );
    } else {
      await removeCovers(playlist.id);
      playlist.thumbnails = albums.length
        ? [226, 544].map((size) => ({
            url: artUrl(albums[0], size),
            width: size,
            height: size,
          }))
        : [DEFAULT_PLAYLIST_COVER];
      playlist.palette = await getColors(
        playlist.thumbnails[playlist.thumbnails.length - 1].url
      );
    }
    playlist.cover = { kind: "tracks", key };
    return true;
  } catch (err) {
    Logger.error(`Cover for playlist ${playlist.id} failed: ${err}`);
    return false;
  }
};
