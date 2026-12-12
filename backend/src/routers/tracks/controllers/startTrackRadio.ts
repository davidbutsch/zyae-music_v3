import { AppError, AppResponse, ResponsePlaylist } from "@/types";
import { NextFunction, Request, Response } from "express";
import { startRadio, validate } from "@/shared";

import Joi from "joi";
import { JoiTrackId } from "@/schemas";
import { newInternalError } from "@/utils";

/** The track's radio, as a playlist (made for the user when signed in). */
export const startTrackRadio = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    validate(req.params, "params", Joi.object({ trackId: JoiTrackId }).required());

    const userId = res.locals.session?.userId;
    const playlist = await startRadio(
      req.params.trackId,
      userId ? String(userId) : null
    );

    const { _id, permissions, ...rest } = playlist.toObject();
    const response: AppResponse<ResponsePlaylist> = {
      data: { playlist: { ...rest, userAccess: ["view"] } },
    };
    res.json(response);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
