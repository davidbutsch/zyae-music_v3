import { NextFunction, Request, Response } from "express";

import { AppError } from "@/types";
import Joi from "joi";
import { getAudioFile, getLyrics } from "../services";
import { newInternalError } from "@/utils";
import { queueTrackAnalysis, validate } from "@/shared";

export const getTrackAudio = async (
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

    // look the lyrics up while the audio downloads, so they are ready when asked for
    // (this request also comes from the next-track prefetch)
    getLyrics(trackId).catch(() => {});

    const path = await getAudioFile(trackId);

    // the audio analysis waits for the file to have been sent, so it never slows playback
    // (a track already analyzed is skipped at once)
    res.sendFile(path, (err: any) => {
      queueTrackAnalysis(trackId, path);
      // as express does without a callback: a listener who skips ahead is no error
      if (err && err.code !== "ECONNABORTED" && err.syscall !== "write")
        next(newInternalError(err));
    });
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
