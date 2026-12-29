import { RouteObject } from "react-router-dom";
import { SharedTrack } from "../components/SharedTrack";

export const trackRoutes: RouteObject[] = [
  {
    path: ":trackId",
    element: <SharedTrack />,
  },
];
