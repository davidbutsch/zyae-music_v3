import { CardSlider } from "@/components";
import { QueueSource } from "@/features/player";
import { Track } from "@/features/tracks";
import { SxProps } from "@mui/material";
import { VideoCard } from "./VideoCard";

type VideoSliderProps = {
  title: string;
  videos: Track[];
  /** where "More" goes: the videos as a song list */
  moreUrl?: string;
  queueSource?: QueueSource;
  onPlay?: (video: Track, i: number) => void;
  sx?: SxProps;
};

/** Music videos as a row of large thumbnails. */
export const VideoSlider = ({
  title,
  videos,
  moreUrl,
  queueSource,
  onPlay,
  sx,
}: VideoSliderProps) => (
  <CardSlider title={title} moreUrl={moreUrl} sx={sx}>
    {videos.map((video, i) => (
      <VideoCard
        key={video.id}
        video={video}
        queueSource={queueSource}
        onPlay={onPlay && (() => onPlay(video, i))}
      />
    ))}
  </CardSlider>
);
