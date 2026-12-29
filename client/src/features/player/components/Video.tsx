import { env } from "@/config";
import { Box, BoxProps } from "@mui/material";
import { useEffect, useRef, useState } from "react";

import { DelayFade, Spinner } from "@/components";
import { useAppDispatch, useAppSelector } from "@/hooks";
import { setLoadingVideo } from "@/stores";
import { isOffline } from "@/features/offline";
import { isVideoTrack } from "./Audio";

// A tiny copy of the frame, to tell whether the video shows anything yet
const PROBE_W = 16;
const PROBE_H = 9;
// average brightness (0-255) above which a frame counts as a picture, not black
const PICTURE_LUMA = 20;
// a video that stays dark (a night scene) is shown after this much of it has played
const DARK_GIVE_UP_SECONDS = 6;

// The black around the video: at its darkest across the video, fading into the
// track's gradient above and below it over this much of the screen each way. Eased (many stops), or a long fade shows bands.
const FADE = "35vh";
// never fully black: a little of the gradient shows through, even around the video
const BAND_MAX = 0.9;
const FADE_STEPS = [0, 0.1, 0.22, 0.36, 0.5, 0.64, 0.78, 0.9, 1];
// ease-in-out: how black the band is a share t of the way into the fade
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const BLACK_BAND = `linear-gradient(to bottom, ${[
  // fading in from the top edge...
  ...FADE_STEPS.map(
    (t) => `rgba(0, 0, 0, ${BAND_MAX * ease(t)}) calc(${FADE} * ${t})`
  ),
  // ...and out towards the bottom edge
  ...FADE_STEPS.slice()
    .reverse()
    .map(
      (t) => `rgba(0, 0, 0, ${BAND_MAX * ease(t)}) calc(100% - ${FADE} * ${t})`
    ),
].join(", ")})`;

/** Marks the video as showing its own picture; MiniVideo copies it only then. */
const markPicture = (video: HTMLVideoElement, shown: boolean) => {
  if (shown) video.dataset.picture = "1";
  else delete video.dataset.picture;
};

const videoSrc = (trackId: string) => `${env.API_URL}/tracks/${trackId}/video`;

// iOS loads nothing of a video until it plays (preload is ignored): the video loaded
// ahead plays, muted and unseen, until it can, then waits at its start
const warmUp = (video: HTMLVideoElement, isShown: () => boolean) =>
  video
    .play()
    .then(() => {
      // already swapped in meanwhile: it is the audio's to drive now
      if (isShown()) return;
      video.pause();
      video.currentTime = 0;
    })
    .catch(() => {});

export const Video = (props: BoxProps) => {
  const audio = document.querySelector<HTMLAudioElement>("#audio");

  // Two video elements: the one shown, and one loading the next track's video while
  // this one plays. When the queue moves on, they swap, and the next video starts at
  // once instead of loading only then, while its track is already playing (from memory).
  // The one swapped out keeps its video, so going back a track is instant too.
  const videos = useRef<(HTMLVideoElement | null)[]>([null, null]);
  const activeRef = useRef(0);
  const [active, setActive] = useState(0);
  const shown = () => videos.current[activeRef.current];
  const ahead = () => videos.current[1 - activeRef.current];

  const { queue, activeQueueIndex, loadingAudio, isPlaying } = useAppSelector(
    (state) => state.player
  );
  const playing = queue[activeQueueIndex];
  const next = queue[activeQueueIndex + 1];

  const dispatch = useAppDispatch();
  const [loading, setLoading] = useState(true);
  // The thumbnail is laid over the video until the video plays a real picture: a
  // video loaded ahead is ready at once, and its first frame (often black, or on iOS
  // nothing at all until it plays) would otherwise replace the thumbnail.
  const [picture, setPicture] = useState(false);
  // no video (offline, it cannot load): its thumbnail stays, still
  const [failed, setFailed] = useState(false);
  // Waiting for the video itself while the track plays. Not for its picture: many
  // videos open on black (a label's logo, a fade in), and the thumbnail covers that
  // without it counting as loading.
  const waiting = loading && !failed && isPlaying;

  // the rest of the player (the small artwork, the player bar) goes by this too
  useEffect(() => {
    dispatch(setLoadingVideo(waiting));
  }, [waiting]);
  // a track has no video: nothing to wait for once this is gone
  useEffect(() => () => void dispatch(setLoadingVideo(false)), []);

  // The audio element is the clock, the (silent) video follows it. Small drift is
  // corrected by speeding the video up or slowing it down; it is only seeked when
  // far off. Seeking a video means decoding from the previous keyframe (seconds
  // apart on YouTube), so seeking on every timeupdate made it fall further behind
  // and seek again, which looked like the video freezing.
  const syncToAudio = (force = false) => {
    const video = shown();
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
    let video = shown();
    if (!video || !playing) return;

    const newSrc = videoSrc(playing.id);

    const handleLoadedData = () => {
      setLoading(false);
      syncToAudio(true);
    };

    if (video.src !== newSrc) {
      const preloaded = ahead();
      markPicture(video, false);

      if (preloaded && preloaded.src === newSrc && !preloaded.error) {
        // loaded ahead: swap it in
        video.pause();
        activeRef.current = 1 - activeRef.current;
        setActive(activeRef.current);
        video = preloaded;
      } else video.src = newSrc;

      setPicture(false);
      setFailed(false);
      markPicture(video, false);
      if (video.readyState >= 2) {
        setLoading(false);
        syncToAudio();
      } else setLoading(true);
    } else if (video.readyState >= 2) setLoading(false);

    // no video (offline, it cannot load): its thumbnail stays, still
    const handleError = () => {
      setLoading(false);
      setFailed(true);
    };

    video.addEventListener("loadeddata", handleLoadedData);
    video.addEventListener("error", handleError);
    return () => {
      video!.removeEventListener("loadeddata", handleLoadedData);
      video!.removeEventListener("error", handleError);
    };
  }, [playing]);

  // The next track's video, loaded into the other element once this one has loaded
  // (so the two do not share the bandwidth at the start). The server is already
  // downloading it (see Audio's prefetch); this request waits for that.
  useEffect(() => {
    const video = ahead();
    if (!video || loading || !next || !isVideoTrack(next) || isOffline()) return;

    const src = videoSrc(next.id);
    if (video.src === src && !video.error) return;

    const timer = setTimeout(() => {
      video.src = src;
      warmUp(video, () => video === shown());
    }, 1000);
    return () => clearTimeout(timer);
  }, [next?.id, loading, active]);

  // Watch the playing video until it shows a picture, then let it through. Reading
  // its pixels works as the video comes from this site; if it ever cannot, the
  // video is shown as soon as it plays.
  useEffect(() => {
    const video = shown();
    if (!video || picture) return;

    const canvas = document.createElement("canvas");
    canvas.width = PROBE_W;
    canvas.height = PROBE_H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    let startedAt: number | null = null;
    let timer: ReturnType<typeof setInterval>;

    const check = () => {
      if (video.paused || video.readyState < 2 || !video.videoWidth) return;
      startedAt ??= video.currentTime;

      let bright = true;
      try {
        if (ctx) {
          ctx.drawImage(video, 0, 0, PROBE_W, PROBE_H);
          const { data } = ctx.getImageData(0, 0, PROBE_W, PROBE_H);
          let sum = 0;
          for (let i = 0; i < data.length; i += 4)
            sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
          bright = sum / (PROBE_W * PROBE_H) > PICTURE_LUMA;
        }
      } catch {
        // pixels not readable: trust that it plays
      }

      if (bright || video.currentTime - startedAt > DARK_GIVE_UP_SECONDS) {
        clearInterval(timer);
        markPicture(video, true);
        setPicture(true);
      }
    };

    // a few times a second is plenty, and cheap on a 16x9 copy
    timer = setInterval(check, 150);
    return () => clearInterval(timer);
  }, [picture, playing?.id, active]);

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

  const thumbnail = playing?.thumbnails[playing.thumbnails.length - 1].url;
  // the audio plays, the video is still on its way (or not showing a picture yet)
  const videoPending = waiting && !loadingAudio;

  return (
    <Box sx={{ ...props.sx }}>
      {/* behind everything in the player but above its gradient; it fades with the
          video when the lyrics or the queue open */}
      <div
        aria-hidden
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: `calc(-1 * ${FADE})`,
          bottom: `calc(-1 * ${FADE})`,
          zIndex: -1,
          pointerEvents: "none",
          background: BLACK_BAND,
        }}
      />
      <div
        style={{
          position: "relative",
          width: "100%",
          maxHeight: "100%",
          aspectRatio: "16 / 9",
          // darkened behind the spinner while the audio loads, like a track's
          // artwork; once the audio plays, it pulses until the video comes
          filter: loadingAudio ? "brightness(25%)" : "none",
          transition: "filter .3s",
          animation: videoPending
            ? "coverPulse 1.6s ease-in-out infinite"
            : "none",
        }}
      >
        {[0, 1].map((i) => (
          <video
            key={i}
            controls={false}
            playsInline
            muted
            preload="auto"
            poster={i === active ? thumbnail : undefined}
            ref={(el) => void (videos.current[i] = el)}
            // the shown one (MiniVideo copies #video)
            id={i === active ? "video" : undefined}
            aria-hidden={i !== active}
            style={{
              position: "absolute",
              inset: 0,
              display: "block",
              width: "100%",
              height: "100%",
              objectFit: "contain",
              // edge to edge, no frame: where the screen is wider than the video
              // (letterboxed), the sides stay clear rather than black bars
              background: "transparent",
              // the one loading ahead stays laid out (iOS only plays visible videos)
              opacity: i === active ? 1 : 0,
              zIndex: i === active ? 1 : 0,
              pointerEvents: "none",
            }}
          />
        ))}
        {/* the thumbnail, over the video until it shows a picture (see picture) */}
        {thumbnail && (
          <img
            key={playing?.id}
            src={thumbnail}
            alt=""
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "contain",
              pointerEvents: "none",
              opacity: picture ? 0 : 1,
              transition: picture ? "opacity .5s ease" : "none",
            }}
          />
        )}
      </div>
      {(loadingAudio || videoPending) && (
        <DelayFade
          // the audio loading, then the video: one spinner, without starting over
          in
          delay={loadingAudio ? 1000 : 600}
          sx={{
            position: "absolute",
            inset: 0,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            pointerEvents: "none",
          }}
        >
          <Spinner />
        </DelayFade>
      )}
    </Box>
  );
};
