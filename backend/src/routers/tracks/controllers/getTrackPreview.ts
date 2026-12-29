import { NextFunction, Request, Response } from "express";

import { AppError } from "@/types";
import Joi from "joi";
import { getVideoPreview } from "../services";
import { newInternalError } from "@/utils";
import { validate } from "@/shared";

/**
 * A short, silent clip of a music video (see getVideoPreview), for its card's hover
 * preview. `duration` ("3:20") places it past the intro.
 */
export const getTrackPreview = async (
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
    validate(
      req.query,
      "query",
      Joi.object({
        duration: Joi.string().pattern(/^\d{1,2}(:\d{1,2}){0,2}$/),
      })
    );

    const path = await getVideoPreview(
      req.params.trackId,
      req.query.duration as string | undefined
    );

    // never changes: kept by the browser for a week, so prefetched ones play at once
    res.sendFile(path, { maxAge: "7d" }, (err: any) => {
      if (err && err.code !== "ECONNABORTED" && err.syscall !== "write")
        next(newInternalError(err));
    });
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
