import { ExplorePage } from "..";
import { RouteObject } from "react-router-dom";
import { TrendingAlbumsPage } from "../components/TrendingAlbumsPage";
import { MoodMixesPage } from "@/features/moods/components/MoodMixesPage";

export const exploreRoutes: RouteObject[] = [
  {
    path: "/explore/",
    element: <ExplorePage />,
  },
  {
    path: "/explore/albums",
    element: <TrendingAlbumsPage />,
  },
  {
    path: "/explore/moods/:params",
    element: <MoodMixesPage />,
  },
];
