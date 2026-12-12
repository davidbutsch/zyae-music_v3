import {
  Content,
  DelayFade,
  LoadingBubblesPage,
  MobileNavHeader,
} from "@/components";
import { Track } from "@/features/tracks";
import { VideoSlider } from "@/features/search/components/VideoSlider";
import { Typography, useMediaQuery } from "@mui/material";

import { AlbumCards } from "@/features/albums";
import { GenreCards } from "@/features/genres";
import { TopAlbum } from "../types";
import { theme } from "@/styles";
import { useExploreFeed } from "../api/getExploreFeed";

const TrendingTracks = ({
  tracks,
}: {
  tracks: { id: string; results: Track[] };
}) => {
  return (
    <VideoSlider
      videos={tracks.results}
      title="Trending Videos"
      queueSource={{
        title: "Trending",
        id: tracks.id,
        queryParams: "?compressed=true&title=Trending Videos",
        type: "playlist",
      }}
      moreUrl={`/playlist/${tracks.id}/?compressed=true&title=Trending Videos`}
    />
  );
};

export type AlbumRowProps = {
  album: TopAlbum;
};

const ExploreContent = () => {
  const { data: feed } = useExploreFeed();

  if (!feed) return <LoadingBubblesPage />;

  return (
    <DelayFade
      in={Boolean(feed)}
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 5,
      }}
    >
      <TrendingTracks tracks={feed.charts.tracks} />
      <GenreCards genres={feed.genres} title="Genres" moreUrl="../../genres" />
      <AlbumCards
        title="Trending Albums"
        albums={feed.charts.albums.results.slice(0, 10)}
        moreUrl="albums"
      />
    </DelayFade>
  );
};

export const ExplorePage = () => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  return (
    <Content
      sx={{
        position: "relative",
        pt: {
          xs: "calc(90px + 40px + env(safe-area-inset-top))",
          sm: 4,
        },
      }}
    >
      {xs ? (
        <MobileNavHeader head="Explore" fadeTrigger={{ y: 48 }} />
      ) : (
        <Typography
          fontSize={{ xs: 24, sm: 32 }}
          fontWeight={500}
          sx={{
            mb: 5,

            whiteSpace: "nowrap",
            textOverflow: "ellipsis",
            overflow: "hidden",

            "@supports(-webkit-line-clamp: 2)": {
              whiteSpace: "initial",
              display: "-webkit-box",
              WebkitLineClamp: "2",
              WebkitBoxOrient: "vertical",
            },
          }}
        >
          Explore
        </Typography>
      )}
      <ExploreContent />
    </Content>
  );
};
