import { Navigate, useParams } from "react-router-dom";
import { useEffect, useRef } from "react";

import { cueQueue } from "@/stores";
import { getTrackQueue } from "../api";
import { openPlayer } from "@/features/player";
import { useAppDispatch } from "@/hooks";
import { useNotification } from "@/providers";

/** A shared track's link: the track a link to it opens on. */
export const trackLink = (trackId: string) =>
  `${window.location.origin}/track/${trackId}`;

/**
 * Opens a shared track (`/track/:trackId`): it is set up in the player, paused, with
 * its radio after it, and the player opens (on phones) for it. The page underneath
 * is home.
 */
export const SharedTrack = () => {
  const { trackId } = useParams();
  const dispatch = useAppDispatch();
  const { setNotification } = useNotification();
  // once, even when the effect runs twice (development)
  const started = useRef(false);

  useEffect(() => {
    if (!trackId || started.current) return;
    started.current = true;

    getTrackQueue(trackId, undefined)
      .then((queue) => {
        if (!queue.length) throw new Error("no track");
        const index = queue.findIndex((track) => track.id == trackId);
        dispatch(
          cueQueue({
            tracks: queue,
            index: Math.max(index, 0),
            source: { title: "Suggested tracks" },
          })
        );
        openPlayer();
      })
      .catch(() =>
        setNotification({
          message: "Couldn't open the shared track",
          icon: "fi-rr-exclamation",
        })
      );
  }, [trackId]);

  return <Navigate to="/" replace />;
};
