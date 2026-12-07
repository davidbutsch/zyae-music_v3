import config from "@/config";
import { getMediaFile } from "./downloadMedia";

// The stream is saved as-is (AAC in an m4a, ~128 kbps) instead of being re-encoded to
// mp3: no quality loss, no ffmpeg pass, and the file only ever appears fully written.
// Older downloads were mp3, so those are still found.
export const getAudioFile = (trackId: string) =>
  getMediaFile(
    config.mediaPath as string,
    trackId,
    ["m4a", "webm", "mp3"],
    ["-f", "bestaudio[ext=m4a]/bestaudio"]
  );
