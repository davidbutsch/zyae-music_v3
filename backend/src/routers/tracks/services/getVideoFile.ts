import config from "@/config";
import { getMediaFile } from "./downloadMedia";

// Video only, H.264 so every browser can play it. The sound comes from the audio file.
export const getVideoFile = (trackId: string) =>
  getMediaFile(`${config.mediaPath}/videos`, trackId, ["mp4"], [
    "-f",
    "bestvideo[height<=720][ext=mp4][vcodec^=avc]/bestvideo[height<=720][ext=mp4]",
  ]);
