import { AppError, AppResponse, NotFoundError, PlaylistCard } from "@/types";
import { MoodPageModel, PlaylistModel, TasteProfileModel } from "@/models";
import { NextFunction, Request, Response } from "express";
import { followedMoods, validate } from "@/shared";

import Joi from "joi";
import { JoiReqString } from "@/schemas";
import { newInternalError } from "@/utils";

/** A mood's mixes for the user, and whether they are still being made. */
export const getMoodMixes = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    validate(req.params, "params", Joi.object({ params: JoiReqString }).required());
    const params = req.params.params;

    const [page, profile] = await Promise.all([
      MoodPageModel.findOne({ params }).select({ title: 1, params: 1 }).lean(),
      TasteProfileModel.findOne({ userId: res.locals.session?.userId })
        .select({ moods: 1, moodChoices: 1 })
        .lean(),
    ]);
    if (!page) throw new NotFoundError("Mood not found");

    // a mood no longer followed still shows the mixes it has
    const slot =
      followedMoods(profile).find((slot) => slot.params == params) ||
      profile?.moods?.find((slot) => slot.params == params);
    const mixes = slot?.mixes || [];
    const playlists = await PlaylistModel.find({
      _id: { $in: mixes.map((mix) => mix.playlistId) },
    })
      .select({ id: 1, title: 1, thumbnails: 1, author: 1 })
      .lean();

    const response: AppResponse<{
      params: string;
      title: string;
      followed: boolean;
      building: boolean;
      mixes: PlaylistCard[];
    }> = {
      data: {
        mood: {
          params,
          title: page.title,
          followed: followedMoods(profile).some((slot) => slot.params == params),
          building: !!slot?.building || (!!slot && !mixes.length && !slot.removed),
          mixes: mixes.flatMap((mix): PlaylistCard[] => {
            const playlist = playlists.find((playlist) => playlist.id == mix.playlistId);
            return playlist
              ? [
                  {
                    id: playlist.id,
                    title: playlist.title,
                    thumbnails: playlist.thumbnails,
                    author: playlist.author.name,
                    sub: mix.artists.join(", "),
                  },
                ]
              : [];
          }),
        },
      },
    };
    res.json(response);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
