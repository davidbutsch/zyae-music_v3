import { GenericCard, Thumbnail } from "@/types";
import { PlaylistModel } from "@/models";
import { Types } from "mongoose";

/**
 * Adds what changes as tracks are added to each Zyae playlist in the list, read now:
 * how many tracks it has and its cover (redrawn as its tracks change; a mix's every
 * day), as the saved item keeps the cover it was saved with. Saved YouTube
 * playlists keep the count and cover they were saved with.
 */
export const withPlaylistDetails = async (
  items: GenericCard[]
): Promise<GenericCard[]> => {
  const ids = items
    .filter(
      (item) =>
        item.type === "playlist" &&
        Types.ObjectId.isValid(item.id) &&
        item.id.length === 24
    )
    .map((item) => new Types.ObjectId(item.id));
  if (!ids.length) return items;

  const details: {
    _id: Types.ObjectId;
    count: number;
    thumbnails: Thumbnail[];
  }[] = await PlaylistModel.aggregate([
    { $match: { _id: { $in: ids } } },
    { $project: { count: { $size: "$tracks" }, thumbnails: 1 } },
  ]);
  const byId = new Map(details.map((detail) => [detail._id.toString(), detail]));

  return items.map((item) => {
    const detail = byId.get(item.id);
    if (!detail) return item;
    return {
      ...item,
      trackCount: detail.count,
      ...(detail.thumbnails?.length && { thumbnails: detail.thumbnails }),
    };
  });
};
