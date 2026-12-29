import { AppError, Track } from "@/types";
import { NextFunction, Request, Response } from "express";

import {
  getColors,
  personalizedRadio,
  recentPlayCounts,
  trackThumbnails,
} from "@/shared";
import { TasteProfileModel } from "@/models";
import { newInternalError } from "@/utils";

export const getTrackQueue = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const trackId = req.params.trackId;
    const userId = res.locals.session?.userId;

    // the track's radio, chosen with the user's taste when signed in
    const [profile, recentPlays] = userId
      ? await Promise.all([
          TasteProfileModel.findOne({ userId }).lean(),
          recentPlayCounts(userId),
        ])
      : [null, undefined];
    // the player waits on this: only play counts known already, the rest are looked
    // up afterwards
    const queue = await personalizedRadio(trackId, profile, {
      recentPlays,
      playLookups: 0,
    });

    const tracks: Track[] = await Promise.all(
      queue.map(async (track): Promise<Track> => {
        // tracks stored in the taste profile may predate trackThumbnails
        const thumbnails = trackThumbnails(track.thumbnails);
        const palette = await getColors(thumbnails[0].url);
        return { ...track, thumbnails, palette };
      })
    );

    res.json({
      data: {
        queue: tracks,
      },
    });
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
