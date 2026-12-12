import { Thumbnail } from "@/types";

export type GenreCard = {
  title: string;
  params: string;
  thumbnails: Thumbnail[];
  /** a line under its name */
  sub?: string;
};
