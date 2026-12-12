import {
  getSaved,
  getSavedQueryResults,
  markItemPlayed,
  saveAlbum,
  saveArtist,
  saveGenre,
  savePlaylist,
  unsaveItem,
} from "./controllers";

import { Router } from "express";
import { attachSession } from "@/shared";

const route = Router();

route.get("/", attachSession(), getSaved);
route.get("/:query", attachSession(), getSavedQueryResults);

route.delete("/:itemId", attachSession(), unsaveItem);
route.post("/:itemId/played", attachSession(), markItemPlayed);

route.post("/playlists/:playlistId", attachSession(), savePlaylist);
route.post("/albums/:albumId", attachSession(), saveAlbum);
route.post("/artists/:artistId", attachSession(), saveArtist);
route.post("/genres/:params", attachSession(), saveGenre);

export { route as savedRouter };
