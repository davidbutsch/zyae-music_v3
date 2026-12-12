import { AppError, AppResponse } from "@/types";
import { MoodPageModel, TasteProfileModel } from "@/models";
import { NextFunction, Request, Response } from "express";

import { followedMoods } from "@/shared";
import { newInternalError } from "@/utils";

export type MoodListItem = {
  params: string;
  title: string;
  /** followed for the user (a favourite, or picked): on the explore page */
  followed: boolean;
  /** its mixes are being made */
  building: boolean;
};

/** Every mood, in YouTube Music's order, and which the user follows. */
export const getMoods = async (
  _req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const [pages, profile] = await Promise.all([
      MoodPageModel.find().sort({ position: 1 }).select({ title: 1, params: 1 }).lean(),
      TasteProfileModel.findOne({ userId: res.locals.session?.userId })
        .select({ moods: 1, moodChoices: 1 })
        .lean(),
    ]);
    const followed = followedMoods(profile);

    const moods = pages.map((page): MoodListItem => {
      const slot = followed.find((slot) => slot.params == page.params);
      return {
        params: page.params,
        title: page.title,
        followed: !!slot,
        building: !!slot && (!!slot.building || !slot.mixes.length),
      };
    });

    const response: AppResponse<MoodListItem[]> = { data: { moods } };
    res.json(response);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
