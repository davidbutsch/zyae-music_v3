import config from "@/config";
import { findCached, getMediaFile } from "./downloadMedia";
import { DEFAULT_CLIENTS, FAST_CLIENT } from "./youtubeClients";

// Some videos have no audio-only stream (YouTube serves them only with the video):
// then the smallest video with sound is taken and its audio pulled out into an m4a.
// ffmpeg only copies the AAC stream; a normal audio download is left as it is
// ("already in target format").
const FORMAT = [
  "-f",
  "bestaudio[ext=m4a]/bestaudio/best[acodec!=none][height<=480]/best[acodec!=none]",
  "-x",
  "--audio-format",
  "m4a",
];

// The stream is saved as-is (AAC in an m4a, ~128 kbps) instead of being re-encoded to
// mp3: no quality loss, no ffmpeg pass, and the file only ever appears fully written.
// Older downloads were mp3, so those are still found.
const EXTENSIONS = ["m4a", "webm", "mp3"];

/** The track's audio if it is on disk already, else null: never downloads. */
export const findAudioFile = (trackId: string) =>
  findCached(config.mediaPath as string, trackId, EXTENSIONS);

export const getAudioFile = (trackId: string) =>
  getMediaFile(
    config.mediaPath as string,
    trackId,
    EXTENSIONS,
    [
      [...FAST_CLIENT, ...FORMAT],
      // a refused (403) stream URL is usually fine on a fresh extraction
      [...FAST_CLIENT, ...FORMAT],
      [...DEFAULT_CLIENTS, ...FORMAT],
    ]
  );
