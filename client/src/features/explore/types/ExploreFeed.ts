import { TopAlbum } from "./TopAlbum";
import { Track } from "@/features/tracks";

/** YouTube Music's US charts, for the Charts page */
export type ExploreFeed = {
  charts: {
    /** the first of the Top 100 tracks (id: its playlist) */
    tracks: { id: string; results: Track[] };
    albums: { results: TopAlbum[] };
  };
};
