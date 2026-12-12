import { AppError, AppResponse, Track, UnauthorizedError } from "@/types";
import { NextFunction, Request, Response } from "express";

import { ListenModel } from "@/models";
import { newInternalError } from "@/utils";

const HISTORY_LENGTH = 300;

/** The user's playback history: what they played, newest first. */
export const getListens = async (
  _req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const userId = res.locals.session?.userId;
    if (!userId) throw new UnauthorizedError("Not signed in");

    const listens = await ListenModel.find(
      { userId },
      { _id: 0, track: 1, at: 1 }
    )
      .sort({ at: -1 })
      .limit(HISTORY_LENGTH)
      .lean();

    const response: AppResponse<{ track: Track; at: Date }[]> = {
      data: { listens },
    };
    res.json(response);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
