import { HomeSectionPlan, RemovedFromTaste } from "@/types";
import { PlaylistModel, TasteProfileModel } from "@/models";

import { Types } from "mongoose";
import { isRemoved } from "./scoring";
import { rebuildRecommendations } from "./rebuildRecommendations";

/**
 * Takes a track or an artist out of the user's taste. It is applied to the profile
 * now (its weight held at -1, it is no longer a seed, and the home page's radios
 * started from it go), and the mixes and radios are made again in the background
 * without it.
 */
export const removeFromTaste = async (
  userId: Types.ObjectId | string,
  item: Omit<RemovedFromTaste, "at">
) => {
  const profile = await TasteProfileModel.findOne({ userId });
  if (!profile) return;

  const removed = (profile.removed || []).filter((entry) => entry.id != item.id);
  removed.push({ ...item, at: new Date() });
  profile.removed = removed;

  const ids = new Set([item.id]);
  profile.seeds = profile.seeds.filter((seed) => !isRemoved(ids, seed.track));
  profile.neighbourhood = profile.neighbourhood.filter(
    (entry) => !isRemoved(ids, entry.track)
  );
  if (item.type == "artist")
    profile.artists = [
      ...profile.artists.filter((artist) => artist.id != item.id),
      { id: item.id, name: item.name, weight: -1 },
    ];
  else
    profile.trackScores = [
      ...profile.trackScores.filter((entry) => entry.id != item.id),
      { id: item.id, score: -1 },
    ];

  // the home page's radios from it: gone now, not after the rebuild
  if (profile.home) {
    const radioIds = profile.home.sections.flatMap((section) =>
      section.type == "radio" ? [section.playlistId] : []
    );
    const radios = await PlaylistModel.find({ _id: { $in: radioIds } })
      .select({ radio: 1, tracks: 1 })
      .lean();
    const gone = new Set(
      radios
        .filter((radio) => {
          const seed = radio.tracks.find((track) => track.id == radio.radio?.seedId);
          return radio.radio?.seedId == item.id || (seed && isRemoved(ids, seed));
        })
        .map((radio) => String(radio._id))
    );
    profile.home = {
      ...profile.home,
      sections: profile.home.sections.filter(
        (section: HomeSectionPlan) =>
          section.type != "radio" || !gone.has(section.playlistId)
      ),
    };
    profile.markModified("home");
  }

  await profile.save();
  rebuildRecommendations(userId);
};

/** Puts back a track or artist taken out of the user's taste. */
export const restoreToTaste = async (userId: Types.ObjectId | string, id: string) => {
  const result = await TasteProfileModel.updateOne(
    { userId },
    { $pull: { removed: { id } } }
  );
  if (result.modifiedCount) rebuildRecommendations(userId);
};
