import { NextFunction, Request, Response } from "express";

import { AppError } from "@/types";
import Joi from "joi";
import { getVideoFile } from "../services";
import { newInternalError } from "@/utils";
import { validate } from "@/shared";

export const getTrackVideo = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    validate(
      req.params,
      "params",
      Joi.object({
        trackId: Joi.string().length(11).required(),
      }).required()
    );

    const trackId = req.params.trackId;
    const path = await getVideoFile(trackId);

    // A video's file never changes, so the browser may keep it for a day instead of
    // asking again each time it is played (or replayed, or preloaded then played).
    res.sendFile(path, { maxAge: "1d" }, (err: any) => {
      // as express does without a callback: skipping ahead aborts range requests
      if (err && err.code !== "ECONNABORTED" && err.syscall !== "write")
        next(newInternalError(err));
    });
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
