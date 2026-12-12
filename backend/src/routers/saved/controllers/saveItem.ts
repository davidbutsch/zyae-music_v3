import { GenericCard, NotFoundError } from "@/types";

import { UserModel } from "@/models";
import { withPlaylistDetails } from "@/shared";

/**
 * Adds an item to the user's saved list, unless it is there already (a second
 * click, or two requests at once), and returns the list as getSaved does.
 */
export const saveItem = async (userId: string, item: GenericCard) => {
  await UserModel.updateOne(
    { _id: userId, "saved.id": { $ne: item.id } },
    { $push: { saved: item } }
  );
  return savedList(userId);
};

/** The user's saved list, as getSaved returns it. */
export const savedList = async (userId: string) => {
  const user = await UserModel.findById(userId).lean();
  if (!user) throw new NotFoundError("User not found");
  return withPlaylistDetails(user.saved);
};

/** Whether the user has saved an item already: no need to look it up again. */
export const isSaved = (saved: GenericCard[], id: string) =>
  saved.some((item) => item.id == id);
