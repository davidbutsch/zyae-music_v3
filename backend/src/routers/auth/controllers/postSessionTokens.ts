import { AppError, ErrorDetail, UnauthorizedError } from "@/types";
import { NextFunction, Request, Response } from "express";
import {
  clearSessionCookies,
  findSession,
  rotateSession,
  setSessionCookies,
} from "@/shared";

import { newInternalError } from "@/utils";

// Trades the refresh token for a new token pair (the client calls this every 5 minutes)
export const postSessionTokens = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const refreshToken = req.cookies?.rt;
    const session =
      typeof refreshToken == "string" &&
      (await findSession("refreshToken", refreshToken));

    if (!session) {
      clearSessionCookies(res);
      throw new UnauthorizedError("Session not found", [
        new ErrorDetail("Unauthorized", "Session not found"),
      ]);
    }

    const rotated = await rotateSession(session);
    setSessionCookies(res, rotated);

    res.json({ data: { session: { expiresAt: rotated.expiresAt } } });
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
