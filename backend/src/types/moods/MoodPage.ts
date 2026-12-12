import { Thumbnail } from "../misc";
import { Track } from "../tracks";

/**
 * A playlist on one of YouTube Music's mood pages, with what a sample of it holds.
 * Unlike a genre's featured playlists these list no artists, so their songs are
 * looked at instead (once a week, for everyone: see refreshMoodCatalog).
 */
export type MoodPlaylist = {
  id: string;
  title: string;
  thumbnails: Thumbnail[];
  /** its first songs, what mood mixes are made from */
  tracks: Track[];
};

/** A row of a mood's page ("Breakups & heartbreak" on Sad): what a mood mix is made from. */
export type MoodSection = {
  title: string;
  playlists: MoodPlaylist[];
  /** the artists in its playlists' songs, with how often they turn up */
  artists: { id: string; count: number }[];
};

/**
 * One of YouTube Music's moods & moments (Chill, Sad, Workout, …) and its rows. Not to
 * be confused with Mood, the hand-made mood boxes shown on genre pages.
 */
export type MoodPage = {
  title: string;
  params: string;
  /** Christmas and the like: never chosen for anyone, only picked */
  seasonal: boolean;
  /** YouTube Music's order of the moods */
  position: number;
  sections: MoodSection[];
  refreshedAt: Date;
};
