import { AppError, NotFoundError } from "@/types";
import { NextFunction, Request, Response } from "express";

import Joi from "joi";
import { JoiReqString } from "@/schemas";
import { UserModel } from "@/models";
import { newInternalError } from "@/utils";
import { validate } from "@/shared";

/**
 * Records that the user played one of their saved items (for sorting by recently
 * played). Playing something that is not saved changes nothing.
 */
export const markItemPlayed = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    validate(
      req.params,
      "params",
      Joi.object({
        itemId: JoiReqString,
      }).required()
    );

    const userId = res.locals.session?.userId;
    if (!userId) throw new NotFoundError("User not found");

    await UserModel.updateOne(
      { _id: userId, "saved.id": req.params.itemId },
      { $set: { "saved.$.lastPlayedAt": new Date() } }
    );

    res.sendStatus(204);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
