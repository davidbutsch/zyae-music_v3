import { AppError } from "@/types";
import { GenreModel } from "@/models";
import { newInternalError } from "@/utils";

export const fetchGenre = async (params: string) => {
  try {
    const genre = GenreModel.findOne({ params })
      // what Discover and genre mixes go by, not shown on the page
      .select({ artists: 0, featured: 0 })
      .populate("moods");

    return genre;
  } catch (err) {
    console.log(err);
    if (err instanceof AppError) throw err;
    else throw newInternalError(err);
  }
};
