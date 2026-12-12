import { PlaylistModel, UserModel } from "@/models";

import { Logger } from "@/loaders";
import { removeCovers } from "@/shared";

const UNUSED_DAYS = 14;

/**
 * Daily: deletes radios nobody started or saw on their home page for two weeks,
 * with their covers. Radios someone saved to their library stay.
 */
export const cleanupRadios = async () => {
  try {
    const saved: string[] = await UserModel.distinct("saved.id");
    const old = await PlaylistModel.find({
      "radio.usedAt": { $lt: new Date(Date.now() - UNUSED_DAYS * 24 * 60 * 60 * 1000) },
      id: { $nin: saved },
    })
      .select({ id: 1 })
      .lean();
    if (!old.length) return;

    for (const playlist of old) await removeCovers(playlist.id);
    await PlaylistModel.deleteMany({ _id: { $in: old.map((p) => p._id) } });
    Logger.info(`job#CleanupRadios: deleted ${old.length}`);
  } catch (err) {
    Logger.error(`job#CleanupRadios failed: ${err}`);
  }
};
