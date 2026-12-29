import config from "@/config";
import { getMediaFile } from "./downloadMedia";
import { FAST_CLIENT } from "./youtubeClients";

/** where excerpts go: apart from the tracks, so one is never served as a whole track */
export const excerptsDir = () => `${config.mediaPath}/excerpts`;

export const EXCERPT_SECONDS = 30;

/**
 * Where a track's excerpt starts: 60 s in (past the intro), or for a short track 30% in.
 * `duration` as YouTube Music gives it ("3:20").
 */
export const excerptStart = (duration?: string) => {
  const parts = (duration || "").split(":").map(Number);
  const seconds = parts.every((n) => !isNaN(n))
    ? parts.reduce((total, n) => total * 60 + n, 0)
    : 0;
  if (!seconds) return 60;
  return Math.max(0, Math.min(60, Math.floor(seconds * 0.3)));
};

/**
 * A 30 s excerpt of a track's audio, for analysis only: yt-dlp fetches just that part
 * (~0.5 MB instead of 2–4 MB, in about the same time). The caller deletes it after.
 */
export const getAudioExcerpt = (trackId: string, duration?: string) => {
  const start = excerptStart(duration);
  return getMediaFile(
    excerptsDir(),
    trackId,
    ["m4a", "webm"],
    [
      [
        ...FAST_CLIENT,
        "-f",
        "bestaudio[ext=m4a]/bestaudio",
        "--download-sections",
        `*${start}-${start + EXCERPT_SECONDS}`,
      ],
    ]
  );
};
