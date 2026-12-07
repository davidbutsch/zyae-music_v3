import {
  Content,
  DelayFade,
  LoadingBubblesPage,
  MobileHeader,
} from "@/components";
import { Typography, useMediaQuery } from "@mui/material";

import { RankedAlbumRow } from "./RankedAlbumRow";
import { TopAlbum } from "../types";
import { theme } from "@/styles";
import { useExploreFeed } from "../api/getExploreFeed";

const TrendingAlbumsContent = ({ albums }: { albums?: TopAlbum[] }) => {
  if (!albums) return <LoadingBubblesPage />;

  return (
    <DelayFade in={Boolean(albums)}>
      {albums.map((album) => (
        <RankedAlbumRow key={album.id} album={album} />
      ))}
    </DelayFade>
  );
};

export const TrendingAlbumsPage = () => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const { data: feed } = useExploreFeed();

  return (
    <Content
      sx={{
        position: "relative",
        pt: xs
          ? "calc(48px + 8px + env(safe-area-inset-top)) !important"
          : undefined,
      }}
    >
      {xs ? (
        <MobileHeader
          head="Trending Albums"
          fadeTrigger={{
            y: 1,
          }}
        />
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
          Trending Albums
        </Typography>
      )}
      <TrendingAlbumsContent albums={feed?.charts.albums.results} />
    </Content>
  );
};
