import { QueryClient } from "@tanstack/react-query";
import { isOffline } from "@/features/offline/network";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // asked even when the browser says it is offline: albums, playlists and lyrics
      // that were downloaded answer from the device then
      networkMode: "always",
      // offline, failing again is all a retry does
      retry: (failures) => !isOffline() && failures < 3,
    },
  },
});
