import { GenreCard } from "@/features/genres";
import { TopAlbum } from "./TopAlbum";
import { Track } from "@/features/tracks";

export type ExploreFeed = {
  charts: {
    tracks: {
      id: string;
      results: Track[];
    };
    albums: {
      id: null;
      results: TopAlbum[];
    };
  };
  genres: GenreCard[];
};
