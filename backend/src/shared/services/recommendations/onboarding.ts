import { ArtistCard, Thumbnail } from "@/types";

import { getArtistInfo } from "./ytSources";
import { getThumbnail } from "@/utils";
import { ytMusic } from "@/loaders";

const DAY = 24 * 60 * 60 * 1000;
const SIMILAR_COUNT = 6;

/**
 * The artists a new user picks their favourites from: well known, and from as many
 * genres as fit (YouTube Music's genre searches return channels like "Rock Artists",
 * so the names are chosen here and looked up).
 */
const STARTER_ARTISTS = [
  "Taylor Swift",
  "Drake",
  "The Weeknd",
  "Billie Eilish",
  "Kendrick Lamar",
  "SZA",
  "Arctic Monkeys",
  "Radiohead",
  "Fleetwood Mac",
  "Daft Punk",
  "Fred again..",
  "Bad Bunny",
  "Morgan Wallen",
  "Frank Ocean",
  "Tame Impala",
  "Metallica",
  "Miles Davis",
  "Ludovico Einaudi",
  "Bob Marley & The Wailers",
  "BTS",
  "Phoebe Bridgers",
  "Tyler, The Creator",
  "Dua Lipa",
  "Zach Bryan",
];

/** Round, card-sized pictures: the largest one YouTube Music gave, resized. */
const cardThumbnails = (thumbnails: Thumbnail[]) => {
  const largest = [...thumbnails].sort(
    (a, b) => Number(b.width) - Number(a.width)
  )[0];
  return largest ? [getThumbnail(largest, 256)] : [];
};

// a couple dozen lookups, one after the other: done once a day, shared by everyone
let starters: { artists: ArtistCard[]; at: number } | undefined;
let lookingUp: Promise<ArtistCard[]> | undefined;

const lookUpStarters = async () => {
  const artists: ArtistCard[] = [];
  for (const name of STARTER_ARTISTS) {
    try {
      const [result] = await ytMusic.search(name, "artists");
      if (!result?.browseId || !result.thumbnails?.length) continue;
      if (artists.some((artist) => artist.id == result.browseId)) continue;
      artists.push({
        id: result.browseId,
        name: result.artist,
        thumbnails: cardThumbnails(result.thumbnails),
      });
    } catch {
      // one that fails is one less to pick from
    }
  }
  return artists;
};

export const getStarterArtists = async (): Promise<ArtistCard[]> => {
  if (starters && Date.now() - starters.at < DAY) return starters.artists;
  lookingUp ||= lookUpStarters()
    .then((artists) => {
      if (artists.length) starters = { artists, at: Date.now() };
      return artists;
    })
    .finally(() => (lookingUp = undefined));
  return lookingUp;
};

/** Artists like the one picked, as YouTube Music relates them, with their pictures. */
export const getSimilarArtists = async (artistId: string): Promise<ArtistCard[]> => {
  const info = await getArtistInfo(artistId);
  return (info?.related || [])
    .filter((artist) => artist.thumbnails.length)
    .slice(0, SIMILAR_COUNT)
    .map((artist) => ({
      id: artist.id,
      name: artist.name,
      thumbnails: cardThumbnails(artist.thumbnails),
    }));
};
