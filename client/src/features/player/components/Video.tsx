import { env } from "@/config";
import { Box, BoxProps } from "@mui/material";
import { useEffect, useRef, useState } from "react";

import { DelayFade, Spinner } from "@/components";
import { useAppDispatch, useAppSelector } from "@/hooks";
import { setLoadingVideo } from "@/stores";

export const Video = (props: BoxProps) => {
  const audio = document.querySelector<HTMLAudioElement>("#audio");

  const videoRef = useRef<HTMLVideoElement | null>(null);

  const { queue, activeQueueIndex, loadingAudio } = useAppSelector(
    (state) => state.player
  );
  const playing = queue[activeQueueIndex];

  const dispatch = useAppDispatch();
  const [loading, setLoading] = useState(true);

  // the rest of the player (the small artwork, the player bar) goes by this too
  useEffect(() => {
    dispatch(setLoadingVideo(loading));
  }, [loading]);
  // a song has no video: nothing to wait for once this is gone
  useEffect(() => () => void dispatch(setLoadingVideo(false)), []);

  // The audio element is the clock, the (silent) video follows it. Small drift is
  // corrected by speeding the video up or slowing it down; it is only seeked when
  // far off. Seeking a video means decoding from the previous keyframe (seconds
  // apart on YouTube), so seeking on every timeupdate made it fall further behind
  // and seek again, which looked like the video freezing.
  const syncToAudio = (force = false) => {
    const video = videoRef.current;
    if (!video || !audio || video.readyState < 1) return;

    if (audio.paused) {
      video.pause();
      return;
    }
    if (video.paused) video.play().catch(() => {});
    if (video.seeking) return;

    const drift = video.currentTime - audio.currentTime;

    if (force || Math.abs(drift) > 1) {
      video.playbackRate = 1;
      video.currentTime = audio.currentTime;
    } else if (Math.abs(drift) > 0.1) video.playbackRate = drift > 0 ? 0.9 : 1.1;
    else video.playbackRate = 1;
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playing) return;

    const newSrc = `${env.API_URL}/tracks/${playing.id}/video`;

    const handleLoadedData = () => {
      setLoading(false);
      syncToAudio(true);
    };

    if (video.src !== newSrc) {
      setLoading(true);
      video.src = newSrc;
    } else if (video.readyState >= 2) setLoading(false);

    // no video (offline, it cannot load): its thumbnail stays, still
    const handleError = () => setLoading(false);

    video.addEventListener("loadeddata", handleLoadedData);
    video.addEventListener("error", handleError);
    return () => {
      video.removeEventListener("loadeddata", handleLoadedData);
      video.removeEventListener("error", handleError);
    };
  }, [playing]);

  useEffect(() => {
    const handleTimeUpdate = () => syncToAudio();
    const handleSeeked = () => syncToAudio(true);

    audio?.addEventListener("pause", handleTimeUpdate);
    audio?.addEventListener("play", handleTimeUpdate);
    audio?.addEventListener("seeked", handleSeeked);
    audio?.addEventListener("timeupdate", handleTimeUpdate);

    return () => {
      audio?.removeEventListener("pause", handleTimeUpdate);
      audio?.removeEventListener("play", handleTimeUpdate);
      audio?.removeEventListener("seeked", handleSeeked);
      audio?.removeEventListener("timeupdate", handleTimeUpdate);
    };
  }, [audio]);

  return (
    <Box sx={{ ...props.sx }}>
      <video
        controls={false}
        playsInline
        muted
        preload="auto"
        // the thumbnail stands in (behind the spinner) until the video can play
        poster={playing?.thumbnails[playing.thumbnails.length - 1].url}
        ref={videoRef}
        id="video"
        style={{
          display: "block",
          width: "100%",
          maxHeight: "100%",
          aspectRatio: "16 / 9",
          objectFit: "contain",
          // edge to edge, no frame: where the screen is wider than the video
          // (letterboxed), the sides stay clear rather than black bars
          background: "transparent",
          // darkened behind the spinner while the audio loads, like a song's
          // artwork; once the audio plays, the cover pulses until the video comes
          filter: loadingAudio ? "brightness(25%)" : "none",
          transition: "filter .3s",
          animation:
            loading && !loadingAudio
              ? "coverPulse 1.6s ease-in-out infinite"
              : "none",
        }}
      />
      {loadingAudio && (
        <DelayFade
          in={!!loadingAudio}
          delay={1000}
          sx={{
            position: "absolute",
            inset: 0,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <Spinner />
        </DelayFade>
      )}
    </Box>
  );
};
