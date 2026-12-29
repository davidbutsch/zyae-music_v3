import { AppError, UnauthorizedError } from "@/types";
import { NextFunction, Request, Response } from "express";
import { removeFromTaste, restoreToTaste, validate } from "@/shared";

import Joi from "joi";
import { newInternalError } from "@/utils";

const JoiTasteItemId = Joi.string().min(11).max(24).required();

/** Takes a track or an artist out of the user's taste (their recommendations). */
export const removeTasteItem = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const userId = res.locals.session?.userId;
    if (!userId) throw new UnauthorizedError("Not signed in");

    validate(
      req.body,
      "body",
      Joi.object({
        type: Joi.string().valid("track", "artist").required(),
        id: JoiTasteItemId,
        name: Joi.string().max(300).allow("").required(),
      }).required()
    );

    const { type, id, name } = req.body;
    await removeFromTaste(userId, { type, id, name });
    res.sendStatus(204);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};

/** Puts one back (the undo). */
export const restoreTasteItem = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const userId = res.locals.session?.userId;
    if (!userId) throw new UnauthorizedError("Not signed in");
    validate(req.params, "params", Joi.object({ id: JoiTasteItemId }).required());

    await restoreToTaste(userId, req.params.id);
    res.sendStatus(204);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
