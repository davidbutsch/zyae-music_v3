import { getMoodMixes, getMoods, pickMood, postMood } from "./controllers";

import { Router } from "express";
import { attachSession } from "@/shared/middleware";

const route = Router();

// route.get(
//   "/",
//   attachSession({ checkExists: false, checkExpired: false }),
//   getGenres
// );

route.post(
  "/",
  attachSession({ checkExists: false, checkExpired: false }),
  postMood
);

// YouTube Music's moods, and the user's mixes of them
route.get("/youtube", attachSession(), getMoods);
route.put("/youtube/:params", attachSession(), pickMood);
route.get("/youtube/:params", attachSession(), getMoodMixes);

export { route as moodsRouter };
