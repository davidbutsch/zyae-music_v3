import { ListenModel, PlaylistModel, UserModel } from "@/models";
import { Types } from "mongoose";
import { listenValue } from "./buildTasteProfile";

/**
 * The artists the user has liked, saved or played (not just skipped). Not the taste
 * profile's artists: those include artists merely found in YouTube's radios of the
 * user's favourites, so nothing YouTube suggests would count as new.
 */
export const knownArtistIds = async (userId: Types.ObjectId | string) => {
  const known = new Set<string>();
  const add = (artists: { id: string | null }[]) =>
    artists.forEach((artist) => artist.id && known.add(artist.id));

  const user = await UserModel.findById(userId).select({ tracksId: 1, saved: 1 }).lean();
  for (const item of user?.saved || []) if (item.type == "artist") known.add(item.id);

  const [liked, listens] = await Promise.all([
    user?.tracksId
      ? PlaylistModel.findOne({ id: user.tracksId }).select({ "tracks.artists": 1 }).lean()
      : null,
    ListenModel.find(
      { userId: new Types.ObjectId(String(userId)) },
      { "track.artists": 1, listenedSeconds: 1, durationSeconds: 1, ended: 1 }
    ).lean(),
  ]);
  for (const track of liked?.tracks || []) add(track.artists);
  for (const listen of listens) if (listenValue(listen) > 0) add(listen.track.artists);
  return known;
};
