import { ListeningShare, TasteProfile, Track } from "@/types";
import { PlaylistModel, TrackAnalysisModel, UserModel } from "@/models";
import { strongMoods, strongStyles } from "../audioAnalysis";

/** A liked track (in Saved Tracks) and the genre its analysis gave it. */
export type LikedTrack = { track: Track; genre: string };

export type Listening = {
  /** the analysis's genres ("Hip Hop"), by share of what the user listens to, the most first */
  genres: ListeningShare[];
  /** its styles ("Hip Hop---Trap") */
  styles: ListeningShare[];
  /** its moods ("dark") */
  moods: ListeningShare[];
  /** the liked tracks that have been analyzed */
  liked: LikedTrack[];
};

/** shares below this are left out */
const MIN_SHARE = 0.01;

const shares = (weights: Map<string, number>): ListeningShare[] => {
  const total = [...weights.values()].reduce((sum, weight) => sum + weight, 0);
  if (!total) return [];
  return [...weights]
    .map(([title, weight]) => ({ title, share: weight / total }))
    .filter((entry) => entry.share >= MIN_SHARE)
    .sort((a, b) => b.share - a.share);
};

/** The genres of the analyzed tracks among `ids`, by id. */
export const analyzedGenres = async (ids: string[]) => {
  const analyses = await TrackAnalysisModel.find({
    trackId: { $in: ids },
    state: "done",
    genre: { $ne: null },
  })
    .select({ trackId: 1, genre: 1 })
    .lean();
  return new Map(analyses.map((analysis) => [analysis.trackId, analysis.genre!]));
};

/**
 * What the user listens to, by the sound of the tracks (their analysis: see
 * audioAnalysis): each analyzed track they liked or played counts by how much they
 * like it (its score in the profile: liked tracks 1.5, plus their listens), toward
 * its genre, and its strong styles and moods.
 */
export const listeningProfile = async (profile: TasteProfile): Promise<Listening> => {
  const scores = new Map(
    profile.trackScores
      .filter((entry) => entry.score > 0)
      .map((entry) => [entry.id, entry.score])
  );

  const user = await UserModel.findById(profile.userId).select({ tracksId: 1 }).lean();
  const likedTracks = user
    ? (
        await PlaylistModel.findById(user.tracksId)
          .select({ tracks: 1 })
          .lean()
          .catch(() => null)
      )?.tracks || []
    : [];
  // tracks taken out of the user's taste are not theirs to mix
  const removed = new Set((profile.removed || []).map((item) => item.id));

  const analyses = await TrackAnalysisModel.find({
    trackId: { $in: [...new Set([...scores.keys(), ...likedTracks.map((t) => t.id)])] },
    state: "done",
    genre: { $ne: null },
  })
    .select({ trackId: 1, genre: 1, topStyles: 1, topMoods: 1 })
    .lean();
  const byId = new Map(analyses.map((analysis) => [analysis.trackId, analysis]));

  const genres = new Map<string, number>();
  const styles = new Map<string, number>();
  const moods = new Map<string, number>();
  const add = (into: Map<string, number>, key: string, weight: number) =>
    into.set(key, (into.get(key) || 0) + weight);

  for (const analysis of analyses) {
    const weight = scores.get(analysis.trackId) || 0;
    if (!weight) continue;
    add(genres, analysis.genre!, weight);
    // only the styles and moods heard clearly (the analysis keeps 10 candidates of each)
    for (const style of strongStyles(analysis.topStyles)) add(styles, style.label, weight);
    for (const mood of strongMoods(analysis.topMoods)) add(moods, mood.mood, weight);
  }

  return {
    genres: shares(genres),
    styles: shares(styles),
    moods: shares(moods),
    liked: likedTracks
      .filter(
        (track) =>
          byId.has(track.id) &&
          track.isAvailable !== false &&
          !removed.has(track.id) &&
          !track.artists.some((artist) => artist.id && removed.has(artist.id))
      )
      .map((track) => ({ track, genre: byId.get(track.id)!.genre! })),
  };
};
