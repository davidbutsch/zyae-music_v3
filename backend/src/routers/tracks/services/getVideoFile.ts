import config from "@/config";
import { getMediaFile } from "./downloadMedia";
import { DEFAULT_CLIENTS, FAST_CLIENT, FAST_CLIENT_HLS } from "./youtubeClients";

const H264_720 = "bestvideo[height<=720][ext=mp4][vcodec^=avc]";

// Video only, H.264 so every browser can play it. The sound comes from the audio file.
export const getVideoFile = (trackId: string) =>
  getMediaFile(`${config.mediaPath}/videos`, trackId, ["mp4"], [
    [...FAST_CLIENT, "-f", `${H264_720}/bestvideo[height<=720][ext=mp4]`],
    // the same video over HLS: a few seconds slower, but its URLs are not refused
    [
      ...FAST_CLIENT_HLS,
      "-f",
      `${H264_720}[protocol=m3u8_native]/${H264_720}/bestvideo[height<=720][ext=mp4]`,
    ],
    [...DEFAULT_CLIENTS, "-f", `${H264_720}/bestvideo[height<=720][ext=mp4]`],
  ]);
