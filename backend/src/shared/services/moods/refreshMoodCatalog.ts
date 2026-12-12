import { Logger, ytMusic } from "@/loaders";
import { MoodPlaylist, MoodSection, Track } from "@/types";

import { MoodPageModel } from "@/models";
import { toTrack } from "../recommendations/ytSources";

// YouTube Music's moods & moments (Chill, Sad, Workout, …): each mood's page has rows
// of playlists ("Breakups & heartbreak", "Feeling sad", …). Their playlists name no
// artists, so a few of each row are opened and their songs kept: what the user's
// mood mixes are made from, and how a mood is matched to what they listen to. The
// same for everyone, so looked up once a week, not per user.

/** playlists opened per row: the first ones, as YouTube Music lists them */
const PLAYLISTS_PER_SECTION = 6;
/** songs kept per playlist */
const TRACKS_PER_PLAYLIST = 50;
export const MOOD_CATALOG_TTL = 7 * 24 * 60 * 60 * 1000;

/** moods that are about a time of year: never chosen for anyone by themselves */
const SEASONAL = /christmas|hanukkah|holiday|halloween|diwali|ramadan|eid|thanksgiving|valentine|new year/i;

const sampleTracks = async (playlistId: string): Promise<Track[]> => {
  try {
    const playlist = await ytMusic.getPlaylist(playlistId);
    return (playlist.tracks || [])
      .filter((track: any) => track?.isAvailable !== false)
      .slice(0, TRACKS_PER_PLAYLIST)
      .map(toTrack)
      .filter((track: Track | null): track is Track => !!track);
  } catch {
    return [];
  }
};

const readSection = async (row: any): Promise<MoodSection | null> => {
  const listed = (row.contents || []).filter(
    (item: any) => item?.playlistId && item.thumbnails?.length
  );
  const playlists: MoodPlaylist[] = [];
  for (const item of listed.slice(0, PLAYLISTS_PER_SECTION)) {
    const tracks = await sampleTracks(item.playlistId);
    if (tracks.length)
      playlists.push({
        id: item.playlistId,
        title: item.title,
        thumbnails: item.thumbnails,
        tracks,
      });
  }
  if (!playlists.length) return null;

  const counts = new Map<string, number>();
  for (const playlist of playlists)
    for (const track of playlist.tracks)
      for (const artist of track.artists)
        if (artist.id) counts.set(artist.id, (counts.get(artist.id) || 0) + 1);

  return {
    title: row.title,
    playlists,
    artists: [...counts]
      .map(([id, count]) => ({ id, count }))
      .sort((a, b) => b.count - a.count),
  };
};

/** Looks up every mood's page and the playlists on it (a few hundred lookups, ~10 min). */
export const refreshMoodCatalog = async () => {
  const process = "job#RefreshMoodCatalog";
  Logger.info(process);

  let categories: Record<string, { title: string; params: string }[]>;
  try {
    categories = await ytMusic.getMoodCategories();
  } catch (err) {
    return Logger.error(`${process} failed: ${err}`);
  }
  // "Moods & moments" (the other list is the genres)
  const key =
    Object.keys(categories).find((name) => /mood/i.test(name)) ||
    Object.keys(categories)[0];
  const moods = categories[key] || [];

  for (const [position, mood] of moods.entries()) {
    try {
      const page = await ytMusic.getMoodContent(mood.params);
      const sections: MoodSection[] = [];
      for (const row of page.rows || []) {
        const section = await readSection(row);
        if (section) sections.push(section);
      }
      if (!sections.length) continue;

      await MoodPageModel.updateOne(
        { params: mood.params },
        {
          $set: {
            title: mood.title,
            seasonal: SEASONAL.test(mood.title),
            position,
            sections,
            refreshedAt: new Date(),
          },
        },
        { upsert: true }
      );
    } catch (err) {
      Logger.error(`${process}: ${mood.title} failed: ${err}`);
    }
  }
};

/** Looks the moods up when they never were or are a week old (at start-up). */
export const refreshMoodCatalogIfStale = async () => {
  const fresh = await MoodPageModel.exists({
    refreshedAt: { $gte: new Date(Date.now() - MOOD_CATALOG_TTL) },
  });
  if (!fresh) await refreshMoodCatalog();
};
