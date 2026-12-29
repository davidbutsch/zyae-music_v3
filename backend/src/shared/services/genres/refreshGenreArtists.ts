import { FeaturedPlaylist } from "@/types";
import { GenreModel } from "@/models";
import { Logger, ytMusic } from "@/loaders";

/** pages of the genre list that are not a kind of music */
export const NOT_GENRES = ["Decades", "Family"];
/** featured playlists read per genre: YouTube Music's own, the most telling first */
const FEATURED_PLAYLISTS = 10;
/** how often the artists are looked up again */
export const GENRE_ARTISTS_TTL = 7 * 24 * 60 * 60 * 1000;

// pages and playlists can hold empty entries
const artistIds = (items: any[] = []) =>
  items.flatMap((item) =>
    (item?.artists || [])
      .map((artist: any) => artist?.id)
      .filter((id: any): id is string => typeof id == "string" && id.startsWith("UC"))
  );

/**
 * Notes, for each genre, the artists on its YouTube Music page and how often they turn
 * up there (its tracks, music videos and albums, and the tracks of its featured
 * playlists). A track's genre is then its artist's: YouTube Music gives tracks none.
 */
export const refreshGenreArtists = async () => {
  const process = "job#RefreshGenreArtists";
  Logger.info(process);

  const genres = await GenreModel.find({ title: { $nin: NOT_GENRES } })
    .select({ title: 1, params: 1 })
    .lean();

  for (const genre of genres) {
    try {
      const page = await ytMusic.getMoodContent(genre.params);
      const row = (pattern: RegExp): any[] =>
        (page.rows || []).find((row: any) => pattern.test(row.title || ""))?.contents || [];

      const ids = [
        ...artistIds(row(/^songs$/i)),
        ...artistIds(row(/videos/i)),
        ...artistIds(row(/^albums$/i)),
      ];
      for (const playlist of row(/featured/i).slice(0, FEATURED_PLAYLISTS)) {
        if (!playlist?.playlistId) continue;
        try {
          ids.push(...artistIds((await ytMusic.getPlaylist(playlist.playlistId)).tracks));
        } catch {
          // one playlist less
        }
      }

      // kept for Discover: what each featured playlist is, and the artists it names
      const featured: FeaturedPlaylist[] = row(/featured/i)
        .filter((playlist: any) => playlist?.playlistId && playlist.thumbnails?.length)
        .map((playlist: any) => ({
          id: playlist.playlistId,
          title: playlist.title,
          thumbnails: playlist.thumbnails,
          // "Drake, Kendrick Lamar, Cardi B, GloRilla"; some say "Playlist • …" instead
          artists: /•/.test(playlist.description || "")
            ? []
            : (playlist.description || "")
                .split(",")
                .map((name: string) => name.trim())
                .filter(Boolean),
        }));
      if (featured.length)
        await GenreModel.updateOne({ _id: genre._id }, { $set: { featured } });

      const counts = new Map<string, number>();
      ids.forEach((id) => counts.set(id, (counts.get(id) || 0) + 1));
      if (!counts.size) continue;

      await GenreModel.updateOne(
        { _id: genre._id },
        {
          $set: {
            artists: [...counts]
              .map(([id, count]) => ({ id, count }))
              .sort((a, b) => b.count - a.count),
            artistsAt: new Date(),
          },
        }
      );
    } catch (err) {
      Logger.error(`${process}: ${genre.title} failed: ${err}`);
    }
  }
};

/** Looks the artists up when they never were or are a week old (at start-up). */
export const refreshGenreArtistsIfStale = async () => {
  const stale = await GenreModel.exists({
    title: { $nin: NOT_GENRES },
    $or: [
      { artistsAt: { $exists: false } },
      // from before featured playlists were kept (for Discover)
      { featured: { $exists: false } },
      { artistsAt: { $lt: new Date(Date.now() - GENRE_ARTISTS_TTL) } },
    ],
  });
  if (stale) await refreshGenreArtists();
};
