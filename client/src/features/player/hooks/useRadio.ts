import { axios, queryClient } from "@/libs/";

import { Playlist } from "@/features/playlists";
import { Track } from "@/features/tracks";
import { useNotification } from "@/providers";
import { useQueue } from "./useQueue";
import { useState } from "react";

/** The track's radio: a playlist made (for the user, when signed in) on the server. */
export const getTrackRadio = (trackId: string): Promise<Playlist> =>
  axios.post(`/tracks/${trackId}/radio`).then((res) => res.data.data.playlist);

/**
 * Starts a track's radio: plays the track (the one playing keeps playing) and
 * goes on with its radio playlist, which the player then shows as what is playing.
 * Resolves to whether the radio started.
 */
export const useRadio = () => {
  // the radio is usually started from the track that is playing: that must start
  // the radio, not just open the player
  const { playQueue } = useQueue({ openIfPlaying: false });
  const { setNotification } = useNotification();
  const [loading, setLoading] = useState(false);

  const startRadio = async (track: Track): Promise<boolean> => {
    setLoading(true);
    try {
      const playlist = await getTrackRadio(track.id);
      queryClient.setQueryData(["playlist", playlist.id], playlist);
      await playQueue(track, {
        id: playlist.id,
        type: "playlist",
        title: playlist.title,
        label: "Radio",
      });
      return true;
    } catch {
      setNotification({
        message: "Could not start the radio",
        icon: "fi-rr-exclamation",
      });
      return false;
    } finally {
      setLoading(false);
    }
  };

  return { startRadio, loading };
};
