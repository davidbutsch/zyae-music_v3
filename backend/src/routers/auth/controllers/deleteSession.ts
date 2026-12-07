import { NextFunction, Request, Response } from "express";
import { clearSessionCookies, findSession, removeSession } from "@/shared";

import { AppError } from "@/types";
import { newInternalError } from "@/utils";

// Signs out: the session is looked up by refresh token so an expired access token still works
export const deleteSession = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const refreshToken = req.cookies?.rt;
    const session =
      typeof refreshToken == "string" &&
      (await findSession("refreshToken", refreshToken));

    if (session) await removeSession(session.id);
    clearSessionCookies(res);

    res.status(204).end();
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
