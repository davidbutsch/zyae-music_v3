import { Box, Button, Stack, Typography } from "@mui/material";
import { useQueries } from "@tanstack/react-query";
import { useState } from "react";

import {
  FontIcon,
  ProgressiveImage,
  Spinner,
} from "@/components";
import { ArtistText } from "@/features/artists";
import { MenuHeader } from "@/features/menus/components/MenuHeader";
import { useMenu } from "@/features/menus/hooks/useMenu";
import { useSaved } from "@/features/saved/api/getSaved";
import type { Track } from "@/features/tracks";
import { useAppSelector } from "@/hooks";

import { getPlaylist, useAddToPlaylist, useRemoveFromPlaylist } from "../api";
import { Playlist } from "../types";

/**
 * The drawer for putting a track in, or taking it out of, the user's playlists:
 * Saved Tracks first, then every playlist of theirs they can add tracks to.
 * Open it with the menu passed in (from useMenu).
 */
export const PlaylistPicker = ({
  track,
  menu,
}: {
  track?: Track;
  menu: ReturnType<typeof useMenu>;
}) => {
  // the playlists load the first time it opens, and stay for the close animation
  const [opened, setOpened] = useState(false);
  if (menu.isOpen && !opened) setOpened(true);

  return (
    // The drawer is drawn elsewhere on the page, but its clicks still bubble up
    // through the component tree: they must not reach a track row around it.
    <span onClick={(e) => e.stopPropagation()}>
      <menu.Element
        {...menu.elementProps}
        header={
          <MenuHeader
            head="Save to playlist"
            sub={
              track &&
              `${track.title} • ${ArtistText({ artists: track.artists })}`
            }
            thumbnail={track?.thumbnails[0].url}
          />
        }
      >
        {opened && track && <PlaylistOptions track={track} />}
      </menu.Element>
    </span>
  );
};

const PlaylistOptions = ({ track }: { track: Track }) => {
  const user = useAppSelector((state) => state.user);
  const { data: saved, isLoading: savedLoading } = useSaved({
    enabled: !!user,
  });

  // the user's own playlists have database ids; saved YouTube playlists can't change
  const ids = user
    ? [
        user.tracksId,
        ...(saved || [])
          .filter(
            (item) =>
              item.type === "playlist" &&
              item.id.length === 24 &&
              item.id !== user.tracksId
          )
          .map((item) => item.id),
      ]
    : [];

  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: ["playlist", id],
      queryFn: () => getPlaylist(id),
    })),
  });

  if (!user)
    return (
      <Typography sx={{ p: 3, opacity: 0.6 }}>
        Sign in to save tracks to playlists
      </Typography>
    );

  if (savedLoading || results.some((result) => result.isLoading))
    return (
      <Box sx={{ py: 4, display: "flex", justifyContent: "center" }}>
        <Spinner />
      </Box>
    );

  const playlists = results
    .map((result) => result.data)
    .filter(
      (playlist): playlist is Playlist =>
        !!playlist && playlist.userAccess.includes("edit:tracks")
    );

  return (
    <Stack sx={{ py: 1.5, gap: 1 }}>
      {playlists.map((playlist) => (
        <PlaylistOption key={playlist.id} playlist={playlist} track={track} />
      ))}
    </Stack>
  );
};

const PlaylistOption = ({
  playlist,
  track,
}: {
  playlist: Playlist;
  track: Track;
}) => {
  const add = useAddToPlaylist(playlist.id);
  const remove = useRemoveFromPlaylist(playlist.id);

  const inPlaylist = playlist.tracks.some((t) => t.id === track.id);
  const count = playlist.tracks.length;

  return (
    <Button
      // stays open: tracks often go in more than one playlist
      onClick={() => {
        if (inPlaylist) remove.mutate(track.id);
        else add.mutate(track);
      }}
      fullWidth
      sx={{
        // the theme gives buttons a fixed height; a row is as tall as its content
        height: "auto",
        py: 1,
        px: "20px",
        gap: 2,
        justifyContent: "left",
        borderRadius: 0,
        textTransform: "none",
        textAlign: "left",
      }}
    >
      <ProgressiveImage
        src={playlist.thumbnails[playlist.thumbnails.length - 1]?.url}
        height={44}
        sx={{ minWidth: 44, borderRadius: "4px" }}
      />
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <Typography fontSize={15} fontWeight={500} lineHeight={1.4} noWrap>
          {playlist.title}
        </Typography>
        <Typography
          fontSize={13}
          lineHeight={1.4}
          noWrap
          sx={{ mt: 0.25, opacity: 0.6 }}
        >
          {count} {count === 1 ? "track" : "tracks"}
        </Typography>
      </Box>
      <FontIcon
        icon={inPlaylist ? "zi-saved-solid" : "zi-save"}
        size={22}
        sx={{ flexShrink: 0, opacity: inPlaylist ? 1 : 0.6 }}
      />
    </Button>
  );
};
