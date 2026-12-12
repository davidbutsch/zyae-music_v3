import { ListenModel, TasteProfileModel } from "@/models";

import { Logger } from "@/loaders";
import { rebuildRecommendations } from "@/shared";

/**
 * Daily: rebuilds the profile and mixes of everyone who listened in the last month,
 * one user at a time (each takes a few dozen YouTube Music lookups).
 */
export const refreshRecommendations = async () => {
  Logger.info("job#RefreshRecommendations");

  try {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const userIds: string[] = (
      await ListenModel.distinct("userId", { at: { $gte: since } })
    ).map(String);
    // also those with a profile and no recent listens: their new releases still change
    for (const id of await TasteProfileModel.distinct("userId"))
      if (!userIds.includes(String(id))) userIds.push(String(id));

    for (const userId of userIds) await rebuildRecommendations(userId);
  } catch (err) {
    Logger.error(`job#RefreshRecommendations failed: ${err}`);
  }
};
