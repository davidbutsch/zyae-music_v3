import express, { Express, Request, Response } from "express";
import { readFileSync } from "fs";
import path from "path";

import config from "@/config";
import { apiRouter } from "@/routers";
import { ForbiddenError } from "@/types";
import cookieParser from "cookie-parser";
import cors from "cors";
import { Logger } from "./logger";
import {
  isPreviewAgent,
  withSharePreview,
} from "@/shared/services/sharePreview";

export const expressLoader = ({ app }: { app: Express }) => {
  app.disable("x-powered-by");
  app.enable("trust proxy");
  app.use(express.json());
  app.use(cookieParser());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || config.corsWhitelist.indexOf(origin) !== -1) {
          callback(null, true);
        } else {
          callback(new ForbiddenError("Cross-Origin request blocked"), false);
        }
      },
      credentials: true,
    })
  );

  // http logger
  app.use((req, _res, next) => {
    Logger.info({
      message: `${req.method} ${req.url}`,
      url: req.url,
      headers: req.headers,
    });
    next();
  });

  app.use("/api", apiRouter);

  const clientDist = path.join(__dirname, "../../../", "/client/dist/");
  const indexFile = path.join(clientDist, "index.html");

  // serve static assets
  app.use(express.static(clientDist));

  // serve app
  app.get("*", async (req: Request, res: Response) => {
    // link previews (iMessage, ...) read the page's tags without running it: give
    // them the shared album, artist, playlist or track's cover and title
    if (isPreviewAgent(req.get("user-agent"))) {
      try {
        const html = await withSharePreview(
          readFileSync(indexFile, "utf8"),
          req.path,
          `${req.protocol}://${req.get("host")}`
        );
        return res.type("html").send(html);
      } catch (err) {
        Logger.error(err);
      }
    }
    res.sendFile(indexFile);
  });
};
