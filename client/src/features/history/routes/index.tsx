import { RouteObject } from "react-router-dom";
import { HistoryPage } from "../components";

export const historyRoutes: RouteObject[] = [
  {
    path: "/history/",
    element: <HistoryPage />,
  },
  {
    path: "/history/:filter/",
    element: <HistoryPage />,
  },
  {
    path: "/history/:filter/:query",
    element: <HistoryPage />,
  },
];
