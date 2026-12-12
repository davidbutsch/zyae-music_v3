import { AppError, AppResponse, NotFoundError } from "@/types";
import { NextFunction, Request, Response } from "express";
import { pickMood as pick, validate } from "@/shared";

import Joi from "joi";
import { JoiReqString } from "@/schemas";
import { newInternalError } from "@/utils";

/** Follows a mood (its mixes are made in the background), or stops following it. */
export const pickMood = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    validate(req.params, "params", Joi.object({ params: JoiReqString }).required());
    validate(
      req.body,
      "body",
      Joi.object({ picked: Joi.boolean().required() }).required()
    );

    const page = await pick(
      String(res.locals.session?.userId),
      req.params.params,
      req.body.picked
    );
    if (!page) throw new NotFoundError("Mood not found");

    const response: AppResponse<{ params: string; picked: boolean }> = {
      data: { mood: { params: page.params, picked: req.body.picked } },
    };
    res.json(response);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
