import { Track } from "../tracks";
import { Types } from "mongoose";

/** One track the user played: how long, and whether it played to the end. */
export type Listen = {
  userId: Types.ObjectId;
  track: Track;
  listenedSeconds: number;
  durationSeconds: number;
  ended: boolean;
  /** what the queue was started from (a playlist, album, …), if anything */
  source?: { id?: string; type?: string };
  at: Date;
};
