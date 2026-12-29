import { GenericCard } from "@/types";
import { PlaylistModel } from "@/models";
import { Types } from "mongoose";

/**
 * Adds how many tracks each of the user's own playlists has, counted now (they
 * change as tracks are added). Saved YouTube playlists keep the count they were
 * saved with.
 */
export const withTrackCounts = async (
  items: GenericCard[],
): Promise<GenericCard[]> => {
  const ids = items
    .filter(
      (item) =>
        item.type === "playlist" &&
        Types.ObjectId.isValid(item.id) &&
        item.id.length === 24,
    )
    .map((item) => new Types.ObjectId(item.id));
  if (!ids.length) return items;

  const counts: { _id: Types.ObjectId; count: number }[] =
    await PlaylistModel.aggregate([
      { $match: { _id: { $in: ids } } },
      { $project: { count: { $size: "$tracks" } } },
    ]);
  const byId = new Map(counts.map(({ _id, count }) => [_id.toString(), count]));

  return items.map((item) =>
    byId.has(item.id) ? { ...item, trackCount: byId.get(item.id) } : item,
  );
};
