import { useAppDispatch, useAppSelector } from "@/hooks";
import {
  setLoadingAudio,
  setPlayback,
  skipBackward,
  skipForward,
  store,
} from "@/stores";
import { useEffect, useRef } from "react";

import { env } from "@/config";
import { ArtistText } from "@/features/artists";
import { Track } from "@/features/tracks";

const mediaSrc = (trackId: string) => `${env.API_URL}/tracks/${trackId}/media`;

// same test the player uses to decide between artwork and video
const isVideoTrack = (track: Track) =>
  parseInt(track.thumbnails[0].height) / parseInt(track.thumbnails[0].width) !==
  1;

// Starts the next track from inside the audio element's own event handler. iOS only
// lets a locked phone (or a backgrounded PWA) keep playing if the next source is
// set and play() is called right away; going through a React render (and the old
// setTimeout) happens too late, so the queue used to stop at the end of the song.
const playNext = (audio: HTMLAudioElement) => {
  const { queue, activeQueueIndex } = store.getState().player;
  const next = queue[activeQueueIndex + 1];
  if (!next) return;

  audio.src = mediaSrc(next.id);
  audio.play().catch(() => {});
  store.dispatch(setLoadingAudio(true));
  store.dispatch(skipForward());
};

export const Audio = () => {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const dispatch = useAppDispatch();
  const { isPlaying, queue, activeQueueIndex } = useAppSelector(
    (state) => state.player
  );
  const playing = queue[activeQueueIndex];

  useEffect(() => {
    if (isPlaying) audioRef.current?.play().catch(() => {});
    else audioRef.current?.pause();
  }, [isPlaying]);

  useEffect(() => {
    const audio = audioRef.current;
    let retries = 0;
    let retryTimeout: ReturnType<typeof setTimeout> | undefined;

    const handleLoadedData = () => {
      dispatch(setLoadingAudio(false));
    };

    // the first request for a track can fail while the server is still fetching it,
    // so reload the same source a couple of times before giving up
    const handleError = () => {
      if (retries++ < 2) {
        retryTimeout = setTimeout(() => {
          audio?.load();
          audio?.play().catch(() => {});
        }, 1000 * retries);
      } else dispatch(setLoadingAudio(false));
    };

    if (audioRef.current && playing) {
      const newSrc = mediaSrc(playing.id);

      // loading
      if (audioRef.current.src !== newSrc) {
        dispatch(setLoadingAudio(true));
        audioRef.current.src = newSrc;
        audioRef.current.play().catch(() => {});
      } else if (audioRef.current.readyState >= 2)
        // already started by playNext and loaded before this effect ran
        dispatch(setLoadingAudio(false));

      // Have the server fetch what is likely needed next while this track plays:
      // the next track (iOS ignores preloading by the hidden <audio> below), and
      // the video of a music video, which takes longer to download than its audio.
      // HEAD only waits for the server's download; nothing is sent to the phone.
      const next = queue[activeQueueIndex + 1];
      if (next) fetch(mediaSrc(next.id), { method: "HEAD" }).catch(() => {});
      if (isVideoTrack(playing))
        fetch(`${env.API_URL}/tracks/${playing.id}/video`, {
          method: "HEAD",
        }).catch(() => {});

      audioRef.current.addEventListener("loadeddata", handleLoadedData);
      audioRef.current.addEventListener("error", handleError);

      // metadata
      navigator.mediaSession.metadata = new MediaMetadata({
        title: playing.title,
        artist: ArtistText({ artists: playing.artists }),
        album: playing.album?.title,
        artwork: [
          {
            src: playing.thumbnails[playing.thumbnails.length - 1].url,
            sizes: "512x512",
          },
          {
            src: playing.thumbnails[0].url,
            sizes: "128x128",
          },
          {
            src: playing.thumbnails[0].url,
            sizes: "96x96",
          },
        ],
      });

      navigator.mediaSession.setActionHandler("play", () =>
        audioRef.current?.play()
      );
      navigator.mediaSession.setActionHandler("pause", () =>
        audioRef.current?.pause()
      );
      navigator.mediaSession.setActionHandler("previoustrack", () => {
        if (audioRef.current && audioRef.current.currentTime > 5)
          audioRef.current.currentTime = 0;
        else dispatch(skipBackward());
      });
      navigator.mediaSession.setActionHandler("nexttrack", () => {
        if (audioRef.current) playNext(audioRef.current);
      });
      navigator.mediaSession.setActionHandler("seekto", (time) => {
        if (audioRef.current?.currentTime)
          audioRef.current.currentTime = time.seekTime || 0;
      });
    }

    // audio event listeners
    const handlePlay = () => dispatch(setPlayback(true));
    const handlePause = () => {
      // a track that just ended also fires pause; marking playback as stopped then
      // would pause the next track as soon as React catches up
      const { queue, activeQueueIndex } = store.getState().player;
      if (audioRef.current?.ended && queue[activeQueueIndex + 1]) return;
      dispatch(setPlayback(false));
    };
    const handleEnded = () => {
      if (audioRef.current) playNext(audioRef.current);
    };

    if (audioRef) {
      audioRef.current?.addEventListener("play", handlePlay);
      audioRef.current?.addEventListener("pause", handlePause);
      audioRef.current?.addEventListener("ended", handleEnded);
    }

    return () => {
      clearTimeout(retryTimeout);
      audio?.removeEventListener("loadeddata", handleLoadedData);
      audio?.removeEventListener("error", handleError);

      audioRef.current?.removeEventListener("play", handlePlay);
      audioRef.current?.removeEventListener("pause", handlePause);
      audioRef.current?.removeEventListener("ended", handleEnded);
    };
  }, [playing]);

  return (
    <>
      <audio ref={audioRef} id="audio" />
      {queue[activeQueueIndex + 1] && (
        <audio
          src={mediaSrc(queue[activeQueueIndex + 1].id)}
          muted
          preload="auto"
          autoPlay={false}
        />
      )}
    </>
  );
};
