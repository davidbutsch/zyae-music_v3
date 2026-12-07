import { ExplorePage } from "..";
import { RouteObject } from "react-router-dom";
import { TrendingAlbumsPage } from "../components/TrendingAlbumsPage";

export const exploreRoutes: RouteObject[] = [
  {
    path: "/explore/",
    element: <ExplorePage />,
  },
  {
    path: "/explore/albums",
    element: <TrendingAlbumsPage />,
  },
];
