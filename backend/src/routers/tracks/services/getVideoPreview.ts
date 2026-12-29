import config from "@/config";
import { ffmpeg } from "./ffmpegCut";
import { excerptStart } from "./getAudioExcerpt";
import { findCached, getMediaFile } from "./downloadMedia";
import { FAST_CLIENT } from "./youtubeClients";

/** where previews go: apart from the videos, so one is never served as a whole video */
export const previewsDir = () => `${config.mediaPath}/previews`;

/** how long a preview is */
export const PREVIEW_SECONDS = 8;

// small and silent: shown muted in a card, a few hundred KB
const FORMAT =
  "bestvideo[height<=360][ext=mp4][vcodec^=avc]/bestvideo[height<=480][ext=mp4][vcodec^=avc]/bestvideo[height<=480][ext=mp4]";

// Made one or two at a time: a page of video cards asks for several at once, and each
// is a YouTube lookup (several seconds on the Pi).
const MAX_AT_ONCE = 2;
let running = 0;
const waiting: (() => void)[] = [];
const turn = async () => {
  if (running >= MAX_AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  running++;
};
const done = () => {
  running--;
  waiting.shift()?.();
};

/**
 * A short, silent clip of a music video for its card's hover preview, from past its
 * intro (see excerptStart). Cut from the whole video when that is on disk already (no
 * network); else yt-dlp fetches only that part.
 */
export const getVideoPreview = async (trackId: string, duration?: string) => {
  const dir = previewsDir();
  const cached = await findCached(dir, trackId, ["mp4"]);
  if (cached) return cached;

  const start = excerptStart(duration);
  await turn();
  try {
    const video = await findCached(`${config.mediaPath}/videos`, trackId, ["mp4"]);
    if (video) return await ffmpeg.cut(video, dir, trackId, start, PREVIEW_SECONDS);
    return await getMediaFile(dir, trackId, ["mp4"], [
      [
        ...FAST_CLIENT,
        "-f",
        FORMAT,
        "--download-sections",
        `*${start}-${start + PREVIEW_SECONDS}`,
        // its index first, so it starts playing before it has all arrived
        "--downloader-args",
        "ffmpeg_o:-movflags +faststart",
      ],
    ]);
  } finally {
    done();
  }
};
