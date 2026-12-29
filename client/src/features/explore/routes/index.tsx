import { ChartsPage } from "..";
import { Navigate, RouteObject } from "react-router-dom";
import { TopAlbumsPage } from "../components/TopAlbumsPage";

export const chartsRoutes: RouteObject[] = [
  {
    path: "/charts/",
    element: <ChartsPage />,
  },
  {
    path: "/charts/albums",
    element: <TopAlbumsPage />,
  },
];

// the Charts page was the Explore page: its old links lead there
export const exploreRoutes: RouteObject[] = [
  {
    path: "/explore/",
    element: <Navigate replace to="/charts" />,
  },
  {
    path: "/explore/albums",
    element: <Navigate replace to="/charts/albums" />,
  },
];
