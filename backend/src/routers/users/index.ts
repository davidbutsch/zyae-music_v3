import {
  completeOnboarding,
  getListens,
  getMe,
  getOnboardingArtists,
  getOnboardingSimilar,
  getSaveSuggestions,
  recordListen,
  removeTasteItem,
  restoreTasteItem,
} from "./controllers";

import { Router } from "express";
import { attachSession } from "@/shared/middleware";

const route = Router();

route.get("/me", attachSession(), getMe);
route.get("/me/listens", attachSession(), getListens);
route.post("/me/listens", attachSession(), recordListen);
// tracks to add to Saved Tracks
route.get("/me/save-suggestions", attachSession(), getSaveSuggestions);
// a new user's favourite artists, for their first recommendations
route.get("/me/onboarding/artists", attachSession(), getOnboardingArtists);
route.get("/me/onboarding/artists/:artistId/similar", attachSession(), getOnboardingSimilar);
route.post("/me/onboarding", attachSession(), completeOnboarding);
// tracks and artists the user took out of their recommendations
route.post("/me/taste/removed", attachSession(), removeTasteItem);
route.delete("/me/taste/removed/:id", attachSession(), restoreTasteItem);

export { route as usersRouter };
