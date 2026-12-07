import {
  deleteSession,
  postGoogleSession,
  postSessionClient,
  postSessionTokens,
} from "./controllers";

import { Router } from "express";

const route = Router();

route.post("/google", postGoogleSession);
route.post("/sessions/tokens", postSessionTokens);
route.post("/sessions/clients", postSessionClient);
route.delete("/sessions", deleteSession);

export { route as authRouter };
