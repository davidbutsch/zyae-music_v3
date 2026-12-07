import { AppError, Session } from "@/types";
import { SchemaFieldTypes } from "redis";
import { CookieOptions, Response } from "express";
import { randomBytes, randomUUID } from "crypto";

import { redis } from "@/loaders";
import { newInternalError } from "@/utils";

// Lightweight stand-in for the retired zyae auth service.
// Sessions are RedisJSON documents at session:<id>, found through the idx:session search index.

const ACCESS_TOKEN_TTL_MS = 1000 * 60 * 15; // client refreshes every 5 minutes
const REFRESH_TOKEN_TTL_S = 60 * 60 * 24 * 30;
const SESSION_INDEX = "idx:session";
const TOKEN_PATTERN = /^[a-f0-9]{64}$/;

const newToken = () => randomBytes(32).toString("hex");
const sessionKey = (id: string) => `session:${id}`;

let sessionIndex: Promise<void> | undefined;

// created on first use, which avoids a circular import with the redis loader
const ensureSessionIndex = () =>
  (sessionIndex ??= createSessionIndex().catch((err) => {
    sessionIndex = undefined;
    throw err;
  }));

const createSessionIndex = async () => {
  try {
    await redis.ft.create(
      SESSION_INDEX,
      {
        "$.accessToken": { type: SchemaFieldTypes.TAG, AS: "accessToken" },
        "$.refreshToken": { type: SchemaFieldTypes.TAG, AS: "refreshToken" },
        "$.userId": { type: SchemaFieldTypes.TAG, AS: "userId" },
      },
      { ON: "JSON", PREFIX: "session:" }
    );
  } catch (err: any) {
    if (!String(err?.message).includes("Index already exists")) throw err;
  }
};

export const findSession = async (
  tokenType: "accessToken" | "refreshToken",
  token: string
): Promise<Session | void> => {
  try {
    // tokens are hex, so nothing in them can alter the query
    if (!TOKEN_PATTERN.test(token)) return;
    await ensureSessionIndex();

    const result = await redis.ft.search(
      SESSION_INDEX,
      `@${tokenType}:{${token}}`
    );
    const value: any = result.documents[0]?.value;
    if (!value) return;

    return typeof value["$"] === "string" ? JSON.parse(value["$"]) : value;
  } catch (err) {
    if (err instanceof AppError) throw err;
    else throw newInternalError(err);
  }
};

const saveSession = async (session: Session) => {
  await ensureSessionIndex();
  const key = sessionKey(session.id);
  await redis.json.set(key, "$", {
    ...session,
    expiresAt: new Date(session.expiresAt).toISOString(),
    updatedAt: new Date(session.updatedAt).toISOString(),
  });
  await redis.expire(key, REFRESH_TOKEN_TTL_S);
};

export const createSession = async (userId: string): Promise<Session> => {
  try {
    const now = Date.now();
    const session: Session = {
      id: randomUUID(),
      userId,
      accessToken: newToken(),
      refreshToken: newToken(),
      expiresAt: new Date(now + ACCESS_TOKEN_TTL_MS),
      updatedAt: new Date(now),
    };

    await saveSession(session);

    return session;
  } catch (err) {
    if (err instanceof AppError) throw err;
    else throw newInternalError(err);
  }
};

// issues fresh tokens for an existing session and extends its lifetime
export const rotateSession = async (session: Session): Promise<Session> => {
  try {
    const now = Date.now();
    const rotated: Session = {
      ...session,
      accessToken: newToken(),
      refreshToken: newToken(),
      expiresAt: new Date(now + ACCESS_TOKEN_TTL_MS),
      updatedAt: new Date(now),
    };

    await saveSession(rotated);

    return rotated;
  } catch (err) {
    if (err instanceof AppError) throw err;
    else throw newInternalError(err);
  }
};

export const removeSession = async (id: string) => {
  try {
    await redis.del(sessionKey(id));
  } catch (err) {
    if (err instanceof AppError) throw err;
    else throw newInternalError(err);
  }
};

const cookieOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
  maxAge: REFRESH_TOKEN_TTL_S * 1000,
});

export const setSessionCookies = (res: Response, session: Session) => {
  res.cookie("at", session.accessToken, cookieOptions());
  res.cookie("rt", session.refreshToken, cookieOptions());
};

export const clearSessionCookies = (res: Response) => {
  const { maxAge, ...options } = cookieOptions();
  res.clearCookie("at", options);
  res.clearCookie("rt", options);
};
