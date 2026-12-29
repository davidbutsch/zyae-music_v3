import { dailyMoodsStale, refreshDailyMoods as refresh } from "@/shared";

import { Logger } from "@/loaders";

/**
 * Daily, after the recommendations: everyone's Daily Moods made again, from the
 * candidate pool analyzed so far (see dailyMoods).
 */
export const refreshDailyMoods = async () => {
  Logger.info("job#RefreshDailyMoods");
  await refresh();
};

/** At start: only if some aren't from today (the server was down at the usual time). */
export const refreshDailyMoodsAtStart = async () => {
  if (await dailyMoodsStale()) await refreshDailyMoods();
};
