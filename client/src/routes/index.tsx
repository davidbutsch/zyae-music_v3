import { routes } from "./routes";
import { useRoutes } from "react-router-dom";
import { useTokenService } from "@/hooks";
import { useSavedPlaylistsLoader } from "@/features/tracks/hooks";

// Saved Tracks and the user's playlists, for the tracks' checkmarks: loaded here, in a
// component of its own, so their updates re-render nothing else
const SavedPlaylistsLoader = () => {
  useSavedPlaylistsLoader();
  return null;
};

export const AppRoutes = () => {
  const { status } = useTokenService();

  const element = useRoutes(routes);

  if (status == "loading") return null;

  return (
    <>
      <SavedPlaylistsLoader />
      {element}
    </>
  );
};
