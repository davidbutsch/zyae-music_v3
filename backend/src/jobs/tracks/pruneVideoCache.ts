import { Logger } from "@/loaders";
import config from "@/config";
import fs from "fs";

const DAY = 24 * 60 * 60 * 1000;
// never deleted, even over the size cap: it may be playing right now (a browser asks
// for a video in many range requests, and a missing file would be downloaded again)
const KEEP_RECENT = DAY;
// a download's temp dir older than this was left by a killed process
const STALE_TEMP = 60 * 60 * 1000;

/**
 * Deletes the music videos nobody has played for a while, then the least recently
 * played ones while the cache is over its size cap. When a video was last used is in
 * its access time (set by getMediaFile on every request). A deleted video is simply
 * downloaded again the next time it plays.
 */
export const pruneVideoCache = async () => {
  const { maxAgeDays, maxBytes } = config.videoCache;
  await pruneDir(`${config.mediaPath}/videos`, "Video cache", "videos", maxAgeDays, maxBytes);
  // the cards' hover previews (a few hundred KB each)
  await pruneDir(`${config.mediaPath}/previews`, "Preview cache", "previews", maxAgeDays, 1024 ** 3);
};

const pruneDir = async (
  dir: string,
  label: string,
  what: string,
  maxAgeDays: number,
  maxBytes: number
) => {
  const now = Date.now();

  try {
    const names = await fs.promises.readdir(dir).catch(() => [] as string[]);
    const files: { path: string; size: number; used: number }[] = [];

    for (const name of names) {
      const path = `${dir}/${name}`;
      const stat = await fs.promises.stat(path).catch(() => null);
      if (!stat) continue;

      if (name.startsWith(".tmp-")) {
        if (now - stat.mtimeMs > STALE_TEMP)
          await fs.promises.rm(path, { recursive: true, force: true });
        continue;
      }
      if (stat.isFile())
        files.push({
          path,
          size: stat.size,
          used: Math.max(stat.atimeMs, stat.mtimeMs),
        });
    }

    // least recently used first
    files.sort((a, b) => a.used - b.used);
    let total = files.reduce((sum, file) => sum + file.size, 0);
    const before = total;
    let deleted = 0;

    for (const file of files) {
      const idle = now - file.used;
      if (idle < KEEP_RECENT) break;
      if (idle < maxAgeDays * DAY && total <= maxBytes) break;

      await fs.promises.rm(file.path, { force: true });
      total -= file.size;
      deleted++;
    }

    const mb = (bytes: number) => `${(bytes / 1024 ** 2).toFixed(0)} MB`;
    Logger.info(
      `${label}: deleted ${deleted} of ${files.length} ${what}, ${mb(before)} -> ${mb(total)}`
    );
  } catch (err) {
    Logger.error(`${label} cleanup failed: ${err}`);
  }
};
