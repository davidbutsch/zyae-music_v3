import { Logger } from "@/loaders";
import { Types } from "mongoose";
import { buildHomeLayout } from "./buildHomeLayout";
import { buildTasteProfile } from "./buildTasteProfile";
import { refreshDiscovery } from "./refreshDiscovery";
import { refreshGenreMixes } from "./refreshGenreMixes";
import { refreshDailyMoodsIfStale } from "./dailyMoods";
import { refreshMixes } from "./refreshMixes";
import { newReleasesDue, refreshNewReleases } from "./refreshNewReleases";

/** After this many new listens the profile (and the mixes) are rebuilt. */
export const LISTENS_PER_REBUILD = 15;

const building = new Set<string>();
/** asked for while their rebuild ran: run again once it is done */
const queued = new Set<string>();

export const isRebuilding = (userId: Types.ObjectId | string) =>
  building.has(String(userId));

/**
 * Rebuilds a user's taste profile, mixes (artist and genre), Discover playlists and
 * mood mixes (those due) and home page layout (with its radios),
 * and, once a week (on Fridays, see lastReleaseDay), looks up their new releases
 * again (the home feed's, and the New Releases mix).
 * At most one rebuild per user runs at a time. A request while one runs makes it run
 * once more afterwards, so what changed meanwhile (artists picked on the home page)
 * isn't missed.
 */
export const rebuildRecommendations = async (
  userId: Types.ObjectId | string
): Promise<void> => {
  const key = String(userId);
  if (building.has(key)) {
    queued.add(key);
    return;
  }
  building.add(key);

  const started = Date.now();
  try {
    const profile = await buildTasteProfile(userId);
    if (!profile) return;
    const mixes = await refreshMixes(profile);
    await refreshGenreMixes(profile, mixes);
    // each only does what is due (a week old, or new): usually nothing
    await refreshDiscovery(profile);
    // made daily for everyone (refreshDailyMoods): here only if today's are missing,
    // in the background (it reads the whole candidate pool)
    refreshDailyMoodsIfStale(profile.userId).catch(() => {});
    await buildHomeLayout(profile);
    if (newReleasesDue(profile)) {
      const { mix } = await refreshNewReleases(profile);
      await mix;
    }
    Logger.info(
      `Recommendations rebuilt for ${key} in ${Math.round((Date.now() - started) / 1000)}s`
    );
  } catch (err) {
    Logger.error(`Recommendations for ${key} failed: ${err}`);
  } finally {
    building.delete(key);
    if (queued.delete(key)) rebuildRecommendations(key);
  }
};
