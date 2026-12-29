import { Logger, redis } from "@/loaders";
import { PlaylistModel } from "@/models";
import { completeTrack } from "@/shared";
import { Track } from "@/types";

// the tracks looked up already: one still without an album (a music video, an
// upload) is not looked up again at the next start
const CHECKED_KEY = "repairSavedTracks:checked";

/**
 * Fills in the albums (and artists' links) of tracks saved to playlists without them:
 * saved while the player was still loading them, they kept the bare card's details
 * (see completeTrack), and "Go to album" did nothing when they were played later.
 *
 * Each track is updated in place in every playlist holding it, so songs saved or
 * removed meanwhile are left alone.
 */
export const repairSavedTracks = async () => {
  try {
    const missing: { _id: string; track: Track }[] = await PlaylistModel.aggregate([
      { $unwind: "$tracks" },
      { $match: { "tracks.album": null } },
      { $group: { _id: "$tracks.id", track: { $first: "$tracks" } } },
    ]);

    let fixed = 0;
    for (const { _id: id, track } of missing) {
      if (await redis?.sIsMember(CHECKED_KEY, id)) continue;
      const found = await completeTrack(track);
      await redis?.sAdd(CHECKED_KEY, id);
      if (!found.album?.id) continue;

      await PlaylistModel.updateMany(
        { tracks: { $elemMatch: { id, album: null } } },
        {
          $set: {
            "tracks.$[t].album": found.album,
            "tracks.$[t].artists": found.artists,
            ...(found.duration && { "tracks.$[t].duration": found.duration }),
          },
        },
        { arrayFilters: [{ "t.id": id, "t.album": null }] }
      );
      fixed++;
    }

    Logger.info(
      `repairSavedTracks: ${missing.length} tracks without an album, ${fixed} filled in`
    );
  } catch (err) {
    Logger.error("repairSavedTracks: " + err);
  }
};
