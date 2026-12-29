import { execFile } from "child_process";
import config from "@/config";
import fs from "fs";

// FFMPEG_PATH is what yt-dlp's --ffmpeg-location takes: the program, or its folder
const ffmpegBinary = () => {
  const path = (config.ffmpegPath as string) || "";
  if (!path) return "ffmpeg";
  return /ffmpeg(\.exe)?$/.test(path) ? path : `${path.replace(/\/$/, "")}/ffmpeg`;
};

/** ffmpeg, for cutting clips out of files already on disk */
export const ffmpeg = {
  /**
   * Copies `seconds` from `start` of `input` (video only, no re-encoding: it starts
   * at the keyframe before `start`) to `<dir>/<id>.mp4`, written aside and moved
   * into place, so a half-written clip is never served.
   */
  cut: async (input: string, dir: string, id: string, start: number, seconds: number) => {
    await fs.promises.mkdir(dir, { recursive: true });
    const path = `${dir}/${id}.mp4`;
    const tmp = `${dir}/.tmp-${id}-${Date.now()}.mp4`;
    try {
      await new Promise<void>((resolve, reject) =>
        execFile(
          ffmpegBinary(),
          [
            "-v", "error", "-y",
            "-ss", String(start),
            "-i", input,
            "-t", String(seconds),
            "-an", "-c:v", "copy",
            "-movflags", "+faststart",
            tmp,
          ],
          { timeout: 60 * 1000 },
          (err) => (err ? reject(err) : resolve())
        )
      );
      await fs.promises.rename(tmp, path);
      return path;
    } finally {
      await fs.promises.rm(tmp, { force: true });
    }
  },
};
