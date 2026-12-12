import { AppError, AppResponse, HomeFeed, UnauthorizedError } from "@/types";
import { NextFunction, Request, Response } from "express";

import { buildHomeFeed } from "@/shared";
import { newInternalError } from "@/utils";

export const getHomeFeed = async (
  _req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const userId = res.locals.session?.userId;
    if (!userId) throw new UnauthorizedError("Not signed in");

    const response: AppResponse<HomeFeed> = {
      data: { feed: await buildHomeFeed(userId) },
    };

    res.json(response);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
