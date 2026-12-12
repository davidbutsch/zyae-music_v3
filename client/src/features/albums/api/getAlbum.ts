import { Album } from "@/features/albums";
import { axios } from "@/libs/";
import { useQuery } from "@tanstack/react-query";
import { isNetworkError, offlineCollection, offlineReady } from "@/features/offline";

type getAlbumOptions = {
  enabled?: boolean;
};

export const getAlbum = (albumId: string): Promise<Album> =>
  axios
    .get(`/albums/${albumId}`)
    .then((res) => res.data.data.album)
    // offline: the downloaded copy, if it was downloaded
    .catch(async (err) => {
      await offlineReady;
      const offline = isNetworkError(err) && offlineCollection(albumId);
      if (offline) return offline.data as Album;
      throw err;
    });

export const useAlbum = (
  albumId: string,
  { enabled }: getAlbumOptions = {}
) => {
  return useQuery({
    enabled,
    queryKey: ["album", albumId],
    // a page that fails is left (see useLeaveOnError): try once more, not three times
    retry: 1,
    queryFn: async () => {
      return getAlbum(albumId);
    },
  });
};
