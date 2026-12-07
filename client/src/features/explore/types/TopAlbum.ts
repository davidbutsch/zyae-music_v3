import { Thumbnail } from "@/types";

// YouTube Music's US chart now ranks albums where it used to rank artists
export type TopAlbum = {
  id: string;
  title: string;
  sub: string;
  thumbnails: Thumbnail[];
  rank: number;
  trend: "up" | "down" | "neutral";
};
