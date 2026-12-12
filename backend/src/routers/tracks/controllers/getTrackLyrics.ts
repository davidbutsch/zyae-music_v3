import { NextFunction, Request, Response } from "express";

import { AppError } from "@/types";
import Joi from "joi";
import { getLyrics } from "../services";
import { newInternalError } from "@/utils";
import { validate } from "@/shared";

// Waits for the lookup (usually already started when the audio was requested) and
// answers with state synced | plain | none | error.
export const getTrackLyrics = async (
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

    const lyrics = await getLyrics(req.params.trackId);

    res.json({ data: { lyrics } });
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
