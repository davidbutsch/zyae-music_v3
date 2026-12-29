import { ListenModel } from "@/models";
import { Types } from "mongoose";

const HOUR = 60 * 60 * 1000;

/** Plays per track in the last few days, to hold back tracks played over and over. */
export const recentPlayCounts = async (userId: Types.ObjectId | string) => {
  const counts = await ListenModel.aggregate<{ _id: string; count: number }>([
    {
      $match: {
        userId: new Types.ObjectId(String(userId)),
        at: { $gte: new Date(Date.now() - 3 * 24 * HOUR) },
      },
    },
    { $group: { _id: "$track.id", count: { $sum: 1 } } },
  ]);
  return new Map(counts.map((entry) => [entry._id, entry.count]));
};
