import { GenreModel, UserModel } from "@/models";
import { TasteProfile, Thumbnail } from "@/types";

import { MIN_SHARE } from "./refreshGenreMixes";

/** at most this many genres are liked by listening alone */
const MAX_LISTENED = 5;

export type LikedGenre = {
  title: string;
  params: string;
  thumbnails: Thumbnail[];
  /** saved on its page; else liked by listening to it */
  saved: boolean;
  /** its share of what the user listens to (0-1) */
  share: number;
};

/** The genres the user saved (newest first), as saved: params and title. */
export const savedGenres = async (userId: TasteProfile["userId"] | string) => {
  const user = await UserModel.findById(userId)
    .select({ saved: 1 })
    .lean();
  return (user?.saved || [])
    .filter((item) => item.type == "genre")
    .reverse()
    .map((item) => ({ params: item.id, title: item.title }));
};

/**
 * The genres a user likes: those they saved, then those they listen to (a big enough
 * share of their listening, by artists: see refreshGenreMixes), the most first.
 */
export const likedGenres = async (
  userId: TasteProfile["userId"] | string,
  profile?: Pick<TasteProfile, "genres"> | null
): Promise<LikedGenre[]> => {
  const saved = await savedGenres(userId);
  const listened = (profile?.genres || [])
    .filter((genre) => genre.share >= MIN_SHARE)
    .slice(0, MAX_LISTENED);

  const titles = [...saved.map((genre) => genre.title), ...listened.map((genre) => genre.title)];
  const genres = await GenreModel.find({
    $or: [{ params: { $in: saved.map((genre) => genre.params) } }, { title: { $in: titles } }],
  })
    .select({ title: 1, params: 1, thumbnails: 1 })
    .lean();
  const share = (title: string) =>
    profile?.genres?.find((genre) => genre.title == title)?.share || 0;

  const liked: LikedGenre[] = [];
  for (const { params } of saved) {
    const genre = genres.find((genre) => genre.params == params);
    if (genre)
      liked.push({
        title: genre.title,
        params: genre.params,
        thumbnails: genre.thumbnails,
        saved: true,
        share: share(genre.title),
      });
  }
  for (const { title, share } of listened) {
    const genre = genres.find((genre) => genre.title == title);
    if (genre && !liked.some((like) => like.params == genre.params))
      liked.push({
        title: genre.title,
        params: genre.params,
        thumbnails: genre.thumbnails,
        saved: false,
        share,
      });
  }
  return liked;
};
