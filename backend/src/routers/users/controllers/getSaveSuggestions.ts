import { AppError, AppResponse, Track, UnauthorizedError } from "@/types";
import {
  ListenModel,
  PlaylistModel,
  TasteProfileModel,
  UserModel,
} from "@/models";
import { NextFunction, Request, Response } from "express";

import { Types } from "mongoose";
import { newInternalError } from "@/utils";
import { trackThumbnails } from "@/shared";

const LISTENED_LENGTH = 50;
const SIMILAR_LENGTH = 30;
const SIMILAR_PER_ARTIST = 2;

/** The track as a playlist stores it: no database ids, so it can be added as is. */
const clean = (track: Track): Track => ({
  id: track.id,
  title: track.title,
  thumbnails: trackThumbnails(track.thumbnails).map(
    ({ url, width, height }) => ({
      url,
      width,
      height,
    }),
  ),
  artists: track.artists.map(({ name, id }) => ({ name, id: id ?? null })),
  ...(track.duration && { duration: track.duration }),
  ...(track.album?.id && {
    album: { id: track.album.id, title: track.album.title },
  }),
  ...(track.isExplicit != null && { isExplicit: track.isExplicit }),
});

/**
 * Tracks to add to Saved Tracks: the ones the user listened to (and didn't skip)
 * but hasn't saved, most played first, then tracks near their taste.
 */
export const getSaveSuggestions = async (
  _req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const userId = res.locals.session?.userId;
    if (!userId) throw new UnauthorizedError("Not signed in");

    const user = await UserModel.findById(userId, { tracksId: 1 }).lean();
    const [saved, profile] = await Promise.all([
      user?.tracksId
        ? PlaylistModel.findById(user.tracksId, { "tracks.id": 1 }).lean()
        : null,
      TasteProfileModel.findOne(
        { userId },
        { neighbourhood: 1, trackScores: 1 },
      ).lean(),
    ]);
    const savedIds = new Set(saved?.tracks.map((track) => track.id) || []);

    // a few seconds and skipped isn't a track the user would save
    const listens = await ListenModel.aggregate<{
      track: Track;
      plays: number;
      last: Date;
    }>([
      {
        $match: {
          userId: new Types.ObjectId(String(userId)),
          $or: [{ ended: true }, { listenedSeconds: { $gte: 30 } }],
        },
      },
      { $sort: { at: -1 } },
      {
        $group: {
          _id: "$track.id",
          track: { $first: "$track" },
          plays: { $sum: 1 },
          last: { $first: "$at" },
        },
      },
      { $sort: { plays: -1, last: -1 } },
    ]);

    const skipped = new Set(
      (profile?.trackScores || [])
        .filter((entry) => entry.score < 0)
        .map((entry) => entry.id),
    );

    const listened = listens
      .filter(({ track }) => !savedIds.has(track.id) && !skipped.has(track.id))
      .slice(0, LISTENED_LENGTH)
      .map(({ track }) => clean(track));

    // never played, a few per artist so it isn't all one artist
    const played = new Set(listens.map(({ track }) => track.id));
    const perArtist = new Map<string, number>();
    const similar = [...(profile?.neighbourhood || [])]
      .sort((a, b) => b.weight - a.weight)
      .map((entry) => entry.track)
      .filter((track) => {
        if (savedIds.has(track.id) || played.has(track.id)) return false;
        const artist = track.artists[0]?.id || track.artists[0]?.name || "";
        const count = perArtist.get(artist) || 0;
        if (count >= SIMILAR_PER_ARTIST) return false;
        perArtist.set(artist, count + 1);
        return true;
      })
      .slice(0, SIMILAR_LENGTH)
      .map(clean);

    const response: AppResponse<Track[]> = {
      data: { listened, similar },
    };
    res.json(response);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
