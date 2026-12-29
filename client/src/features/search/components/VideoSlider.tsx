import { Box } from "@mui/material";
import { CardSlider } from "@/components";
import { useCallback, useEffect, useRef, useState } from "react";
import { prefetchPreviews } from "./videoPreview";
import { QueueSource } from "@/features/player";
import { Track } from "@/features/tracks";
import { SxProps } from "@mui/material";
import { VideoCard } from "./VideoCard";

type VideoSliderProps = {
  title: string;
  videos: Track[];
  /** where "More" goes: the videos as a track list */
  moreUrl?: string;
  queueSource?: QueueSource;
  onPlay?: (video: Track, i: number) => void;
  sx?: SxProps;
};

/** how many of a row's first videos have their previews fetched once it is in view */
const PREFETCHED = 3;

/**
 * Music videos as a row of large thumbnails. Hovering one plays a preview of it; on
 * touch screens the one most in view plays its preview (swiping to the next plays
 * that one). The first few previews are fetched as soon as the row comes into view,
 * and the next ones ahead of the swipes, so they start at once.
 */
export const VideoSlider = ({
  title,
  videos,
  moreUrl,
  queueSource,
  onPlay,
  sx,
}: VideoSliderProps) => {
  const ref = useRef<HTMLDivElement>(null);

  // touch screens: how much of each card is in view; the one most in view (at least
  // 60% of it, so none while the row is scrolled away) plays its preview
  const ratios = useRef<number[]>([]);
  const [active, setActive] = useState(-1);
  const inView = useCallback((i: number, ratio: number) => {
    ratios.current[i] = ratio;
    let best = -1;
    ratios.current.forEach((r, j) => {
      if (r >= 0.6 && (best < 0 || r > ratios.current[best] + 0.01)) best = j;
    });
    setActive(best);
  }, []);
  useEffect(() => {
    if (active >= 0) prefetchPreviews(videos.slice(active + 1, active + 3));
  }, [active, videos]);

  useEffect(() => {
    const row = ref.current;
    if (!row || !videos.length) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        prefetchPreviews(videos.slice(0, PREFETCHED));
        observer.disconnect();
      },
      // a little before it scrolls into view
      { rootMargin: "200px" }
    );
    observer.observe(row);
    return () => observer.disconnect();
  }, [videos]);

  return (
    <Box ref={ref}>
      <CardSlider title={title} moreUrl={moreUrl} sx={sx}>
        {videos.map((video, i) => (
          <VideoCard
            key={video.id}
            video={video}
            queueSource={queueSource}
            onPlay={onPlay && (() => onPlay(video, i))}
            previewing={i == active}
            onInView={(ratio) => inView(i, ratio)}
          />
        ))}
      </CardSlider>
    </Box>
  );
};
