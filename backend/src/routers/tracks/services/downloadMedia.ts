import YTDlpWrap from "yt-dlp-wrap";
import config from "@/config";
import fs from "fs";
import { newInternalError } from "@/utils";

// One download per file at a time. The player prefetches the next track, so the
// same track is routinely requested twice while it is still downloading.
const inFlight = new Map<string, Promise<string>>();
const sweptDirs = new Set<string>();

const exists = async (path: string) => {
  const stat = await fs.promises.stat(path).catch(() => null);
  return !!stat && stat.size > 0;
};

const findCached = async (dir: string, id: string, extensions: string[]) => {
  for (const ext of extensions) {
    const path = `${dir}/${id}.${ext}`;
    if (await exists(path)) return path;
  }
  return null;
};

// temp dirs left behind by a killed process (nothing is in flight at startup)
const sweepTempDirs = async (dir: string) => {
  if (sweptDirs.has(dir)) return;
  sweptDirs.add(dir);

  const entries = await fs.promises.readdir(dir).catch(() => []);
  await Promise.all(
    entries
      .filter((name) => name.startsWith(".tmp-"))
      .map((name) =>
        fs.promises.rm(`${dir}/${name}`, { recursive: true, force: true })
      )
  );
};

const download = async (
  dir: string,
  id: string,
  extensions: string[],
  ytDlpArgs: string[]
) => {
  // yt-dlp (and ffmpeg) only ever write inside a private temp dir, and the finished
  // file is moved into place atomically. A half-written file is never served or cached.
  const tmpDir = await fs.promises.mkdtemp(`${dir}/.tmp-${id}-`);

  try {
    const ytDlpWrap = new YTDlpWrap(config.ytDlpPath);

    await ytDlpWrap.execPromise(
      [
        `https://www.youtube.com/watch?v=${id}`,
        "--no-playlist",
        "--no-warnings",
        "--ffmpeg-location",
        config.ffmpegPath as string,
        ...ytDlpArgs,
        "-o",
        `${tmpDir}/${id}.%(ext)s`,
      ],
      {},
      AbortSignal.timeout(3 * 60 * 1000)
    );

    const finished = (await fs.promises.readdir(tmpDir)).find((name) =>
      extensions.some((ext) => name === `${id}.${ext}`)
    );
    if (!finished) throw new Error(`yt-dlp produced no file for ${id}`);

    const path = `${dir}/${finished}`;
    await fs.promises.rename(`${tmpDir}/${finished}`, path);
    return path;
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  }
};

/**
 * Returns the cached file for a track, downloading it with yt-dlp when missing.
 * `extensions` lists the file types to look for, in order of preference.
 */
export const getMediaFile = async (
  dir: string,
  id: string,
  extensions: string[],
  ytDlpArgs: string[]
) => {
  try {
    const cached = await findCached(dir, id, extensions);
    if (cached) return cached;

    const key = `${dir}/${id}`;
    let pending = inFlight.get(key);

    if (!pending) {
      pending = (async () => {
        await fs.promises.mkdir(dir, { recursive: true });
        await sweepTempDirs(dir);

        // YouTube requests fail intermittently, a second attempt usually works
        try {
          return await download(dir, id, extensions, ytDlpArgs);
        } catch {
          return await download(dir, id, extensions, ytDlpArgs);
        }
      })().finally(() => inFlight.delete(key));

      inFlight.set(key, pending);
    }

    return await pending;
  } catch (err) {
    throw newInternalError(err);
  }
};
