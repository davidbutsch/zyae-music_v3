import { Logger } from "@/loaders";
import axios from "axios";

// Artist pictures from TheAudioDB: cutouts (photos with the background taken out), for
// the Discover covers, and photos, for the daily moods' covers. Its free key allows 30
// requests a minute, so lookups go one at a time, a little over two seconds apart, and
// each name is looked up once while the server runs.

const API = "https://www.theaudiodb.com/api/v1/json/123/search.php";
const GAP = 2100;

type ArtistImages = { cutout: string | null; photo: string | null };
const found = new Map<string, ArtistImages | null>();
let queue: Promise<unknown> = Promise.resolve();

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const https = (url: unknown) =>
  url ? String(url).replace(/^http:/, "https:") : null;

const search = async (name: string): Promise<ArtistImages | null> => {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data } = await axios.get(API, { params: { s: name }, timeout: 10000 });
      const artist = data?.artists?.[0];
      // its best match may be someone else of a similar name: only the same name counts
      if (!artist || String(artist.strArtist).toLowerCase() != name.toLowerCase()) return null;
      return {
        cutout: https(artist.strArtistCutout),
        // the square portrait, or else the wide backdrop
        photo: https(artist.strArtistThumb) || https(artist.strArtistFanart),
      };
    } catch (err: any) {
      // over the limit: it answers again after a minute
      if (err?.response?.status == 429 && !attempt) await wait(61000);
      else throw err;
    }
  }
  return null;
};

const lookUp = (name: string): Promise<ArtistImages | null> => {
  const key = name.toLowerCase();
  if (found.has(key)) return Promise.resolve(found.get(key)!);
  const lookup = queue.then(async () => {
    if (found.has(key)) return found.get(key)!;
    try {
      const images = await search(name);
      found.set(key, images);
      return images;
    } catch (err) {
      // not remembered: tried again next time
      Logger.error(`TheAudioDB lookup for ${name} failed: ${err}`);
      return null;
    } finally {
      await wait(GAP);
    }
  });
  queue = lookup;
  return lookup;
};

/** The URL of the artist's cutout, or null if TheAudioDB has none for that exact name. */
export const findCutout = async (name: string): Promise<string | null> =>
  (await lookUp(name))?.cutout ?? null;

/** The URL of the artist's photo (square, or else wide), or null if TheAudioDB has none. */
export const findArtistPhoto = async (name: string): Promise<string | null> =>
  (await lookUp(name))?.photo ?? null;
