import { Box, Stack, SxProps, Typography, useMediaQuery } from "@mui/material";
import { useEffect, useRef, useState } from "react";

import { useAppSelector } from "@/hooks";
import { useAudioElement } from "../hooks/useAudioElement";
import { colors, theme } from "@/styles";

function formatDuration(secs: number) {
  if (!Number.isFinite(secs)) return "-:--";

  const hours = Math.floor(secs / 3600);
  const minutes = Math.floor((secs % 3600) / 60);
  const seconds = Math.floor((secs % 3600) % 60);

  return `${hours == 0 ? "" : `${hours}:`}${
    hours !== 0 && minutes < 10 ? `0${minutes}` : minutes
  }:${seconds < 10 ? `0${seconds}` : seconds}`;
}

type Drag = {
  pointerId: number;
  startX: number;
  startTime: number;
  width: number;
  // where the finger is now, as a time
  time: number;
};

// Apple Music style scrubber: a pill shaped bar without a thumb that brightens while
// held. Dragging moves the position by how far the finger travels, starting from
// where it is, so touching anywhere on the bar never makes it jump. A mouse click
// still jumps to the clicked spot. The audio is only seeked when the drag ends.
//
// The position is painted straight onto the DOM every frame, never through React
// state or `sx`: each new `sx` value makes MUI add a new CSS rule to the page, and
// doing that 60 times a second while a track played made the whole interface lag.
export const PlayerSlider = ({ sx }: { sx?: SxProps }) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const audio = useAudioElement();

  const { queue, activeQueueIndex, loadingAudio } = useAppSelector(
    (state) => state.player
  );
  const playingId = queue[activeQueueIndex]?.id;

  // only changes on press and release, the one thing React renders
  const [active, setActive] = useState(false);

  const drag = useRef<Drag | null>(null);
  // where a finished drag seeked to, shown until the audio has actually got there;
  // otherwise the bar snaps back to the old position for a moment on release
  const seekTarget = useRef<number | null>(null);
  const loading = useRef(loadingAudio);
  loading.current = !!loadingAudio;

  const fillRef = useRef<HTMLDivElement | null>(null);
  const elapsedRef = useRef<HTMLSpanElement | null>(null);
  const remainingRef = useRef<HTMLSpanElement | null>(null);
  const painted = useRef({ progress: -1, elapsed: "", remaining: "" });
  // a render may swap the elements (e.g. the layout changing), so repaint them all
  painted.current = { progress: -1, elapsed: "", remaining: "" };

  const getTotal = () =>
    !audio || loading.current || !Number.isFinite(audio.duration)
      ? 0
      : audio.duration;

  const getTime = () => {
    if (!audio || loading.current) return 0;
    if (drag.current) return drag.current.time;
    // the restored track, before it has got back to where it was left
    if (audio.dataset.startAt && audio.dataset.startFor === audio.dataset.trackId)
      return Number(audio.dataset.startAt);

    if (
      seekTarget.current !== null &&
      !audio.seeking &&
      Math.abs(audio.currentTime - seekTarget.current) < 1
    )
      seekTarget.current = null;

    return seekTarget.current ?? audio.currentTime;
  };

  // write only what changed
  const paint = () => {
    const total = getTotal();
    const time = getTime();
    const progress = total > 0 ? Math.min(Math.max(time / total, 0), 1) : 0;
    const elapsed = formatDuration(time);
    const remaining =
      total > 0 ? `-${formatDuration(Math.max(total - time, 0))}` : "-:--";

    if (fillRef.current && painted.current.progress !== progress) {
      fillRef.current.style.transform = `scaleX(${progress})`;
      painted.current.progress = progress;
    }
    if (elapsedRef.current && painted.current.elapsed !== elapsed) {
      elapsedRef.current.textContent = elapsed;
      painted.current.elapsed = elapsed;
    }
    if (remainingRef.current && painted.current.remaining !== remaining) {
      remainingRef.current.textContent = remaining;
      painted.current.remaining = remaining;
    }
  };

  useEffect(() => {
    let frame: number;

    const update = () => {
      paint();
      frame = requestAnimationFrame(update);
    };
    update();

    return () => cancelAnimationFrame(frame);
  }, [audio]);

  // a new track starts at 0, whatever the old position or an unfinished drag
  useEffect(() => {
    drag.current = null;
    seekTarget.current = null;
    setActive(false);
    paint();
  }, [playingId]);

  if (!audio) return;

  const timeAt = (clientX: number) => {
    const total = getTotal();
    if (!drag.current || total <= 0) return 0;
    const dx = clientX - drag.current.startX;
    const t = drag.current.startTime + (dx / drag.current.width) * total;
    return Math.min(Math.max(t, 0), total);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const total = getTotal();
    if (total <= 0 || drag.current) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const startTime =
      e.pointerType === "mouse"
        ? Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1) * total
        : getTime();

    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startTime,
      width: rect.width,
      time: startTime,
    };
    setActive(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== e.pointerId) return;
    drag.current.time = timeAt(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== e.pointerId) return;

    const moved = e.clientX !== drag.current.startX;
    // a tap (no movement) on a touch screen leaves the position alone
    if (moved || e.pointerType === "mouse") {
      const target = timeAt(e.clientX);
      seekTarget.current = target;
      // the user chose where to be: the restored position no longer applies
      delete audio.dataset.startAt;
      audio.currentTime = target;

      // never stay stuck on the target if the seek does not land where expected
      setTimeout(() => {
        if (seekTarget.current === target) seekTarget.current = null;
      }, 3000);
    }

    drag.current = null;
    setActive(false);
    paint();
  };

  const handlePointerCancel = () => {
    drag.current = null;
    setActive(false);
  };

  const label = (ref: React.MutableRefObject<HTMLSpanElement | null>) => (
    <Typography
      component="span"
      ref={ref}
      fontSize={13}
      fontWeight={500}
      sx={{
        opacity: active ? 0.9 : 0.6,
        whiteSpace: "nowrap",
        fontVariantNumeric: "tabular-nums",
        transition: "opacity .2s",
      }}
    />
  );

  const slider = (
    <Box
      id="timeSlider"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      sx={{
        width: "100%",
        // the touch area is much taller than the bar itself
        py: 1.5,
        cursor: "pointer",
        touchAction: "none",
        userSelect: "none",
        WebkitTapHighlightColor: "transparent",
      }}
    >
      <Box
        sx={{
          position: "relative",
          height: 7,
          borderRadius: 999,
          overflow: "hidden",
          bgcolor: active ? "rgba(255, 255, 255, .3)" : "rgba(255, 255, 255, .2)",
          transition: "background-color .25s ease",
        }}
      >
        <Box
          ref={fillRef}
          sx={{
            position: "absolute",
            inset: 0,
            bgcolor: colors.accent,
            opacity: active ? 1 : 0.65,
            transformOrigin: "left",
            transition: "opacity .25s ease",
            willChange: "transform",
          }}
          style={{ transform: "scaleX(0)" }}
        />
      </Box>
    </Box>
  );

  return xs ? (
    <Box sx={{ width: "100%", ...sx }}>
      {slider}
      <Box
        sx={{
          mt: -0.5,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        {label(elapsedRef)}
        {label(remainingRef)}
      </Box>
    </Box>
  ) : (
    <Stack
      direction="row"
      alignItems="center"
      gap={1.5}
      sx={{ width: { sm: "35vw" }, ...sx }}
    >
      {label(elapsedRef)}
      {slider}
      {label(remainingRef)}
    </Stack>
  );
};
