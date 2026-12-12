import { Track } from "@/types";
import { ytMusic } from "@/loaders";

/** YouTube Music's trending videos chart (the explore page's "Trending Videos") */
export const TRENDING_VIDEOS_ID = "PL4fGSI1pDJn6O1LS0XSdF3RyO0Rq_LDeI";

const COUNT = 10;
const TTL = 3 * 60 * 60 * 1000;

let cached: { at: number; tracks: Track[] } | null = null;

/** The first trending videos, the same for everyone: kept for a few hours. */
export const getTrendingVideos = async (): Promise<Track[]> => {
  if (cached && Date.now() - cached.at < TTL) return cached.tracks;

  const playlist = await ytMusic.getPlaylist(TRENDING_VIDEOS_ID);
  const tracks: Track[] = playlist.tracks
    .slice(0, COUNT)
    .map((track: any): Track => ({
      id: track.videoId,
      title: track.title,
      thumbnails: track.thumbnails,
      duration: track.duration,
      artists: track.artists,
      isAvailable: track.isAvailable,
      isExplicit: track.isExplicit,
      ...(track.album && {
        album: { id: track.album.id, title: track.album.name },
      }),
    }));

  cached = { at: Date.now(), tracks };
  return tracks;
};
