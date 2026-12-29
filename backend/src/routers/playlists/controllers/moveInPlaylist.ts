import {
  AppError,
  AppResponse,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  Playlist,
} from "@/types";
import { JoiTrackId, JoiZyaePlaylist } from "@/schemas";
import { NextFunction, Request, Response } from "express";
import { getUserAccess, updateTracksCover, validate } from "@/shared";

import Joi from "joi";
import { PlaylistModel } from "@/models";
import { newInternalError } from "@/utils";

/**
 * Moves a track of the playlist to another place: the one at `from` (which must be
 * `trackId`, so a list that changed meanwhile is not reordered wrongly) to `to`.
 */
export const moveInPlaylist = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    validate(
      req.params,
      "params",
      Joi.object({ playlistId: JoiZyaePlaylist }).required()
    );
    validate(
      req.body,
      "body",
      Joi.object({
        trackId: JoiTrackId,
        from: Joi.number().integer().min(0).required(),
        to: Joi.number().integer().min(0).required(),
      }).required()
    );

    const playlist = await PlaylistModel.findById(req.params.playlistId);
    if (!playlist) throw new NotFoundError("Playlist not found");

    const userId = res.locals.session?.userId;
    if (!getUserAccess(playlist, userId).includes("edit:tracks"))
      throw new ForbiddenError("You can't edit this playlist");

    const { trackId, from, to } = req.body as {
      trackId: string;
      from: number;
      to: number;
    };
    const tracks = [...playlist.tracks];
    if (tracks[from]?.id != trackId || to >= tracks.length)
      throw new ConflictError("The playlist changed: reload it");

    const [track] = tracks.splice(from, 1);
    tracks.splice(to, 0, track);
    playlist.tracks = tracks;
    // the cover is drawn from the first tracks
    await updateTracksCover(playlist);
    await playlist.save();

    const response: AppResponse<Playlist> = { data: { playlist } };
    res.json(response);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
