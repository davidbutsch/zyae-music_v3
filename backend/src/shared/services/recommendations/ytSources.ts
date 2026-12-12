import { Thumbnail, Track } from "@/types";

import { getThumbnail } from "@/utils";
import { ytMusic } from "@/loaders";

// The YouTube Music lookups the recommendations are built from. Each one returns
// nothing instead of failing: one lookup that fails should only mean a little less
// to choose from, never no recommendations at all.

/**
 * A track's art at the sizes the player uses (60 for lists, 544 for the full view),
 * as the other queues have it: lists such as related songs only carry 60 and 120.
 * Video stills (not resizable) keep their sizes, largest last.
 */
export const trackThumbnails = (thumbnails: Thumbnail[]): Thumbnail[] => {
  if (/=w\d+-h\d+/.test(thumbnails[0]?.url || ""))
    return [getThumbnail(thumbnails[0], 60), getThumbnail(thumbnails[0], 544)];
  return [...thumbnails].sort((a, b) => Number(a.width) - Number(b.width));
};

/** A track as ytmusicapi lists it (in a radio, an artist's songs, …), or null if unusable. */
export const toTrack = (yt: any): Track | null => {
  if (!yt?.videoId || !yt.title) return null;

  const thumbnails: Thumbnail[] = (yt.thumbnail || yt.thumbnails || []).filter(
    (thumbnail: any) => thumbnail?.url
  );
  const artists = (yt.artists || [])
    .filter((artist: any) => artist?.name)
    .map((artist: any) => ({ name: artist.name, id: artist.id || null }));
  if (!thumbnails.length || !artists.length) return null;

  return {
    id: yt.videoId,
    title: yt.title,
    thumbnails: trackThumbnails(thumbnails),
    duration: yt.length || yt.duration || undefined,
    artists,
    album:
      yt.album?.id && yt.album?.name
        ? { id: yt.album.id, title: yt.album.name }
        : undefined,
    isAvailable: true,
    isExplicit: yt.isExplicit,
  };
};

const toTracks = (items: any[] = []) =>
  items.map(toTrack).filter((track): track is Track => Boolean(track));

/** A track's radio: similar songs, most similar first. The track itself comes first. */
export const getRadio = async (
  trackId: string
): Promise<{ tracks: Track[]; related?: string }> => {
  try {
    const watch = await ytMusic.getWatchlist(trackId);
    return { tracks: toTracks(watch.tracks), related: watch.related || undefined };
  } catch {
    return { tracks: [] };
  }
};

/** The "You might also like" songs for a track (from getRadio's `related`). */
export const getRelatedSongs = async (browseId: string): Promise<Track[]> => {
  try {
    const sections: any[] = await ytMusic.getSongRelated(browseId);
    const songs = sections.find(
      (section) =>
        Array.isArray(section.contents) &&
        section.contents[0]?.videoId &&
        !/performance/i.test(section.title || "")
    );
    return toTracks(songs?.contents);
  } catch {
    return [];
  }
};

export type ArtistInfo = {
  id: string;
  name: string;
  /** their picture (YouTube Music's are wide banners), largest last; may be empty */
  thumbnails: Thumbnail[];
  songs: Track[];
  related: { id: string; name: string; thumbnails: Thumbnail[] }[];
  /** albums and singles, newest first as YouTube Music lists them */
  releases: {
    id: string;
    title: string;
    thumbnails: Thumbnail[];
    year?: string;
    type: "Album" | "Single";
    isExplicit?: boolean;
  }[];
};

export const getArtistInfo = async (
  artistId: string
): Promise<ArtistInfo | null> => {
  try {
    const artist = await ytMusic.getArtist(artistId);
    const releases = (type: "Album" | "Single", items: any[] = []) =>
      items
        .filter((item) => item.browseId && item.thumbnails?.length)
        .map((item) => ({
          id: item.browseId,
          title: item.title,
          thumbnails: item.thumbnails,
          year: item.year || undefined,
          type,
          isExplicit: item.isExplicit,
        }));

    return {
      id: artistId,
      name: artist.name,
      thumbnails: [...(artist.thumbnails || [])].sort(
        (a: Thumbnail, b: Thumbnail) => Number(a.width) - Number(b.width)
      ),
      songs: toTracks(artist.songs?.results),
      related: (artist.related?.results || [])
        .filter((related: any) => related.browseId)
        .map((related: any) => ({
          id: related.browseId,
          name: related.title,
          thumbnails: related.thumbnails || [],
        })),
      releases: [
        ...releases("Album", artist.albums?.results),
        ...releases("Single", artist.singles?.results),
      ],
    };
  } catch {
    return null;
  }
};

export const getAlbumArtists = async (
  albumId: string
): Promise<{ id: string; name: string }[]> => {
  try {
    const album = await ytMusic.getAlbum(albumId);
    return (album.artists || []).filter((artist: any) => artist?.id);
  } catch {
    return [];
  }
};

/**
 * A release's (album's or single's) songs, most played first, with the release's art
 * (YouTube Music lists album songs without their own).
 */
export const getReleaseTracks = async (albumId: string): Promise<Track[]> => {
  try {
    const album = await ytMusic.getAlbum(albumId);
    const plays = (views?: string) => {
      const match = /([\d.]+)\s*([KMB]?)/i.exec(views || "");
      if (!match) return 0;
      const unit = { "": 1, K: 1e3, M: 1e6, B: 1e9 }[match[2].toUpperCase()] || 1;
      return parseFloat(match[1]) * unit;
    };
    return [...(album.tracks || [])]
      .filter((track: any) => track.isAvailable !== false)
      .sort((a: any, b: any) => plays(b.views) - plays(a.views))
      .map((track: any) =>
        toTrack({
          ...track,
          thumbnails: album.thumbnails,
          album: { id: albumId, name: album.title },
        })
      )
      .filter((track): track is Track => !!track);
  } catch {
    return [];
  }
};

export const getNewReleases = async (): Promise<any[]> => {
  try {
    return (await ytMusic.getExplore()).new_releases || [];
  } catch {
    return [];
  }
};

/** Square cover art in card sizes; video stills (16:9) are not square, so they are skipped. */
export const coverThumbnails = (tracks: Track[]): Thumbnail[] | undefined => {
  const art = tracks
    .map((track) => track.thumbnails[0])
    .find((thumbnail) => /googleusercontent\.com\/.*=w\d+-h\d+/.test(thumbnail.url));
  return art ? [getThumbnail(art, 226), getThumbnail(art, 544)] : undefined;
};
