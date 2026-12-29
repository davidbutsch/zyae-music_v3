import { Album, AlbumCards, useAlbum } from "@/features/albums";
import { ArtistLink, ArtistText } from "@/features/artists";
import { Button, Typography, useMediaQuery } from "@mui/material";
import {
  CollectionHead,
  Content,
  DelayFade,
  FontIcon,
  LoadingBubblesPage,
  MobileHeader,
  Playing,
  Spinner,
} from "@/components";
import { useAppSelector, useLeaveOnError } from "@/hooks";
import { useSaveAlbum, useSavedStatus, useUnsaveItem } from "@/features/saved";

import { DescriptionBox } from "@/components";
import {
  NoTracksMatch,
  PullSearchBar,
  TrackSearchDrawer,
  TracksList,
  searchedTracks,
  usePullSearch,
} from "@/features/tracks";
import { useMenu } from "@/features/menus/hooks/useMenu";
import { theme } from "@/styles";
import { useParams } from "react-router-dom";
import { useQueue } from "@/features/player";
import {
  CollectionDownloadButton,
  isOffline,
  syncCollection,
  useCollectionDownloadOption,
} from "@/features/offline";
import { useEffect } from "react";
import { PillRow } from "@/components";
import { ShareButton } from "@/features/playlists";

const AlbumHead = ({
  album,
  onSearch,
}: {
  album: Album;
  onSearch?: (e: React.MouseEvent<HTMLElement>) => void;
}) => (
  <CollectionHead
    cover={album.thumbnails[album.thumbnails.length - 1].url}
    title={album.title}
    palette={album.palette}
    sub={
      <ArtistLink
        sx={{ whiteSpace: "wrap" }}
        beforeText={`${album.type} by `}
        artists={album.artists}
      />
    }
    details={`${album.trackCount} ${
      album.trackCount > 1 ? "tracks" : "track"
    } • ${album.duration} • ${album.year}`}
  >
    <AlbumOptions album={album} onSearch={onSearch} />
  </CollectionHead>
);

const SaveButton = ({ album }: { album: Album }) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const saved = useSavedStatus(album.id);
  const saveAlbumMutation = useSaveAlbum();
  const unsaveMutation = useUnsaveItem();

  return (
    <Button
      sx={{ px: 2, gap: 1.5 }}
      variant="translucent"
      onClick={() => {
        saved
          ? unsaveMutation.mutate(album.id)
          : saveAlbumMutation.mutate(album);
      }}
    >
      <FontIcon icon={`zi-${saved ? "saved-solid" : "save"}`} />
      {saved ? "saved" : "save"}
    </Button>
  );
};

const AlbumOptions = ({
  album,
  onSearch,
}: {
  album: Album;
  onSearch?: (e: React.MouseEvent<HTMLElement>) => void;
}) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const { playQueue, status } = useQueue({
    queueSource: {
      id: album.id,
      title: album.title,
      type: "album",
    },
    options: {
      shuffle: true,
      fixedIndex: undefined,
    },
  });

  const { queueSource, isPlaying, options } = useAppSelector(
    (state) => state.player,
  );

  const shuffleActive =
    isPlaying && queueSource.id == album.id && options.shuffle;

  return (
    <PillRow align="start" sx={{ mt: { xs: 1, sm: 0 } }}>
      <Button
        sx={{ px: 2, gap: 1.5 }}
        variant="translucent"
        onClick={() => playQueue()}
      >
        {status == "loading" ? (
          <Spinner size={16} />
        ) : shuffleActive ? (
          <Playing />
        ) : (
          <FontIcon icon="fi fi-rr-shuffle" />
        )}
        Shuffle
      </Button>
      <SaveButton album={album} />
      {/* phones pull the page down for it (see PullSearchBar) */}
      {!xs && onSearch && (
        <Button
          sx={{ px: 2, gap: 1.5 }}
          variant="translucent"
          onClick={onSearch}
        >
          <FontIcon icon="fi-rr-search" />
          Search
        </Button>
      )}
      <ShareButton title={album.title} thumbnail={album.thumbnails[0]?.url} />
      <CollectionDownloadButton item={album} type="album" />
    </PillRow>
  );
};

const AlbumContent = ({
  album,
  query,
  onSearch,
}: {
  album?: Album;
  /** searched for in the bar at the top: only the tracks that match are shown */
  query?: string;
  onSearch?: (e: React.MouseEvent<HTMLElement>) => void;
}) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  if (!album) return <LoadingBubblesPage />;

  const results = searchedTracks(album.tracks, query);

  return (
    <DelayFade
      in={Boolean(album)}
      sx={{
        // few results do not shrink the page, which would move it under the finger
        minHeight: results ? "150vh" : undefined,

        display: "flex",
        flexDirection: "column",
        gap: 5,
      }}
    >
      <AlbumHead album={album} onSearch={onSearch} />
      {results?.length === 0 && <NoTracksMatch query={query || ""} />}
      <TracksList
        queueSource={{
          id: album.id,
          title: album.title,
          type: "album",
        }}
        variant="album"
        tracks={results || album.tracks}
        sx={{
          mt: { xs: -5, sm: "inherit" },
        }}
      />
      {album.otherVersions && (
        <AlbumCards
          title="Other Versions"
          carousel={false}
          albums={album.otherVersions}
        />
      )}
      {album.description && (
        <DescriptionBox
          head={album.title}
          sub={`${album.trackCount} ${
            album.trackCount > 1 ? "tracks" : "track"
          } • ${album.duration} • ${album.year}`}
          text={album.description}
          palette={album.palette}
          thumbnail={album.thumbnails[album.thumbnails.length - 1].url}
        />
      )}
      {!album.description && xs && (
        <Typography
          color="text.secondary"
          align="center"
          mt={{ xs: -1, sm: -2 }}
        >
          {album.trackCount} {album.trackCount > 1 ? "tracks" : "track"} •{" "}
          {album.duration} • {album.year}
        </Typography>
      )}
    </DelayFade>
  );
};

export const AlbumPage = () => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const { albumId } = useParams();
  if (!albumId) return;
  const { data: album, isError } = useAlbum(albumId);
  useLeaveOnError(isError, "Couldn't load this album");

  // downloaded: its download follows the album as loaded now
  useEffect(() => {
    if (album && !isOffline()) syncCollection(album, "album");
  }, [album]);
  const downloadOption = useCollectionDownloadOption(album, "album");

  const saved = useSavedStatus(album?.id);
  const saveAlbumMutation = useSaveAlbum();
  const unsaveMutation = useUnsaveItem();
  const searchMenu = useMenu({ variant: xs ? "sheet" : "popup" });
  const pullSearch = usePullSearch(albumId);

  return (
    <Content
      sx={{
        position: "relative",
        pt: "48px !important",
      }}
    >
      {album && (
        <TrackSearchDrawer
          menu={searchMenu}
          head={album.title}
          sub={`${album.type} • ${ArtistText({ artists: album.artists })}`}
          thumbnail={album.thumbnails[album.thumbnails.length - 1]?.url}
          tracks={album.tracks}
          queueSource={{ id: album.id, title: album.title, type: "album" }}
        />
      )}
      {xs && (
        <MobileHeader
          head={album?.title || ""}
          fadeTrigger={{
            y: window.innerHeight * 0.3,
            fadeHeadY: window.innerHeight * 0.3,
          }}
          options={{
            headerOptions: {
              type: "album",
              head: album?.title,
              sub: `${album?.type} • ${ArtistText({
                artists: album?.artists,
              })}`,
              thumbnail: album?.thumbnails[0].url,
            },
            items: [
              {
                icon: "fi-rr-search",
                title: "Search",
                onClick: searchMenu.open,
              },
              {
                icon: saved ? "zi-saved-solid" : "zi-save",
                title: saved ? "Remove from Saved" : "Add to Saved",
                onClick: saved
                  ? () => unsaveMutation.mutate(albumId)
                  : () => saveAlbumMutation.mutate(album),
              },
              downloadOption,
              {
                icon: "zi-share",
                title: "Share",
                onClick: () => navigator.share({ url: window.location.href }),
              },
            ],
          }}
          sx={{
            "&:before": {
              transition: ".3s",
            },
          }}
        />
      )}
      {xs && album && (
        <PullSearchBar
          search={pullSearch}
          headerFadeY={window.innerHeight * 0.3}
        />
      )}
      <AlbumContent
        album={album}
        query={xs ? pullSearch.query : undefined}
        onSearch={searchMenu.open}
      />
    </Content>
  );
};
