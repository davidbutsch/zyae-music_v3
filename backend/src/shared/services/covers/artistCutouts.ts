import { Logger } from "@/loaders";
import axios from "axios";

// Artist cutouts (photos with the background taken out) from TheAudioDB, for the
// Discover covers. Its free key allows 30 requests a minute, so lookups go one at a time,
// a little over two seconds apart, and each name is looked up once while the server runs.

const API = "https://www.theaudiodb.com/api/v1/json/123/search.php";
const GAP = 2100;

const cutouts = new Map<string, string | null>();
let queue: Promise<unknown> = Promise.resolve();

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const search = async (name: string): Promise<string | null> => {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data } = await axios.get(API, { params: { s: name }, timeout: 10000 });
      const artist = data?.artists?.[0];
      // its best match may be someone else of a similar name: only the same name counts
      if (!artist || String(artist.strArtist).toLowerCase() != name.toLowerCase()) return null;
      return artist.strArtistCutout ? String(artist.strArtistCutout).replace(/^http:/, "https:") : null;
    } catch (err: any) {
      // over the limit: it answers again after a minute
      if (err?.response?.status == 429 && !attempt) await wait(61000);
      else throw err;
    }
  }
  return null;
};

/** The URL of the artist's cutout, or null if TheAudioDB has none for that exact name. */
export const findCutout = (name: string): Promise<string | null> => {
  const key = name.toLowerCase();
  if (cutouts.has(key)) return Promise.resolve(cutouts.get(key)!);
  const lookup = queue.then(async () => {
    if (cutouts.has(key)) return cutouts.get(key)!;
    try {
      const url = await search(name);
      cutouts.set(key, url);
      return url;
    } catch (err) {
      // not remembered: tried again next time
      Logger.error(`Cutout for ${name} failed: ${err}`);
      return null;
    } finally {
      await wait(GAP);
    }
  });
  queue = lookup;
  return lookup;
};
