import axios from "axios";
import config from "@/config";
import fs from "fs";
import { Logger, ytMusic } from "@/loaders";

// Lyrics come from LRCLIB (https://lrclib.net), a public dataset of synced (LRC) and
// plain lyrics. A result only counts when its length is within 2 seconds of the
// track's, which rejects live takes, radio edits and music video cuts whose lyrics
// would be wrong or out of time. That is why tracks must be audio ids, not video ids.

export type LyricLine = { t: number; text: string };

export type LyricsSource = {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string;
  duration: number;
};

export type Lyrics = (
  | { state: "synced"; lines: LyricLine[]; source: LyricsSource }
  | { state: "plain"; text: string; source: LyricsSource }
  | { state: "none" }
  | { state: "error" }
) & { trackId: string; fetchedAt: number };

type LrclibResult = LyricsSource & {
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
};

type TrackDetails = {
  title: string;
  artists: string[];
  album: string | null;
  duration: number;
};

const LRCLIB = "https://lrclib.net/api";
// LRCLIB asks clients to identify themselves
const USER_AGENT = "zyae-music (self-hosted music player)";
const DURATION_TOLERANCE = 2; // seconds

const MEMORY_ENTRIES = 300;
const NONE_RETRY_MS = 24 * 60 * 60 * 1000; // LRCLIB gains new releases over time
const ERROR_RETRY_MS = 60 * 1000;

const memory = new Map<string, Lyrics>(); // in insertion order, oldest first
const inFlight = new Map<string, Promise<Lyrics>>();

const cacheDir = () => `${config.mediaPath}/lyrics`;
const cacheFile = (trackId: string) => `${cacheDir()}/${trackId}.json`;

const isFresh = (lyrics: Lyrics) => {
  const age = Date.now() - lyrics.fetchedAt;
  if (lyrics.state === "error") return age < ERROR_RETRY_MS;
  if (lyrics.state === "none") return age < NONE_RETRY_MS;
  return true;
};

const remember = (lyrics: Lyrics) => {
  memory.delete(lyrics.trackId);
  memory.set(lyrics.trackId, lyrics);
  if (memory.size > MEMORY_ENTRIES)
    memory.delete(memory.keys().next().value as string);
};

const readDisk = async (trackId: string): Promise<Lyrics | null> => {
  try {
    return JSON.parse(await fs.promises.readFile(cacheFile(trackId), "utf8"));
  } catch {
    return null;
  }
};

// errors are not written: they are retried a minute later anyway
const writeDisk = async (lyrics: Lyrics) => {
  if (lyrics.state === "error") return;
  try {
    await fs.promises.mkdir(cacheDir(), { recursive: true });
    const tmp = `${cacheFile(lyrics.trackId)}.${process.pid}.tmp`;
    await fs.promises.writeFile(tmp, JSON.stringify(lyrics));
    await fs.promises.rename(tmp, cacheFile(lyrics.trackId));
  } catch (err) {
    Logger.error(`Could not cache lyrics for ${lyrics.trackId}: ${err}`);
  }
};

/** "[01:02.34] text" lines into [{ t: 62340, text }], sorted by time. */
export const parseLrc = (lrc: string): LyricLine[] => {
  const lines: LyricLine[] = [];

  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!stamps.length) continue; // metadata such as [ar: ...], or blank

    const text = raw.replace(/\[\d+:\d+(?:\.\d+)?\]/g, "").trim();
    // a line can carry several times when it repeats (e.g. a chorus)
    for (const [, minutes, seconds] of stamps)
      lines.push({
        t: Math.round((parseInt(minutes) * 60 + parseFloat(seconds)) * 1000),
        text,
      });
  }

  return lines.sort((a, b) => a.t - b.t);
};

// "Title (feat. X)" / "Title - 2011 Remaster" / "Title (Remastered 2009)" -> "Title"
export const simplifyTitle = (title: string) =>
  title
    .replace(/\s*[([](feat|ft|with)\.?\s[^)\]]*[)\]]/gi, "")
    .replace(/\s*[([][^)\]]*remaster[^)\]]*[)\]]/gi, "")
    .replace(/\s+-\s+.*remaster.*$/i, "")
    .trim();

const normalize = (text?: string | null) =>
  (text || "")
    .toLowerCase()
    .replace(/[([].*?[)\]]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const lrclib = async <T>(path: string, params: Record<string, string>) => {
  try {
    const res = await axios.get<T>(`${LRCLIB}${path}`, {
      params,
      headers: { "User-Agent": USER_AGENT },
      timeout: 10000,
    });
    return res.data;
  } catch (err) {
    // /get answers 404 when it has no exact match
    if (axios.isAxiosError(err) && err.response?.status === 404) return null;
    throw err;
  }
};

/**
 * Picks the best lyrics among LRCLIB results for a track: only results within
 * 2s of its length; synced lyrics first (unless timed past the track's end), then
 * the same album, then the closest length; plain text when nothing is synced.
 */
export const pickLyrics = (
  results: LrclibResult[],
  details: Pick<TrackDetails, "album" | "duration">
):
  | { state: "synced"; lines: LyricLine[]; source: LrclibResult }
  | { state: "plain"; text: string; source: LrclibResult }
  | { state: "none"; instrumental: boolean } => {
  const fits = results.filter(
    (r) => Math.abs(r.duration - details.duration) <= DURATION_TOLERANCE
  );

  const album = normalize(details.album);
  const rank = (a: LrclibResult, b: LrclibResult) => {
    const sameAlbumA = album && normalize(a.albumName) === album ? 0 : 1;
    const sameAlbumB = album && normalize(b.albumName) === album ? 0 : 1;
    if (sameAlbumA !== sameAlbumB) return sameAlbumA - sameAlbumB;
    return (
      Math.abs(a.duration - details.duration) - Math.abs(b.duration - details.duration)
    );
  };

  const synced = fits
    .filter((r) => r.syncedLyrics)
    .sort(rank)
    .map((result) => ({ result, lines: parseLrc(result.syncedLyrics!) }))
    .filter(
      ({ lines }) =>
        lines.length && lines[lines.length - 1].t <= details.duration * 1000
    );

  // Entries are user-submitted and sometimes badly timed (e.g. lyrics starting 20s
  // early), so go with the timing most of them agree on: the entry whose first line
  // starts within a second of the most others. Ties go to the better-ranked entry.
  const agreeing = (lines: LyricLine[]) =>
    synced.filter((other) => Math.abs(other.lines[0].t - lines[0].t) <= 1000)
      .length;
  let chosen = synced[0];
  for (const candidate of synced)
    if (agreeing(candidate.lines) > agreeing(chosen.lines)) chosen = candidate;
  if (chosen)
    return { state: "synced", lines: chosen.lines, source: chosen.result };

  const plain = fits.filter((r) => r.plainLyrics?.trim()).sort(rank)[0];
  if (plain) return { state: "plain", text: plain.plainLyrics!, source: plain };

  return { state: "none", instrumental: fits.some((r) => r.instrumental) };
};

const toSource = (r: LrclibResult): LyricsSource => ({
  id: r.id,
  trackName: r.trackName,
  artistName: r.artistName,
  albumName: r.albumName,
  duration: r.duration,
});

const lookup = async (trackId: string): Promise<Lyrics> => {
  const fetchedAt = Date.now();

  try {
    const details: TrackDetails = await ytMusic.getTrackDetails(trackId);
    // matching needs the length, without it any result could be wrong
    if (!details.duration) return { state: "none", trackId, fetchedAt };

    const artist = details.artists.join(", ");
    const firstArtist = details.artists[0];
    const simpleTitle = simplifyTitle(details.title);

    // each step only runs when the earlier ones found nothing synced
    const steps: (() => Promise<LrclibResult[]>)[] = [
      async () =>
        (await lrclib<LrclibResult[]>("/search", {
          track_name: details.title,
          artist_name: artist,
        })) || [],
      async () =>
        artist === firstArtist && simpleTitle === details.title
          ? []
          : (await lrclib<LrclibResult[]>("/search", {
              track_name: simpleTitle,
              artist_name: firstArtist,
            })) || [],
      async () => {
        if (!details.album) return [];
        const exact = await lrclib<LrclibResult>("/get", {
          track_name: details.title,
          artist_name: firstArtist,
          album_name: details.album,
          duration: String(details.duration),
        });
        return exact ? [exact] : [];
      },
    ];

    const seen: LrclibResult[] = [];
    let best: ReturnType<typeof pickLyrics> | null = null;

    for (const step of steps) {
      seen.push(...(await step()));
      best = pickLyrics(seen, details);
      if (best.state === "synced") break;
    }

    if (best?.state === "synced")
      return {
        state: "synced",
        lines: best.lines,
        source: toSource(best.source),
        trackId,
        fetchedAt,
      };
    if (best?.state === "plain")
      return {
        state: "plain",
        text: best.text,
        source: toSource(best.source),
        trackId,
        fetchedAt,
      };
    // instrumentals and tracks LRCLIB does not know
    return { state: "none", trackId, fetchedAt };
  } catch (err) {
    Logger.error(`Lyrics lookup failed for ${trackId}: ${err}`);
    return { state: "error", trackId, fetchedAt };
  }
};

/**
 * Lyrics for a track (an audio id), from cache when possible. Concurrent calls for
 * the same track share one lookup, so it can be started early (when the audio is
 * requested) and the lyrics request simply waits for it.
 */
export const getLyrics = async (trackId: string): Promise<Lyrics> => {
  const remembered = memory.get(trackId);
  if (remembered && isFresh(remembered)) {
    remember(remembered); // mark as recently used
    return remembered;
  }

  const pending = inFlight.get(trackId);
  if (pending) return pending;

  const promise = (async () => {
    const stored = await readDisk(trackId);
    if (stored && isFresh(stored)) {
      remember(stored);
      return stored;
    }

    const lyrics = await lookup(trackId);
    remember(lyrics);
    await writeDisk(lyrics);
    return lyrics;
  })().finally(() => inFlight.delete(trackId));

  inFlight.set(trackId, promise);
  return promise;
};
