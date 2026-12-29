import { FontIcon, ProgressiveImage, ExplicitIcon } from "@/components";
import { ArtistText } from "@/features/artists";
import { QueueSource, useQueue } from "@/features/player";
import { Track, TrackOptionsButton } from "@/features/tracks";
import { theme } from "@/styles";
import { Box, Stack, SxProps, Typography, useMediaQuery } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import { previewSrc } from "./videoPreview";

type VideoCardProps = {
  video: Track;
  /** what plays it also records it (a search history entry) */
  onPlay?: () => void;
  /** what plays on after it (without, tracks like it) */
  queueSource?: QueueSource;
  /**
   * On touch screens (no hover): plays its preview while this is set (its row sets it
   * on the card most in view).
   */
  previewing?: boolean;
  /** on touch screens: how much of its thumbnail is in view (0-1), as that changes */
  onInView?: (ratio: number) => void;
  sx?: SxProps;
};

/** A music video as a wide card: its 16:9 thumbnail, title, artists and options. */
export const VideoCard = ({
  video,
  onPlay,
  queueSource,
  previewing: previewingHere,
  onInView,
  sx,
}: VideoCardProps) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));
  const { playQueue } = useQueue({ queueSource });

  // a preview of the video over its thumbnail: while hovered, or (on touch screens)
  // while its row has it previewing. Shown once it plays, so the thumbnail stays till then.
  const canHover = useMediaQuery("(hover: hover) and (pointer: fine)");
  const [hovered, setHovered] = useState(false);
  const previewing = canHover ? hovered : !!previewingHere;
  const [playingPreview, setPlayingPreview] = useState(false);
  const thumbnailRef = useRef<HTMLDivElement>(null);
  const onInViewRef = useRef(onInView);
  onInViewRef.current = onInView;
  useEffect(() => {
    const thumbnail = thumbnailRef.current;
    if (canHover || !thumbnail) return;
    const observer = new IntersectionObserver(
      ([entry]) => onInViewRef.current?.(entry.intersectionRatio),
      { threshold: [0, 0.25, 0.5, 0.6, 0.75, 0.9, 1] }
    );
    observer.observe(thumbnail);
    return () => observer.disconnect();
  }, [canHover]);
  useEffect(() => {
    if (!previewing) setPlayingPreview(false);
  }, [previewing]);

  const play = () => {
    onPlay?.();
    playQueue(video);
  };

  return (
    <Stack
      sx={{
        width: { xs: "80%", sm: 320 },
        maxWidth: 360,

        ...(xs
          ? {
              "& .thumbnail:active": {
                transform: "scale(.975)",
                opacity: 0.5,
              },
            }
          : // hovering plays its preview instead of dimming it
            {}),

        ...sx,
      }}
    >
      <Box
        ref={thumbnailRef}
        className="thumbnail"
        onClick={play}
        onMouseEnter={() => canHover && setHovered(true)}
        onMouseLeave={() => canHover && setHovered(false)}
        sx={{
          position: "relative",
          cursor: "pointer",
          transition: ".3s",
        }}
      >
        <ProgressiveImage
          src={video.thumbnails[video.thumbnails.length - 1].url}
          sx={{
            display: "block",
            width: "100%",
            aspectRatio: "16 / 9",
            objectFit: "cover",
            borderRadius: 1 / 2,
          }}
        />
        {previewing && (
          <Box
            component="video"
            src={previewSrc(video)}
            // React sets `muted` only as a property: iOS plays a video by itself only
            // with the attribute, set before it starts
            ref={(el: HTMLVideoElement | null) => {
              if (!el || el.hasAttribute("muted")) return;
              el.muted = true;
              el.defaultMuted = true;
              el.setAttribute("muted", "");
              el.play().catch(() => {});
            }}
            muted
            autoPlay
            loop
            playsInline
            preload="auto"
            onPlaying={() => setPlayingPreview(true)}
            sx={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              borderRadius: 1 / 2,
              pointerEvents: "none",
              opacity: playingPreview ? 1 : 0,
              transition: "opacity .4s",
            }}
          />
        )}
      </Box>
      <Stack direction="row" alignItems="center" mt={1}>
        <Box
          onClick={play}
          sx={{
            flex: 1,
            minWidth: 0,
            cursor: "pointer",
            "& p": {
              overflow: "hidden",
              whiteSpace: "nowrap",
              textOverflow: "ellipsis",
            },
          }}
        >
          <Typography fontWeight={500}>
            {video.title}
            {video.isExplicit && (
              <ExplicitIcon sx={{ px: 1 }} />
            )}
          </Typography>
          <Typography color="text.secondary" fontSize={14}>
            <ArtistText artists={video.artists} />
          </Typography>
        </Box>
        <TrackOptionsButton track={video} />
      </Stack>
    </Stack>
  );
};
