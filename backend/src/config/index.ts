import dotenv from "dotenv";

process.title = "zyae-music_v3";
process.env.NODE_ENV = process.env.NODE_ENV || "development";
Error.stackTraceLimit = process.env.NODE_ENV === "production" ? -1 : 10;

dotenv.config();

if (
  !process.env.PORT ||
  !process.env.MONGODB_URI ||
  !process.env.GOOGLEAPIS_KEY ||
  !process.env.GOOGLE_CLIENT_ID ||
  !process.env.YT_DLP_PATH ||
  !process.env.FFMPEG_PATH ||
  !process.env.MEDIA_PATH
) {
  throw new Error(".env file missing data");
}

export default {
  port: parseInt(process.env.PORT, 10),
  mongodbUrl: process.env.MONGODB_URI,
  googleApisKey: process.env.GOOGLEAPIS_KEY,
  googleClientId: process.env.GOOGLE_CLIENT_ID,
  logs: {
    level: process.env.LOG_LEVEL || "silly",
  },
  corsWhitelist: [
    "https://music.zyae.net",
    "https://localhost:3000",
    "http://localhost:8000",
  ],
  ytDlpPath: process.env.YT_DLP_PATH,
  ffmpegPath: process.env.FFMPEG_PATH,
  mediaPath: process.env.MEDIA_PATH,
  // Downloaded music videos (~20 MB each) are a cache: one that is gone downloads again
  // in a few seconds. Unused ones are deleted (see pruneVideoCache).
  videoCache: {
    /** a video nobody played for this long is deleted */
    maxAgeDays: Number(process.env.VIDEO_CACHE_MAX_AGE_DAYS) || 14,
    /** past this size, the least recently played videos go first */
    maxBytes: (Number(process.env.VIDEO_CACHE_MAX_GB) || 5) * 1024 ** 3,
  },
  // Discogs-EffNet and its mood head (.onnx and .json), downloaded into the image (see the Dockerfile)
  audioModelsPath: process.env.AUDIO_MODELS_PATH || "/opt/models/discogs-effnet",
  // U^2-Net small, finding the person in a photo (daily moods' covers; see the Dockerfile)
  subjectModelPath: process.env.SUBJECT_MODEL_PATH || "/opt/models/u2net/u2netp.onnx",
};
