import { AppError, ChartsFeed, TopAlbum, Track } from "@/types";

import { newInternalError } from "@/utils";
import { ytMusic } from "@/loaders";

// YouTube Music's US charts. Top 100 Tracks is not among get_charts' playlists, but
// is YouTube's own chart playlist all the same
const TOP_TRACKS_ID = "PL4fGSI1pDJn6O1LS0XSdF3RyO0Rq_LDeI";
/** how many tracks the charts page shows (the playlist has the rest) */
const SHOWN = 5;
/** the charts change daily at most: kept for an hour, the same for everyone */
const TTL = 60 * 60 * 1000;

let cached: { at: number; charts: ChartsFeed } | null = null;

const toTrack = (track: any): Track => ({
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
});

const chartTracks = async (id: string): Promise<Track[]> =>
  (await ytMusic.getPlaylist(id)).tracks.slice(0, SHOWN).map(toTrack);

export const fetchCharts = async (): Promise<ChartsFeed> => {
  if (cached && Date.now() - cached.at < TTL) return cached.charts;

  try {
    const [ytCharts, tracks] = await Promise.all([
      ytMusic.getCharts(),
      chartTracks(TOP_TRACKS_ID),
    ]);

    // the US chart's "artists" section now ranks albums; script.py adds the full "artist • year" line as "subtitle"
    const albums: TopAlbum[] = ytCharts.artists
      .filter((album: any) => album.browseId?.startsWith("MPREb"))
      .map(
        (album: any): TopAlbum => ({
          id: album.browseId,
          title: album.title,
          sub: album.subtitle,
          thumbnails: album.thumbnails,
          rank: Number(album.rank),
          trend: album.trend,
        })
      );

    const charts: ChartsFeed = {
      tracks: { id: TOP_TRACKS_ID, results: tracks },
      albums: { results: albums },
    };
    cached = { at: Date.now(), charts };
    return charts;
  } catch (err) {
    if (err instanceof AppError) throw err;
    else throw newInternalError(err);
  }
};
