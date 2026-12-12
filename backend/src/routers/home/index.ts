import { Router } from "express";
import { attachSession } from "@/shared/middleware";
import { getHomeFeed } from "./controllers";

const route = Router();

route.get("/feed", attachSession(), getHomeFeed);

export { route as homeRouter };
