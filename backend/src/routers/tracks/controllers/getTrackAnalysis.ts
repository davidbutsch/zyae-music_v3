import { NextFunction, Request, Response } from "express";
import { isAnalysisPending, validate } from "@/shared";

import { AppError } from "@/types";
import Joi from "joi";
import { TrackAnalysisModel } from "@/models";
import { newInternalError } from "@/utils";

// What Discogs-EffNet made of the track's audio. The embedding is left out: it is
// 1280 numbers kept for later use on the server.
export const getTrackAnalysis = async (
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
    const analysis = await TrackAnalysisModel.findOne(
      { trackId },
      { _id: 0, __v: 0, embedding: 0 }
    ).lean();

    res.json({
      data: {
        analysis,
        pending: isAnalysisPending(trackId),
      },
    });
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
