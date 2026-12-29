import { axios, queryClient } from "@/libs/";

export type TasteItem = { type: "track" | "artist"; id: string; name: string };

/** Takes a track or an artist out of the user's taste; the home page changes with it. */
export const removeFromTaste = (item: TasteItem) =>
  axios
    .post(`/users/me/taste/removed`, item)
    .then(() => queryClient.invalidateQueries(["homeFeed"]));

/** Puts it back (the undo). */
export const restoreToTaste = (id: string) =>
  axios
    .delete(`/users/me/taste/removed/${id}`)
    .then(() => queryClient.invalidateQueries(["homeFeed"]));
