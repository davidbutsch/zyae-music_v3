import { getGenre, getGenreDiscover, getGenres, getLikedGenres } from "./controllers";

import { Router } from "express";
import { attachSession } from "@/shared/middleware";

const route = Router();

route.get(
  "/",
  attachSession({ checkExists: false, checkExpired: false }),
  getGenres
);

// before /:params
route.get("/liked", attachSession(), getLikedGenres);

route.get(
  "/:params/discover",
  attachSession({ checkExists: false, checkExpired: false }),
  getGenreDiscover
);

route.get(
  "/:params",
  attachSession({ checkExists: false, checkExpired: false }),
  getGenre
);

export { route as genresRouter };
