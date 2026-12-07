import { Box, Stack, SxProps, Typography, useMediaQuery } from "@mui/material";
import { useEffect, useRef, useState } from "react";

import { useAppSelector } from "@/hooks";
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
};

// Apple Music style scrubber: a pill shaped bar without a thumb that grows while
// held. Dragging moves the position by how far the finger travels, starting from
// where it is, so touching anywhere on the bar never makes it jump. A mouse click
// still jumps to the clicked spot. The audio is only seeked when the drag ends.
export const PlayerSlider = ({ sx }: { sx?: SxProps }) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const audio = document.querySelector<HTMLAudioElement>("#audio");

  const { queue, activeQueueIndex, loadingAudio } = useAppSelector(
    (state) => state.player
  );
  const playingId = queue[activeQueueIndex]?.id;

  const [currentTime, setCurrentTime] = useState(audio?.currentTime || 0);
  const [duration, setDuration] = useState(audio?.duration || 0);
  // position shown while dragging, null when not dragging
  const [dragTime, setDragTime] = useState<number | null>(null);
  const drag = useRef<Drag | null>(null);

  // follow the audio every frame (React skips the render when nothing changed)
  useEffect(() => {
    let frame: number;

    const update = () => {
      if (audio) {
        setCurrentTime(audio.currentTime);
        setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
      }
      frame = requestAnimationFrame(update);
    };
    update();

    return () => cancelAnimationFrame(frame);
  }, [audio]);

  // a new track starts at 0, whatever the old position or an unfinished drag
  useEffect(() => {
    drag.current = null;
    setDragTime(null);
    setCurrentTime(0);
  }, [playingId]);

  if (!audio) return;

  // until the new track has loaded, the element can still report the old one
  const time = loadingAudio ? 0 : dragTime ?? currentTime;
  const total = loadingAudio ? 0 : duration;
  const progress = total > 0 ? Math.min(Math.max(time / total, 0), 1) : 0;

  const timeAt = (clientX: number) => {
    if (!drag.current || total <= 0) return 0;
    const dx = clientX - drag.current.startX;
    const t = drag.current.startTime + (dx / drag.current.width) * total;
    return Math.min(Math.max(t, 0), total);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (total <= 0 || drag.current) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const startTime =
      e.pointerType === "mouse"
        ? Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1) * total
        : time;

    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startTime,
      width: rect.width,
    };
    setDragTime(startTime);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== e.pointerId) return;
    setDragTime(timeAt(e.clientX));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== e.pointerId) return;

    const moved = e.clientX !== drag.current.startX;
    // a tap (no movement) on a touch screen leaves the position alone
    if (moved || e.pointerType === "mouse") audio.currentTime = timeAt(e.clientX);

    drag.current = null;
    setDragTime(null);
  };

  const handlePointerCancel = () => {
    drag.current = null;
    setDragTime(null);
  };

  const active = dragTime !== null;

  const label = (text: string) => (
    <Typography
      fontSize={13}
      fontWeight={500}
      sx={{
        opacity: active ? 0.9 : 0.6,
        whiteSpace: "nowrap",
        fontVariantNumeric: "tabular-nums",
        transition: "opacity .2s",
      }}
    >
      {text}
    </Typography>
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
        cursor: total > 0 ? "pointer" : "default",
        touchAction: "none",
        userSelect: "none",
        WebkitTapHighlightColor: "transparent",
      }}
    >
      <Box
        sx={{
          position: "relative",
          height: active ? 12 : 7,
          mx: active ? -0.5 : 0,
          borderRadius: 999,
          overflow: "hidden",
          bgcolor: "rgba(255, 255, 255, .2)",
          transition: "height .25s ease, margin .25s ease",
        }}
      >
        <Box
          sx={{
            position: "absolute",
            inset: 0,
            bgcolor: colors.accent,
            opacity: active ? 1 : 0.65,
            transformOrigin: "left",
            transform: `scaleX(${progress})`,
            transition: "opacity .25s ease",
            willChange: "transform",
          }}
        />
      </Box>
    </Box>
  );

  const remaining = `-${formatDuration(Math.max(total - time, 0))}`;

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
        {label(formatDuration(time))}
        {label(total > 0 ? remaining : "-:--")}
      </Box>
    </Box>
  ) : (
    <Stack
      direction="row"
      alignItems="center"
      gap={1.5}
      sx={{ width: { sm: "35vw" }, ...sx }}
    >
      {label(formatDuration(time))}
      {slider}
      {label(total > 0 ? remaining : "-:--")}
    </Stack>
  );
};
