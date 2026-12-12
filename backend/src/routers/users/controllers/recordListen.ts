import { AppError, Track, UnauthorizedError } from "@/types";
import { LISTENS_PER_REBUILD, rebuildRecommendations, validate } from "@/shared";
import { ListenModel, TasteProfileModel } from "@/models";
import { NextFunction, Request, Response } from "express";

import Joi from "joi";
import { newInternalError } from "@/utils";

const JoiTrack = Joi.object({
  id: Joi.string().length(11).required(),
  title: Joi.string().required(),
  thumbnails: Joi.array()
    .items(
      Joi.object({
        url: Joi.string().required(),
        width: Joi.number().required(),
        height: Joi.number().required(),
      }).unknown()
    )
    .min(1)
    .required(),
  duration: Joi.string().allow("", null),
  artists: Joi.array()
    .items(
      Joi.object({
        name: Joi.string().required(),
        id: Joi.string().allow(null, ""),
      }).unknown()
    )
    .min(1)
    .required(),
  album: Joi.object({
    id: Joi.string().required(),
    title: Joi.string().required(),
  })
    .unknown()
    .allow(null),
  isExplicit: Joi.boolean().allow(null),
}).unknown();

/**
 * Records one track the user played (sent by the player when it moves on), and
 * rebuilds their recommendations once enough has been played since the last time.
 */
export const recordListen = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    validate(
      req.body,
      "body",
      Joi.object({
        track: JoiTrack.required(),
        listenedSeconds: Joi.number().min(0).max(86400).required(),
        durationSeconds: Joi.number().min(0).max(86400).required(),
        ended: Joi.boolean().required(),
        source: Joi.object({
          id: Joi.string().allow(""),
          type: Joi.string().allow(""),
        }).unknown(),
      }).required()
    );

    const userId = res.locals.session?.userId;
    if (!userId) throw new UnauthorizedError("Not signed in");

    const { track, listenedSeconds, durationSeconds, ended, source } = req.body;

    // only what the recommendations use (the client's copy carries colours and more)
    const listenedTrack: Track = {
      id: track.id,
      title: track.title,
      thumbnails: track.thumbnails.map((thumbnail: any) => ({
        url: thumbnail.url,
        width: thumbnail.width,
        height: thumbnail.height,
      })),
      duration: track.duration || undefined,
      artists: track.artists.map((artist: any) => ({
        name: artist.name,
        id: artist.id || null,
      })),
      album: track.album
        ? { id: track.album.id, title: track.album.title }
        : undefined,
      isExplicit: track.isExplicit ?? undefined,
    };

    await ListenModel.create({
      userId,
      track: listenedTrack,
      listenedSeconds,
      durationSeconds,
      ended,
      source: source && { id: source.id, type: source.type },
      at: new Date(),
    });

    const profile = await TasteProfileModel.findOneAndUpdate(
      { userId },
      { $inc: { listensSinceBuild: 1 } },
      { new: true, projection: { listensSinceBuild: 1 } }
    ).lean();
    if (!profile || profile.listensSinceBuild >= LISTENS_PER_REBUILD)
      rebuildRecommendations(userId);

    res.sendStatus(204);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
