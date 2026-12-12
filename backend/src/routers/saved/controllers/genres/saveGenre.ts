import { AppError, AppResponse, GenericCard, NotFoundError } from "@/types";
import { GenreModel, UserModel } from "@/models";
import { NextFunction, Request, Response } from "express";
import { rebuildRecommendations, validate } from "@/shared";
import { saveItem, savedList } from "../saveItem";

import Joi from "joi";
import { JoiGenreId } from "@/schemas";
import { newInternalError } from "@/utils";

/**
 * Saves a genre: it is then one the user likes, whether they listen to it or not
 * (it gets a genre mix and a Discover section, made in the background).
 */
export const saveGenre = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    validate(
      req.params,
      "params",
      Joi.object({
        params: JoiGenreId,
      }).required()
    );

    const user = await UserModel.findById(res.locals.session?.userId).lean();
    if (!user) throw new NotFoundError("User not found");

    const genre = await GenreModel.findOne({ params: req.params.params })
      .select({ title: 1, params: 1, thumbnails: 1 })
      .lean();
    if (!genre) throw new NotFoundError("Genre not found");

    const saved = await saveItem(String(user._id), {
      id: genre.params,
      // the small picture first, as the genre cards show it
      thumbnails: genre.thumbnails,
      type: "genre",
      title: genre.title,
      sub: "Genre",
    });
    rebuildRecommendations(user._id);

    const response: AppResponse<GenericCard[]> = { data: { saved } };
    res.json(response);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
