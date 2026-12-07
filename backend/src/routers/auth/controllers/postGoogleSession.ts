import { AppError, ErrorDetail, UnauthorizedError } from "@/types";
import { NextFunction, Request, Response } from "express";
import { createSession, setSessionCookies, validate } from "@/shared";

import Joi from "joi";
import axios from "axios";
import { OAuth2Client } from "google-auth-library";
import { ZyaeUserModel } from "@/models";
import config from "@/config";
import { newInternalError } from "@/utils";

const googleClient = new OAuth2Client(config.googleClientId);

type GoogleUserInfo = {
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  given_name?: string;
  family_name?: string;
  picture?: string;
};

// Checks the access token from the sign-in popup was issued to this app, then reads the profile
const getGoogleProfile = async (
  accessToken: string
): Promise<GoogleUserInfo | undefined> => {
  const tokenInfo = await googleClient
    .getTokenInfo(accessToken)
    .catch(() => undefined);
  if (!tokenInfo || tokenInfo.aud !== config.googleClientId) return;

  const userInfo = await axios
    .get<GoogleUserInfo>("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    .then((response) => response.data)
    .catch(() => undefined);
  if (!userInfo || userInfo.sub !== tokenInfo.sub) return;

  return userInfo;
};

// Signs in with the access token Google's sign-in popup hands to the client
export const postGoogleSession = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    validate(
      req.body,
      "body",
      Joi.object({ accessToken: Joi.string().required() }).required()
    );

    const payload = await getGoogleProfile(req.body.accessToken);

    if (!payload?.sub || !payload.email || !payload.email_verified)
      throw new UnauthorizedError("Invalid Google credential", [
        new ErrorDetail("Unauthorized", "Invalid Google credential"),
      ]);

    const profile = {
      firstName: payload.given_name || payload.name || payload.email,
      lastName: payload.family_name,
      email: payload.email,
      thumbnail: payload.picture || "",
    };

    const zyaeUser = await ZyaeUserModel.findOneAndUpdate(
      { "auth.googleId": payload.sub },
      {
        $set: { profile },
        $setOnInsert: { auth: { provider: "google", googleId: payload.sub } },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    const session = await createSession(zyaeUser._id.toString());
    setSessionCookies(res, session);

    res.status(201).json({ data: { session: { expiresAt: session.expiresAt } } });
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
