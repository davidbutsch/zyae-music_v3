import {
  getTrackAnalysis,
  getTrackAudio,
  getTrackDownload,
  getTrackInfo,
  getTrackLyrics,
  getTrackPreview,
  getTrackQueue,
  getTrackVideo,
  getTracksGenres,
  startTrackRadio,
} from "./controllers";

import { Router } from "express";
import { attachSession } from "@/shared/middleware";

const route = Router();

// the analyzed genres of a list of tracks (the liked tracks' filter)
route.post("/genres", getTracksGenres);
route.get("/:trackId/", getTrackInfo);
route.get("/:trackId/media", getTrackAudio);
route.get("/:trackId/download", getTrackDownload);
route.get("/:trackId/video", getTrackVideo);
// a few silent seconds of a music video, for its card's hover preview
route.get("/:trackId/preview", getTrackPreview);
// signed in, the queue is chosen with the user's taste
route.get(
  "/:trackId/queue",
  attachSession({ checkExists: false, checkExpired: false }),
  getTrackQueue
);
route.get("/:trackId/lyrics", getTrackLyrics);
// the genres heard in the audio, once analyzed after its first download
route.get("/:trackId/analysis", getTrackAnalysis);
// the track's radio as a playlist, made for the user when signed in
route.post(
  "/:trackId/radio",
  attachSession({ checkExists: false, checkExpired: false }),
  startTrackRadio
);

export { route as tracksRouter };
