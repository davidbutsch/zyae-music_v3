import { AppError, AppResponse } from "@/types";
import { LikedGenre, likedGenres } from "@/shared";
import { NextFunction, Request, Response } from "express";

import { TasteProfileModel } from "@/models";
import { newInternalError } from "@/utils";

/** The genres the user likes: saved ones first, then the ones they listen to. */
export const getLikedGenres = async (
  _req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const userId = res.locals.session?.userId;
    const profile = await TasteProfileModel.findOne({ userId })
      .select({ genres: 1 })
      .lean();

    const response: AppResponse<LikedGenre[]> = {
      data: { genres: await likedGenres(userId, profile) },
    };
    res.json(response);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
