import {
  CollectionHead,
  Content,
  DelayFade,
  FontIcon,
  LoadingBubblesPage,
  MobileHeader,
  PillRow,
  Playing,
  Spinner,
} from "@/components";
import {
  PlaylistDetails,
  useMoveInPlaylist,
  usePlaylist,
} from "@/features/playlists";
import {
  useSavePlaylist,
  useSavedStatus,
  useUnsaveItem,
} from "@/features/saved";
import { useAppNavigate, useAppSelector, useLeaveOnError } from "@/hooks";
import { Box, Button, Typography, useMediaQuery } from "@mui/material";
import { useLocation, useParams } from "react-router-dom";

import { MenuHeader } from "@/features/menus";
import { useMenu } from "@/features/menus/hooks/useMenu";
import { useQueue } from "@/features/player";
import {
  CollectionDownloadButton,
  isOffline,
  syncCollection,
  useCollectionDownloadOption,
} from "@/features/offline";
import { useEffect, useMemo, useState } from "react";
import {
  NoTracksMatch,
  PULL_SEARCH_PT,
  PullSearchBar,
  Track,
  TrackSearchDrawer,
  ReorderIcon,
  TracksList,
  searchedTracks,
  usePullSearch,
  useTracksGenres,
} from "@/features/tracks";
import { theme } from "@/styles";
import { insertIf } from "@/utils";
import { Playlist } from "../types";
import {
  AddToSavedTracksButton,
  AddToSavedTracksDrawer,
} from "./AddToSavedTracks";
import {
  GenreFilterChips,
  GenreSelection,
  filterByGenre,
  isFiltering,
} from "./GenreFilter";
import { ShareButton } from "./ShareButton";
import { MainstreamMeter } from "./MainstreamMeter";

/**
 * The genre and mood filter of Saved Tracks (liked tracks): the Filter pill opens its chips,
 * and the tracks listed (and shuffled) are the ones it keeps.
 */
type GenreFilter = {
  open: boolean;
  toggle: () => void;
  chips: React.ReactNode;
  /** the tracks it keeps: all of them until a genre is chosen */
  tracks: Track[];
  active: boolean;
};

const useGenreFilter = (playlist?: Playlist): GenreFilter => {
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<GenreSelection>({});

  const tracks = playlist?.tracks || [];
  const trackIds = useMemo(() => tracks.map((track) => track.id), [tracks]);
  const { data: genres, isLoading } = useTracksGenres(
    playlist?.id || "",
    trackIds,
    { enabled: open && !!playlist },
  );

  const active = open && isFiltering(selection);
  const filtered = useMemo(
    () => (active ? filterByGenre(tracks, genres, selection) : tracks),
    [active, tracks, genres, selection],
  );

  return {
    open,
    toggle: () => {
      setOpen((prev) => !prev);
      setSelection({});
    },
    chips: open && (
      <GenreFilterChips
        tracks={tracks}
        genres={genres}
        loading={isLoading}
        selection={selection}
        setSelection={setSelection}
      />
    ),
    tracks: filtered,
    active,
  };
};

// the user's playlists change as tracks are added, so they are counted as shown
const trackCountLabel = (playlist: Playlist) => {
  const count =
    playlist.id.length === 24 ? playlist.tracks.length : playlist.trackCount;
  return `${count} ${count === 1 ? "track" : "tracks"}`;
};

/** The search and delete pills' actions (their drawer and menu are the page's). */
type PlaylistActions = {
  onSearch?: (e: React.MouseEvent<HTMLElement>) => void;
  onDelete?: (e: React.MouseEvent<HTMLElement>) => void;
  /** opens the name and details drawer */
  onDetails?: (e: React.MouseEvent<HTMLElement>) => void;
  /** the tracks can be dragged into another order (see ReorderButton) */
  reordering?: boolean;
  onReorder?: () => void;
};

const PlaylistHead = ({
  playlist,
  genreFilter,
  actions,
}: {
  playlist: Playlist;
  genreFilter?: GenreFilter;
  actions?: PlaylistActions;
}) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  return (
    <CollectionHead
      cover={playlist.thumbnails[playlist.thumbnails.length - 1].url}
      banner={playlist.banner}
      title={playlist.title}
      palette={playlist.palette}
      // phones: who made it, with the count; elsewhere the count and its details
      sub={
        xs
          ? `${
              playlist.author?.name
                ? `Playlist by ${playlist.author.name} • `
                : ""
            }${trackCountLabel(playlist)}`
          : undefined
      }
      details={
        <>
          {trackCountLabel(playlist)}
          {/* durations and years only exist for YouTube's playlists */}
          {playlist.duration &&
            // Zyae's own playlists store a placeholder for it
            playlist.duration !== "not implemented" &&
            ` • ${playlist.duration}`}
          {playlist.year && ` • ${playlist.year}`}
        </>
      }
      // not always square
      coverSx={{ height: "auto", aspectRatio: "auto" }}
    >
      <PlaylistOptions
        playlist={playlist}
        genreFilter={genreFilter}
        actions={actions}
      />
      {genreFilter?.chips}
    </CollectionHead>
  );
};

const SaveButton = ({ playlist }: { playlist: Playlist }) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const user = useAppSelector((state) => state.user);

  const saved = useSavedStatus(playlist.id);
  const savePlaylistMutation = useSavePlaylist();
  const unsaveMutation = useUnsaveItem();

  return (
    <Button
      sx={{ px: 2, gap: 1.5 }}
      variant="translucent"
      disabled={!!playlist.author?.id && user?._id == playlist.author.id}
      onClick={() => {
        saved
          ? unsaveMutation.mutate(playlist.id)
          : savePlaylistMutation.mutate(playlist);
      }}
    >
      <FontIcon icon={`zi-${saved ? "saved-solid" : "save"}`} />
      {saved ? "saved" : "save"}
    </Button>
  );
};

/**
 * Switches the track list to reordering (each track gets a handle that drags it) and
 * back.
 */
const ReorderButton = ({
  reordering,
  onReorder,
}: {
  reordering?: boolean;
  onReorder?: () => void;
}) => (
  <Button
    onClick={onReorder}
    aria-pressed={!!reordering}
    sx={{ px: 2, gap: 1.5 }}
    variant="translucent"
  >
    {reordering ? <FontIcon icon="fi-rr-check" /> : <ReorderIcon size={16} />}
    {reordering ? "Done" : "Reorder"}
  </Button>
);

const PlaylistOptions = ({
  playlist,
  genreFilter,
  actions: { onSearch, onDelete, onDetails, reordering, onReorder } = {},
}: {
  playlist: Playlist;
  genreFilter?: GenreFilter;
  actions?: PlaylistActions;
}) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));
  const { playQueue, status } = useQueue({
    // filtered by genre, the tracks it keeps are shuffled
    tracks: genreFilter?.active ? genreFilter.tracks : undefined,
    queueSource: {
      id: playlist.id,
      title: playlist.title,
      type: "playlist",
      ...(playlist.radio && { label: "Radio" }),
    },
    options: {
      shuffle: true,
      fixedIndex: undefined,
    },
  });

  const { queueSource, isPlaying, options } = useAppSelector(
    (state) => state.player,
  );

  const user = useAppSelector((state) => state.user);

  const shuffleActive =
    isPlaying &&
    queueSource.id &&
    queueSource.id == playlist.id &&
    options.shuffle;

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
      {playlist.userAccess.includes("edit:metadata") ? (
        <>
          {onReorder && (
            <ReorderButton reordering={reordering} onReorder={onReorder} />
          )}
          {/* phones have it in the ⋮ menu */}
          {!xs && reordering && onDetails && (
            <Button
              sx={{ px: 2, gap: 1.5 }}
              variant="translucent"
              onClick={onDetails}
            >
              <FontIcon icon="fi-rr-edit" />
              Name & details
            </Button>
          )}
        </>
      ) : user?.tracksId == playlist.id ? (
        // Saved Tracks can't be saved: it adds tracks instead
        <AddToSavedTracksButton playlist={playlist} />
      ) : (
        <SaveButton playlist={playlist} />
      )}
      {genreFilter && (
        <Button
          sx={{ px: 2, gap: 1.5 }}
          variant="translucent"
          onClick={genreFilter.toggle}
          aria-pressed={genreFilter.open}
        >
          <FontIcon icon={genreFilter.open ? "fi-sr-filter" : "fi-rr-filter"} />
          Filter
        </Button>
      )}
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
      <ShareButton
        title={playlist.title}
        thumbnail={playlist.thumbnails[0]?.url}
      />
      <CollectionDownloadButton item={playlist} type="playlist" />
      {onDelete && (
        <Button
          sx={{ px: 2, gap: 1.5 }}
          variant="translucent"
          onClick={onDelete}
        >
          <FontIcon icon="fi-rr-trash" />
          Delete
        </Button>
      )}
    </PillRow>
  );
};

const PlaylistContent = ({
  playlist,
  query,
  actions,
}: {
  playlist?: Playlist;
  /** searched for in the bar at the top: only the tracks that match are shown */
  query?: string;
  actions?: PlaylistActions;
}) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const location = useLocation();
  const queryParams = new URLSearchParams(location.search);

  // only Saved Tracks (the liked tracks) is filtered by genre
  const tracksId = useAppSelector((state) => state.user?.tracksId);
  const genreFilter = useGenreFilter(playlist);

  // reordering: the tracks have handles that drag them (see ReorderButton)
  const [reordering, setReordering] = useState(false);
  const moveMutation = useMoveInPlaylist(playlist?.id || "");

  if (!playlist) return <LoadingBubblesPage />;
  const canReorder = playlist.userAccess.includes("edit:tracks");

  const filterable = !!tracksId && tracksId == playlist.id;
  const title = queryParams.get("title") || playlist.title;

  const compressed =
    playlist.compressed || queryParams.get("compressed") === "true";

  const listed = filterable ? genreFilter.tracks : playlist.tracks;
  const results = searchedTracks(listed, query);

  return (
    <DelayFade
      in={Boolean(playlist)}
      sx={{
        pt:
          xs && compressed
            ? results
              ? PULL_SEARCH_PT
              : "calc(48px + env(safe-area-inset-top))"
            : 0,
        // few results do not shrink the page, which would move it under the finger
        minHeight: results ? "150vh" : undefined,

        display: "flex",
        flexDirection: "column",
        gap: 5,
      }}
    >
      {!compressed && (
        <PlaylistHead
          playlist={playlist}
          genreFilter={filterable ? genreFilter : undefined}
          // Saved Tracks is never deleted
          actions={
            filterable
              ? { onSearch: actions?.onSearch }
              : {
                  ...actions,
                  reordering: canReorder && reordering,
                  onReorder: canReorder
                    ? () => setReordering((r) => !r)
                    : undefined,
                }
          }
        />
      )}
      {!xs && compressed && (
        <Typography
          fontSize={{ xs: 24, sm: 32 }}
          fontWeight={500}
          sx={{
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
          {title || playlist.title}
        </Typography>
      )}
      {playlist.radio?.mainstream && (
        <MainstreamMeter mainstream={playlist.radio.mainstream} />
      )}
      {results?.length === 0 && <NoTracksMatch query={query || ""} />}
      <TracksList
        queueSource={{
          id: playlist.id,
          title: title,
          type: "playlist",
          queryParams: location.search,
          ...(playlist.radio && { label: "Radio" }),
        }}
        variant="playlist"
        tracks={results || listed}
        // filtered by genre, the tracks it keeps are the queue
        localQueue={filterable && genreFilter.active ? listed : undefined}
        onMove={
          // results are not where the tracks are in the playlist
          canReorder && reordering && !filterable && !results
            ? (from, to) =>
                moveMutation.mutate({
                  trackId: playlist.tracks[from].id,
                  from,
                  to,
                })
            : undefined
        }
        sx={{
          mt: { xs: results && compressed ? 0 : -5, sm: "inherit" },
        }}
      />
    </DelayFade>
  );
};

export const PlaylistPage = () => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const location = useLocation();
  const queryParams = new URLSearchParams(location.search);

  const editPlaylistMenu = useMenu({ variant: xs ? "sheet" : "popup" });
  const deletePlaylistMenu = useMenu({ variant: xs ? "sheet" : "popup" });
  const addTracksMenu = useMenu({ variant: xs ? "sheet" : "popup" });
  const searchMenu = useMenu({ variant: xs ? "sheet" : "popup" });

  const { playlistId } = useParams();
  if (!playlistId) return;
  const pullSearch = usePullSearch(playlistId);

  const { data: playlist, isError } = usePlaylist(playlistId);
  // some of YouTube's playlists come without an author
  const playlistSub = playlist?.author?.name
    ? `Playlist • ${playlist.author.name}`
    : "Playlist";
  useLeaveOnError(isError, "Couldn't load this playlist");

  // downloaded: its download follows the playlist as loaded now (tracks come and go)
  useEffect(() => {
    if (playlist && !isOffline()) syncCollection(playlist, "playlist");
  }, [playlist]);
  const downloadOption = useCollectionDownloadOption(playlist, "playlist");

  const compressed =
    playlist?.compressed || queryParams.get("compressed") === "true";

  const user = useAppSelector((state) => state.user);
  const saved = useSavedStatus(playlistId);
  const savePlaylistMutation = useSavePlaylist();
  const unsaveMutation = useUnsaveItem();

  const navigate = useAppNavigate();

  // Saved Tracks can't be saved: it adds tracks instead
  const isSavedTracks = !!user?.tracksId && user.tracksId == playlistId;

  return (
    <Content
      sx={{
        position: "relative",
        pt: xs ? "48px !important" : undefined,
      }}
    >
      <editPlaylistMenu.Element {...editPlaylistMenu.elementProps}>
        <PlaylistDetails playlist={playlist} close={editPlaylistMenu.close} />
      </editPlaylistMenu.Element>
      {isSavedTracks && playlist && (
        <AddToSavedTracksDrawer playlist={playlist} menu={addTracksMenu} />
      )}
      {playlist && (
        <TrackSearchDrawer
          menu={searchMenu}
          head={queryParams.get("title") || playlist.title}
          sub={playlistSub}
          thumbnail={playlist.thumbnails[playlist.thumbnails.length - 1]?.url}
          tracks={playlist.tracks}
          queueSource={{
            id: playlist.id,
            title: queryParams.get("title") || playlist.title,
            type: "playlist",
            queryParams: location.search,
            ...(playlist.radio && { label: "Radio" }),
          }}
        />
      )}
      <deletePlaylistMenu.Element
        {...deletePlaylistMenu.elementProps}
        header={<MenuHeader head="Confirm operation" />}
      >
        <Box
          sx={{
            p: 2,

            display: "flex",
            flexDirection: "column",
          }}
        >
          <Typography variant="subtitle1">
            Are you sure you want to delete "{playlist?.title}"?
          </Typography>
          <Typography variant="subtitle2" sx={{ opacity: 0.6 }}>
            This playlist will be deleted and removed from your profile.
          </Typography>

          <Box
            sx={{
              p: 2,
              pt: 5,

              display: "flex",
              gap: 1,
            }}
          >
            <Button
              sx={{ ml: "auto" }}
              color="primary"
              variant="translucent"
              onClick={deletePlaylistMenu.close}
            >
              Cancel
            </Button>
            <Button
              onClick={() =>
                unsaveMutation.mutate(playlistId, {
                  onSuccess: () => navigate("/saved"),
                })
              }
            >
              Continue
            </Button>
          </Box>
        </Box>
      </deletePlaylistMenu.Element>
      {xs && (
        <MobileHeader
          head={queryParams.get("title") || playlist?.title || ""}
          fadeTrigger={{
            y: !compressed ? window.innerHeight * 0.3 : 1,
            fadeHeadY: !compressed ? window.innerHeight * 0.3 : undefined,
          }}
          options={
            !compressed
              ? {
                  headerOptions: {
                    type: "playlist",
                    head: playlist?.title,
                    sub: playlistSub,
                    thumbnail: playlist?.thumbnails[0].url,
                  },
                  items: [
                    {
                      icon: "fi-rr-search",
                      title: "Search",
                      onClick: searchMenu.open,
                    },
                    isSavedTracks
                      ? {
                          icon: "fi-rr-plus",
                          title: "Add tracks",
                          onClick: addTracksMenu.open,
                        }
                      : {
                          icon: saved ? "zi-saved-solid" : "zi-save",
                          title: saved ? "Remove from Saved" : "Add to Saved",
                          disabled:
                            !!playlist?.author?.id &&
                            user?._id == playlist.author.id,
                          onClick: saved
                            ? () => unsaveMutation.mutate(playlistId)
                            : () => savePlaylistMutation.mutate(playlist),
                        },
                    downloadOption,
                    {
                      icon: "zi-share",
                      title: "Share",
                      onClick: () =>
                        navigator.share({
                          url: window.location.href,
                        }),
                    },
                    ...insertIf(
                      playlist?.userAccess.includes("edit:metadata") || false,
                      {
                        icon: "fi-rr-edit",
                        title: "Name & details",
                        onClick: editPlaylistMenu.open,
                      },
                    ),
                    ...insertIf(
                      playlist?.userAccess.includes("delete") || false,
                      {
                        icon: "fi-rr-trash",
                        title: "Delete",
                        onClick: deletePlaylistMenu.open,
                      },
                    ),
                  ],
                }
              : undefined
          }
          sx={{
            "&:before": {
              transition: !compressed ? ".3s" : "0s",
            },
          }}
        />
      )}
      {xs && playlist && (
        <PullSearchBar
          search={pullSearch}
          headerFadeY={!compressed ? window.innerHeight * 0.3 : 1}
        />
      )}
      <PlaylistContent
        playlist={playlist}
        query={xs ? pullSearch.query : undefined}
        actions={{
          onSearch: searchMenu.open,
          onDelete: playlist?.userAccess.includes("delete")
            ? deletePlaylistMenu.open
            : undefined,
          onDetails: playlist?.userAccess.includes("edit:metadata")
            ? editPlaylistMenu.open
            : undefined,
        }}
      />
    </Content>
  );
};
