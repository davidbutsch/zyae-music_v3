import {
  AppError,
  AppResponse,
  InternalServerError,
  NotFoundError,
  Playlist,
  Track,
} from "@/types";
import { JoiTrack, JoiZyaePlaylist } from "@/schemas";
import { NextFunction, Request, Response } from "express";

import Joi from "joi";
import { PlaylistModel, UserModel } from "@/models";
import { analyzeLikedTracks } from "@/jobs/tracks";
import { newInternalError } from "@/utils";
import { completeTrack, updateTracksCover, validate } from "@/shared";

export const addToPlaylist = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    validate(
      req.params,
      "params",
      Joi.object({
        playlistId: JoiZyaePlaylist,
      }).required()
    );

    validate(
      req.body,
      "body",
      Joi.object({
        track: Joi.alternatives(Joi.string().length(11), JoiTrack),
      }).required()
    );

    const playlistId = req.params.playlistId;
    const playlist = await PlaylistModel.findById(playlistId);

    if (!playlist) throw new NotFoundError("Playlist not found");

    const track: string | Track = req.body.track;

    if (typeof track == "string")
      throw new InternalServerError("Not implemented");
    else {
      // saved while the player was still loading it, it may lack its album
      playlist.tracks.unshift(await completeTrack(track));
      playlist.trackCount = playlist.tracks.length;
      await updateTracksCover(playlist);
      await playlist.save();

      const response: AppResponse<Playlist> = {
        data: { playlist },
      };

      res.json(response);

      // a liked track is analyzed for the liked tracks' genre and mood filter
      UserModel.exists({ tracksId: playlist.id })
        .then((owner) => owner && analyzeLikedTracks())
        .catch(() => {});
    }
  } catch (err) {
    console.log(err);
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
