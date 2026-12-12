import { AppError } from "@/types";
import { newInternalError } from "@/utils";
import { ytMusic } from "@/loaders";

export const fetchSuggestions = async (query: string) => {
  try {
    const suggestions: string[] = await ytMusic.getSearchSuggested(query);

    return suggestions;
  } catch (err) {
    if (err instanceof AppError) throw err;
    else throw newInternalError(err);
  }
};
