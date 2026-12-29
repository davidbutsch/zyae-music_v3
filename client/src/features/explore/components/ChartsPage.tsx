import {
  Content,
  DelayFade,
  LoadingBubblesPage,
  MobileNavHeader,
  RowHeader,
} from "@/components";
import { TracksList } from "@/features/tracks";
import { Typography, useMediaQuery } from "@mui/material";

import { RankedAlbumRow } from "./RankedAlbumRow";
import { theme } from "@/styles";
import { useAppNavigate } from "@/hooks";
import { useExploreFeed } from "../api/getExploreFeed";

/** albums shown on the Charts page; "More" has the whole chart */
const ALBUMS_SHOWN = 5;

/** a chart playlist's page, and playing on through it from one of its tracks */
const chartSource = (id: string, title: string) => {
  const queryParams = `?compressed=true&title=${encodeURIComponent(title)}`;
  return {
    moreUrl: `/playlist/${id}/${queryParams}`,
    queueSource: { title, id, queryParams, type: "playlist" as const },
  };
};

const ChartsContent = () => {
  const navigate = useAppNavigate();
  const { data: feed } = useExploreFeed();

  if (!feed) return <LoadingBubblesPage />;

  const { tracks, albums } = feed.charts;
  const topTracks = chartSource(tracks.id, "Top Tracks");

  return (
    <DelayFade
      in={Boolean(feed)}
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 5,
      }}
    >
      <TracksList
        title="Top Tracks"
        tracks={tracks.results}
        ranked
        queueSource={topTracks.queueSource}
        buttons={[{ variant: "more", moreUrl: topTracks.moreUrl }]}
      />
      <RowHeader
        title="Top Albums"
        buttons={[{ title: "more", onClick: () => navigate("/charts/albums") }]}
      >
        {albums.results.slice(0, ALBUMS_SHOWN).map((album) => (
          <RankedAlbumRow key={album.id} album={album} />
        ))}
      </RowHeader>
    </DelayFade>
  );
};

export const ChartsPage = () => {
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
        <MobileNavHeader head="Charts" fadeTrigger={{ y: 48 }} />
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
          Charts
        </Typography>
      )}
      <ChartsContent />
    </Content>
  );
};
