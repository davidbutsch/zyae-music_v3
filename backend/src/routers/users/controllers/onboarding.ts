import { AppError, AppResponse, ArtistCard, UnauthorizedError } from "@/types";
import { NextFunction, Request, Response } from "express";
import { getThumbnail, newInternalError } from "@/utils";
import {
  getSimilarArtists,
  getStarterArtists,
  parseArtist,
  rebuildRecommendations,
  validate,
} from "@/shared";
import { isSaved, saveItem } from "../../saved/controllers/saveItem";

import Joi from "joi";
import { JoiArtistId } from "@/schemas/joi/artists";
import { TasteProfileModel, UserModel } from "@/models";
import { ytMusic } from "@/loaders";

/** The artists a new user picks their favourites from. */
export const getOnboardingArtists = async (
  _req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!res.locals.session?.userId) throw new UnauthorizedError("Not signed in");

    const response: AppResponse<ArtistCard[]> = {
      data: { artists: await getStarterArtists() },
    };
    res.json(response);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};

/** Artists like one just picked, shown next to it. */
export const getOnboardingSimilar = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!res.locals.session?.userId) throw new UnauthorizedError("Not signed in");
    validate(req.params, "params", Joi.object({ artistId: JoiArtistId }).required());

    const response: AppResponse<ArtistCard[]> = {
      data: { artists: await getSimilarArtists(req.params.artistId) },
    };
    res.json(response);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};

/**
 * Saves the artists picked (as the save button on their page does) and rebuilds the
 * recommendations from them right away, instead of after enough listening.
 */
export const completeOnboarding = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const userId = res.locals.session?.userId;
    if (!userId) throw new UnauthorizedError("Not signed in");

    validate(
      req.body,
      "body",
      Joi.object({
        artistIds: Joi.array().items(JoiArtistId).min(1).max(50).unique().required(),
      }).required()
    );

    const user = await UserModel.findById(userId).lean();
    if (!user) throw new UnauthorizedError("Not signed in");

    for (const artistId of req.body.artistIds as string[]) {
      if (isSaved(user.saved, artistId)) continue;
      try {
        const artist = await parseArtist(await ytMusic.getArtist(artistId), artistId);
        await saveItem(String(user._id), {
          id: artist.id,
          thumbnails: [getThumbnail(artist.thumbnails[0], 256)],
          type: "artist",
          title: artist.name,
          sub: `Artist`,
        });
      } catch {
        // one that can't be looked up is skipped; the others still count
      }
    }

    // the next listen shouldn't wait for 15 more before the profile is redone
    await TasteProfileModel.updateOne({ userId }, { $set: { listensSinceBuild: 0 } });
    rebuildRecommendations(userId);

    res.sendStatus(204);
  } catch (err) {
    if (err instanceof AppError) return next(err);
    else return next(newInternalError(err));
  }
};
