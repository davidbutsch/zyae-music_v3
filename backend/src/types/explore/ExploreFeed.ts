import { TopAlbum } from "./TopAlbum";
import { Track } from "../tracks";
import { GenreCard } from "../genres";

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
