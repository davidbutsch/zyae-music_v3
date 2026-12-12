import { AppError, AppResponse, GenericCard } from "@/types";
import { GenreModel, TasteProfileModel } from "@/models";
import { NextFunction, Request, Response } from "express";
import { discoverCards, validate } from "@/shared";

import Joi from "joi";
import { JoiGenreId } from "@/schemas";
import { newInternalError } from "@/utils";

/**
 * The genre's Discover section for the user, as on their home page: null when they
 * are not signed in or it was not made for them (they do not like the genre).
 */
export const getGenreDiscover = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    validate(req.params, "params", Joi.object({ params: JoiGenreId }).required());

    const userId = res.locals.session?.userId;
    const [genre, profile] = await Promise.all([
      GenreModel.findOne({ params: req.params.params }).select({ title: 1 }).lean(),
      userId
        ? TasteProfileModel.findOne({ userId }).select({ discover: 1 }).lean()
        : null,
    ]);
    const set = genre && profile?.discover?.find((set) => set.genre == genre.title);
    const items = set ? await discoverCards(set) : [];

    const response: AppResponse<{ title: string; items: GenericCard[] } | null> = {
      data: {
        discover: items.length ? { title: `Discover ${genre!.title}`, items } : null,
      },
    };
    res.json(response);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
