import { NextFunction, Request, Response } from "express";

import { AppError } from "@/types";
import Joi from "joi";
import { TrackAnalysisModel } from "@/models";
import { newInternalError } from "@/utils";
import { strongMoods, strongStyles, validate } from "@/shared";

// The genres and moods heard in many tracks at once (the liked tracks' filter): each
// analyzed track's generic genre, and the styles and moods scoring over their thresholds
// (none, for a track with no strong one). Tracks not analyzed yet are left out.
export const getTracksGenres = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    validate(
      req.body,
      "body",
      Joi.object({
        trackIds: Joi.array()
          .items(Joi.string().length(11))
          .max(5000)
          .required(),
      }).required()
    );

    const analyses = await TrackAnalysisModel.find(
      { trackId: { $in: req.body.trackIds }, state: "done" },
      {
        _id: 0,
        trackId: 1,
        genre: 1,
        "topStyles.genre": 1,
        "topStyles.style": 1,
        "topStyles.score": 1,
        "topMoods.mood": 1,
        "topMoods.score": 1,
      }
    ).lean();

    res.json({
      data: {
        genres: Object.fromEntries(
          analyses.map((a) => [
            a.trackId,
            {
              genre: a.genre,
              styles: strongStyles(a.topStyles).map(({ genre, style }) => ({
                genre,
                style,
              })),
              moods: strongMoods(a.topMoods).map((m) => m.mood),
            },
          ])
        ),
      },
    });
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
