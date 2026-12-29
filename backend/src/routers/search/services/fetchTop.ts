import { AppError, GenericCard } from "@/types";
import { getThumbnail, newInternalError } from "@/utils";

import { ytMusic } from "@/loaders";

export const fetchTop = async (query: string) => {
  try {
    const ytResults = await ytMusic.search(query);

    // YouTube Music no longer titles its result shelves (ytmusicapi gives them no
    // category): they are put back together by what each result is
    const categoryOf = (ytResult: any): string | null => {
      if (ytResult.category) return ytResult.category;
      switch (ytResult.resultType) {
        case "song":
          return "Songs";
        case "video":
          return "Videos";
        case "album":
          return "Albums";
        case "artist":
          return "Artists";
        case "playlist":
          return "Community playlists";
        case "episode":
          return "Episodes";
        case "podcast":
          return "Podcasts";
        default:
          return null;
      }
    };

    const mapResultCategories = (type: string | null) => {
      switch (type) {
        case null:
        case "More from YouTube":
        case "Top result":
          return "Top results";
        case "Songs":
          return "Tracks";
        case "Community playlists":
          return "Playlists";
        case "Featured playlists":
        case "Podcasts":
        case "Episodes":
        case "Profiles":
          return "NotImplemented";
        default:
          return type;
      }
    };

    const results: { type: string; items: GenericCard[] }[] = [];

    // Tracks/albums inside YouTube's top result card no longer list an artist: they belong
    // to the card's subject, so they fall back to the top result's artist.
    const topResult = ytResults.find(
      (ytResult: any) => ytResult.category == "Top result"
    );
    const topResultOwner = topResult?.artists?.[0]?.name;

    // a track's artists, for its options menu: the labels YouTube mixes in ("Song",
    // "Video"...) have no id; without any, it belongs to the top result's artist
    const getTrackArtists = (ytResult: any, owner?: string) => {
      const artists = (ytResult.artists || []).filter((artist: any) => artist.id);
      if (artists.length)
        return artists.map((artist: any) => ({ name: artist.name, id: artist.id }));
      return owner
        ? [{ name: owner, id: topResult?.artists?.find((a: any) => a.id)?.id ?? null }]
        : [];
    };
    const getTrackAlbum = (ytResult: any) =>
      ytResult.album?.id
        ? { title: ytResult.album.name, id: ytResult.album.id }
        : undefined;

    const getResultItem = (ytResult: any): GenericCard | null => {
      let owner = ytResult.artists?.[0]?.name;

      if (
        owner === "Single" ||
        owner === "Album" ||
        owner === "Song" ||
        owner === "EP" ||
        owner === "Video"
      )
        owner = ytResult.artists?.[1]?.name;

      owner = owner ?? topResultOwner;
      const by = owner ? ` by ${owner}` : "";

      if (ytResult.resultType == "artist") {
        return {
          id: ytResult.browseId || ytResult.artists[0].id,
          type: "artist",
          title: ytResult.artist || owner,
          sub: "Artist",
          thumbnails: ytResult.thumbnails,
        };
      } else if (ytResult.resultType == "album") {
        if (!ytResult.browseId) return null;
        else
          return {
            id: ytResult.browseId,
            type: "album",
            title: ytResult.title,
            sub: `${ytResult.type || "Album"}${by}${
              ytResult.year ? ` • ${ytResult.year}` : ""
            }`,
            thumbnails: ytResult.thumbnails,
          };
      } else if (ytResult.resultType == "playlist") {
        if (!ytResult.browseId) return null;
        return {
          id: ytResult.browseId,
          type: "playlist",
          title: ytResult.title,
          sub: `Playlist by ${ytResult.author}`,
          thumbnails: [getThumbnail(ytResult.thumbnails[0], 64)],
        };
      } else if (ytResult.resultType == "song") {
        const sub = `Track${by}`;

        return {
          id: ytResult.videoId,
          type: "track",
          title: ytResult.title,
          sub,
          thumbnails: [getThumbnail(ytResult.thumbnails[0], 544)],
          isExplicit: ytResult.isExplicit,
          artists: getTrackArtists(ytResult, owner),
          album: getTrackAlbum(ytResult),
        };
      } else if (ytResult.resultType == "video") {
        const sub = `Video${by}`;

        return {
          id: ytResult.videoId,
          type: "track",
          title: ytResult.title,
          sub,
          thumbnails: ytResult.thumbnails,
          isExplicit: ytResult.isExplicit,
          artists: getTrackArtists(ytResult, owner),
        };
      } else {
        return null;
      }
    };

    ytResults.forEach((ytResult: any) => {
      const category = mapResultCategories(categoryOf(ytResult));
      if (category == "NotImplemented") return;

      const item = getResultItem(ytResult);
      if (!item) return;

      const result = results.find((result) => result.type == category);

      if (!result) results.push({ type: category, items: [item] });
      else result.items.push(item);
    });

    return results;
  } catch (err) {
    if (err instanceof AppError) throw err;
    else throw newInternalError(err);
  }
};
