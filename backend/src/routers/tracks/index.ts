import {
  getTrackAudio,
  getTrackDownload,
  getTrackInfo,
  getTrackLyrics,
  getTrackQueue,
  getTrackVideo,
  startTrackRadio,
} from "./controllers";

import { Router } from "express";
import { attachSession } from "@/shared/middleware";

const route = Router();

route.get("/:trackId/", getTrackInfo);
route.get("/:trackId/media", getTrackAudio);
route.get("/:trackId/download", getTrackDownload);
route.get("/:trackId/video", getTrackVideo);
// signed in, the queue is chosen with the user's taste
route.get(
  "/:trackId/queue",
  attachSession({ checkExists: false, checkExpired: false }),
  getTrackQueue
);
route.get("/:trackId/lyrics", getTrackLyrics);
// the track's radio as a playlist, made for the user when signed in
route.post(
  "/:trackId/radio",
  attachSession({ checkExists: false, checkExpired: false }),
  startTrackRadio
);

export { route as tracksRouter };
