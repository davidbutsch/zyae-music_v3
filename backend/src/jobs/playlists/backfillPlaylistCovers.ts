import { PlaylistModel, UserModel } from "@/models";

import { Logger } from "@/loaders";
import { updateTracksCover } from "@/shared";

/**
 * Once, at start: playlists users made before covers were drawn on the server get
 * theirs (earlier the client drew a grid from their tracks). Saved Tracks keeps its own.
 */
export const backfillPlaylistCovers = async () => {
  try {
    const tracksIds: string[] = await UserModel.distinct("tracksId");
    const playlists = await PlaylistModel.find({
      cover: { $exists: false },
      "author.id": { $ne: null },
      id: { $nin: tracksIds },
    });
    if (!playlists.length) return;

    Logger.info(`job#BackfillPlaylistCovers: ${playlists.length} playlists`);
    for (const playlist of playlists) {
      playlist.cover = { kind: "tracks" };
      await updateTracksCover(playlist);
      await playlist.save();
    }
  } catch (err) {
    Logger.error(`job#BackfillPlaylistCovers failed: ${err}`);
  }
};
