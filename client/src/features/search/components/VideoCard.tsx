import { FontIcon, ProgressiveImage, ExplicitIcon } from "@/components";
import { ArtistText } from "@/features/artists";
import { QueueSource, useQueue } from "@/features/player";
import { Track, TrackOptionsButton } from "@/features/tracks";
import { theme } from "@/styles";
import { Box, Stack, SxProps, Typography, useMediaQuery } from "@mui/material";

type VideoCardProps = {
  video: Track;
  /** what plays it also records it (a search history entry) */
  onPlay?: () => void;
  /** what plays on after it (without, songs like it) */
  queueSource?: QueueSource;
  sx?: SxProps;
};

/** A music video as a wide card: its 16:9 thumbnail, title, artists and options. */
export const VideoCard = ({
  video,
  onPlay,
  queueSource,
  sx,
}: VideoCardProps) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));
  const { playQueue } = useQueue({ queueSource });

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
          : {
              "& .thumbnail:hover": {
                opacity: 0.75,
              },
            }),

        ...sx,
      }}
    >
      <Box
        className="thumbnail"
        onClick={play}
        sx={{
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
