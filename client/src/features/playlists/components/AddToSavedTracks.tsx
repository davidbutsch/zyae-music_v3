import { Box, Button, Stack, Typography, useMediaQuery } from "@mui/material";
import { useEffect, useState } from "react";

import {
  FontIcon,
  IconButton,
  Playing,
  ProgressiveImage,
  Spinner,
} from "@/components";
import { ArtistText } from "@/features/artists";
import { MenuHeader } from "@/features/menus/components/MenuHeader";
import { useMenu } from "@/features/menus/hooks/useMenu";
import { useQueue } from "@/features/player";
import { Track } from "@/features/tracks";
import { useTrackSavedStatus } from "@/features/tracks/hooks";
import { useAppSelector } from "@/hooks";
import { queryClient } from "@/libs";
import { theme } from "@/styles";

import {
  useAddToPlaylist,
  useRemoveFromPlaylist,
  useSaveSuggestions,
} from "../api";
import { Playlist } from "../types";

/**
 * The drawer of songs to add to Saved Tracks: the ones the user listened to but
 * didn't save, then similar songs. Open it with the menu passed in (from useMenu).
 */
export const AddToSavedTracksDrawer = ({
  playlist,
  menu,
}: {
  playlist: Playlist;
  menu: ReturnType<typeof useMenu>;
}) => {
  // the songs load the first time it opens, and stay for the close animation
  const [opened, setOpened] = useState(false);
  if (menu.isOpen && !opened) setOpened(true);

  // what was listened to or saved since last time
  useEffect(() => {
    if (menu.isOpen) queryClient.invalidateQueries(["saveSuggestions"]);
  }, [menu.isOpen]);

  return (
    <menu.Element
      {...menu.elementProps}
      header={
        <MenuHeader
          head={`Add to ${playlist.title}`}
          sub="Songs you've played, and more like them"
          thumbnail={playlist.thumbnails[playlist.thumbnails.length - 1]?.url}
        />
      }
    >
      {opened && <Suggestions playlistId={playlist.id} />}
    </menu.Element>
  );
};

/** Saved Tracks' button in place of "save": opens the drawer of songs to add. */
export const AddToSavedTracksButton = ({
  playlist,
}: {
  playlist: Playlist;
}) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));
  const menu = useMenu({ variant: xs ? "sheet" : "popup" });

  return (
    <>
      <AddToSavedTracksDrawer playlist={playlist} menu={menu} />
      <Button
        fullWidth={xs}
        sx={{ px: 2, gap: 1.5 }}
        variant="translucent"
        onClick={menu.open}
      >
        <FontIcon icon="fi-rr-plus" />
        Add
      </Button>
    </>
  );
};

const Suggestions = ({ playlistId }: { playlistId: string }) => {
  const { data, isLoading, isError } = useSaveSuggestions();

  if (isLoading)
    return (
      <Box sx={{ py: 4, display: "flex", justifyContent: "center" }}>
        <Spinner />
      </Box>
    );

  if (isError || !data)
    return (
      <Typography sx={{ p: 3, opacity: 0.6 }}>
        Unable to load songs right now
      </Typography>
    );

  if (!data.listened.length && !data.similar.length)
    return (
      <Typography sx={{ p: 3, opacity: 0.6 }}>
        Play some songs and they'll show up here to save
      </Typography>
    );

  return (
    <Stack sx={{ py: 1.5, gap: 2 }}>
      <Section
        title="From your listening"
        tracks={data.listened}
        playlistId={playlistId}
      />
      <Section
        title="Similar songs"
        tracks={data.similar}
        playlistId={playlistId}
      />
    </Stack>
  );
};

const Section = ({
  title,
  tracks,
  playlistId,
}: {
  title: string;
  tracks: Track[];
  playlistId: string;
}) => {
  const { playQueue } = useQueue();

  if (!tracks.length) return null;

  return (
    <Box>
      <Typography
        fontSize={13}
        fontWeight={500}
        sx={{ px: "20px", pb: 0.5, opacity: 0.6, textTransform: "uppercase" }}
      >
        {title}
      </Typography>
      {tracks.map((track) => (
        <SuggestionRow
          key={track.id}
          track={track}
          playlistId={playlistId}
          play={() => playQueue(track)}
        />
      ))}
    </Box>
  );
};

const SuggestionRow = ({
  track,
  playlistId,
  play,
}: {
  track: Track;
  playlistId: string;
  play: () => void;
}) => {
  const add = useAddToPlaylist(playlistId);
  const remove = useRemoveFromPlaylist(playlistId);
  const saved = useTrackSavedStatus(track.id);

  const { queue, activeQueueIndex, isPlaying } = useAppSelector(
    (state) => state.player,
  );
  const active = queue[activeQueueIndex]?.id == track.id;

  return (
    <Box
      // tapping a song plays it, to hear it before saving
      onClick={play}
      sx={{
        py: 1,
        px: "20px",
        display: "flex",
        alignItems: "center",
        gap: 2,
        cursor: "pointer",
        transition: ".15s",
        "&:hover": { bgcolor: "rgba(255,255,255,.04)" },
        "&:active": { opacity: 0.75 },
      }}
    >
      <Box
        sx={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <ProgressiveImage
          src={track.thumbnails[0]?.url}
          height={44}
          sx={{
            minWidth: 44,
            borderRadius: "4px",
            ...(active && { filter: "brightness(50%)" }),
          }}
        />
        {active && (
          <Playing isPlaying={isPlaying} sx={{ position: "absolute" }} />
        )}
      </Box>
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <Typography fontSize={15} fontWeight={500} lineHeight={1.4} noWrap>
          {track.title}
        </Typography>
        <Typography
          fontSize={13}
          lineHeight={1.4}
          noWrap
          sx={{ mt: 0.25, opacity: 0.6 }}
        >
          {ArtistText({ artists: track.artists })}
        </Typography>
      </Box>
      <IconButton
        onClick={(e) => {
          e.stopPropagation();
          if (saved) remove.mutate(track.id);
          else add.mutate(track);
        }}
        sx={{ flexShrink: 0 }}
      >
        <FontIcon
          icon={saved ? "fi-sr-check" : "fi-rr-plus"}
          size={18}
          sx={{ opacity: saved ? 1 : 0.6 }}
        />
      </IconButton>
    </Box>
  );
};
