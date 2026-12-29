import { HomeSectionPlan, TasteProfile, Thumbnail, Track } from "@/types";
import { Logger, ytMusic } from "@/loaders";
import { ListenModel } from "@/models";

/** how many video rows the home page gets */
const ROWS = 2;
/** the top artists they are chosen from, a few each day */
const TOP_ARTISTS = 8;
/** videos kept per artist: those already watched are left out when the page is shown */
const KEPT = 40;
/** videos shown in a row */
export const ARTIST_VIDEOS_SHOWN = 10;

const toTrack = (video: any): Track => ({
  id: video.videoId,
  title: video.title,
  thumbnails: [...(video.thumbnails || [])].sort(
    (a: Thumbnail, b: Thumbnail) => Number(a.width) - Number(b.width)
  ),
  duration: video.duration || undefined,
  artists: video.artists,
});

/** All of an artist's music videos (their page shows only the first few). */
const allVideos = async (playlistId: string, fallback: any[]) => {
  try {
    const playlist = await ytMusic.getPlaylist(playlistId);
    if (playlist.tracks?.length) return playlist.tracks as any[];
  } catch (err) {
    Logger.error(`Music videos ${playlistId} failed: ${err}`);
  }
  return fallback;
};

/**
 * Music video rows for the home page: up to two of the user's top artists (different
 * ones each day), each with their videos. Artists without music videos, or whose
 * videos the user has all played, are passed over. The feed leaves out the ones played.
 */
export const artistVideoSections = async (
  profile: TasteProfile,
  random: () => number,
  /** artists already on the page (their radios), tried last */
  skip: Set<string> = new Set()
) => {
  const top = profile.artists
    .filter((artist) => artist.weight > 0 && artist.name)
    .slice(0, TOP_ARTISTS);
  const offset = Math.floor(random() * Math.max(top.length, 1));
  const order = top
    .map((_, i) => top[(offset + i) % top.length])
    .sort((a, b) => Number(skip.has(a.id)) - Number(skip.has(b.id)));

  // what they have played already: an artist whose videos were all watched is passed over
  const seen = new Set<string>(
    await ListenModel.distinct("track.id", { userId: profile.userId }).catch(() => [])
  );

  const sections: HomeSectionPlan[] = [];
  for (const artist of order) {
    if (sections.length >= ROWS) break;
    try {
      const ytArtist = await ytMusic.getArtist(artist.id);
      const playlistId: string | undefined = ytArtist.videos?.browseId;
      if (!playlistId || !ytArtist.videos?.results?.length) continue;
      const tracks: Track[] = (await allVideos(playlistId, ytArtist.videos.results))
        .filter((video: any) => video.videoId && video.isAvailable !== false)
        .slice(0, KEPT)
        .map(toTrack);
      if (!tracks.some((track) => !seen.has(track.id))) continue;
      sections.push({
        type: "artistVideos",
        artistId: artist.id,
        name: ytArtist.name || artist.name,
        playlistId,
        tracks,
      });
    } catch (err) {
      Logger.error(`Home videos for artist ${artist.id} failed: ${err}`);
    }
  }
  return sections;
};
