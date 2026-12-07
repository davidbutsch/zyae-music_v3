import { AppError, TopAlbum, Track } from "@/types";

import { newInternalError } from "@/utils";
import { ytMusic } from "@/loaders";

export const fetchCharts = async () => {
  try {
    const ytCharts = await ytMusic.getCharts();

    const trending100 = "PL4fGSI1pDJn6O1LS0XSdF3RyO0Rq_LDeI";

    const ytTopVideos = await ytMusic.getPlaylist(trending100);

    const tracks: Track[] = ytTopVideos.tracks
      .slice(0, 5)
      .map((track: any): Track => {
        const trackData: Track = {
          id: track.videoId,
          title: track.title,
          thumbnails: track.thumbnails,
          duration: track.duration,
          artists: track.artists,
          isAvailable: track.isAvailable,
          isExplicit: track.isExplicit,
        };

        if (track.album)
          trackData.album = {
            id: track.album.id,
            title: track.album.name,
          };

        return trackData;
      });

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

    return {
      tracks: { id: trending100, results: tracks },
      albums: { id: null, results: albums },
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    else throw newInternalError(err);
  }
};
