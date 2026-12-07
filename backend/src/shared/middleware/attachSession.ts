import {
  AppError,
  CookieTokens,
  ErrorDetail,
  UnauthorizedError,
} from "@/types";
import { NextFunction, Request, Response } from "express";

import { ZyaeUserModel } from "@/models";
import { newInternalError } from "@/utils";
import { findSession, validateSessionTokens } from "../services";

export const attachSession =
  (
    flags: { checkExists: boolean; checkExpired: boolean } = {
      checkExists: true,
      checkExpired: true,
    }
  ) =>
  async (req: Request, res: Response, next: NextFunction) => {
    // Restored from the original (commented-out) implementation. Sessions now come from
    // the built-in session store and users from the local ZyaeUser collection instead of
    // the retired zyae auth service and its separate `zyaeauth` database.
    try {
      if (flags.checkExists) validateSessionTokens(req.cookies);
      const tokens: CookieTokens = req.cookies;
      if (!tokens.at) return next();

      const session = await findSession("accessToken", tokens.at);
      if (!session) {
        if (flags.checkExists)
          throw new UnauthorizedError("Session not found", [
            new ErrorDetail("Unauthorized", "Session not found"),
          ]);
        return next();
      }

      if (flags.checkExpired && new Date() > new Date(session.expiresAt))
        throw new UnauthorizedError("Session access expired", [
          new ErrorDetail("Unauthorized", "Session access expired"),
        ]);

      res.locals.session = session as any;
      res.locals.user = (await ZyaeUserModel.findById(session.userId))!;
      next();
    } catch (err) {
      if (err instanceof AppError) next(err);
      else next(newInternalError(err));
    }
  };
