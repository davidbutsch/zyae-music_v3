import { Box, InputBase, Stack, Typography, alpha } from "@mui/material";
import { useEffect, useState } from "react";

import { FontIcon, Playing, ProgressiveImage } from "@/components";
import { ArtistText } from "@/features/artists";
import { MenuHeader } from "@/features/menus/components/MenuHeader";
import { useMenu } from "@/features/menus/hooks/useMenu";
import { useQueue } from "@/features/player";
import { QueueSource } from "@/features/player/types/QueueSource";
import { useAppSelector } from "@/hooks";

import { Track } from "../types";

/** The tracks whose title, artists or album hold every word of the query. */
export const matching = (tracks: Track[], query: string) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return tracks;
  return tracks.filter((track) => {
    const text = [
      track.title,
      ...(track.artists || []).map((artist) => artist.name),
      track.album?.title || "",
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
};

/**
 * The drawer for searching a playlist's or album's tracks: its cover and name at the
 * top, then a search field and the tracks that match. Tapping one plays it, with the
 * playlist or album going on after it. Open it with the menu passed in (from useMenu).
 */
export const TrackSearchDrawer = ({
  menu,
  head,
  sub,
  thumbnail,
  tracks,
  queueSource,
}: {
  menu: ReturnType<typeof useMenu>;
  head: string;
  sub?: string;
  /** the cover; also stands in for tracks without art of their own (an album's) */
  thumbnail?: string;
  tracks: Track[];
  queueSource: QueueSource;
}) => {
  const [query, setQuery] = useState("");
  // a fresh search each time it opens
  useEffect(() => {
    if (menu.isOpen) setQuery("");
  }, [menu.isOpen]);

  const { playQueue } = useQueue({ queueSource });
  const results = matching(tracks, query);

  return (
    <menu.Element
      {...menu.elementProps}
      header={<MenuHeader head={head} sub={sub} thumbnail={thumbnail} />}
    >
      <Box
        sx={{
          position: "sticky",
          top: 0,
          zIndex: 1,
          px: "20px",
          pt: 1.5,
          pb: 1,
          bgcolor: "var(--rsbs-bg)",
          borderTop: "1px solid rgba(255,255,255,.08)",
        }}
      >
        <Stack
          direction="row"
          alignItems="center"
          gap={1.5}
          sx={{
            px: 2,
            height: 44,
            borderRadius: 22,
            bgcolor: alpha("#fff", 0.08),
          }}
        >
          <FontIcon icon="fi-rr-search" size={16} sx={{ opacity: 0.6 }} />
          <InputBase
            fullWidth
            placeholder="Search tracks"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            sx={{ fontSize: 16 }}
          />
          {query && (
            <Box
              component="button"
              onClick={() => setQuery("")}
              sx={{ all: "unset", cursor: "pointer", display: "flex", opacity: 0.6 }}
            >
              <FontIcon icon="fi-rr-cross-small" size={18} />
            </Box>
          )}
        </Stack>
      </Box>
      <Box sx={{ pb: 1.5 }}>
        {results.length ? (
          results.map((track) => (
            <ResultRow
              key={track.id}
              track={track}
              thumbnail={track.thumbnails?.[0]?.url || thumbnail}
              play={() => playQueue(track)}
            />
          ))
        ) : (
          <Typography sx={{ px: "20px", py: 3, opacity: 0.6 }}>
            No tracks match "{query}"
          </Typography>
        )}
      </Box>
    </menu.Element>
  );
};

const ResultRow = ({
  track,
  thumbnail,
  play,
}: {
  track: Track;
  thumbnail?: string;
  play: () => void;
}) => {
  const { queue, activeQueueIndex, isPlaying } = useAppSelector(
    (state) => state.player
  );
  const active = queue[activeQueueIndex]?.id == track.id;

  return (
    <Box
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
        {thumbnail && (
          <ProgressiveImage
            src={thumbnail}
            height={44}
            sx={{
              // a square box: a video's wide picture is shrunk to fit inside it
              width: 44,
              minWidth: 44,
              objectFit: "contain",
              borderRadius: "4px",
              ...(active && { filter: "brightness(50%)" }),
            }}
          />
        )}
        {active && <Playing isPlaying={isPlaying} sx={{ position: "absolute" }} />}
      </Box>
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <Typography fontSize={15} fontWeight={500} lineHeight={1.4} noWrap>
          {track.title}
        </Typography>
        <Typography fontSize={13} lineHeight={1.4} noWrap sx={{ mt: 0.25, opacity: 0.6 }}>
          {ArtistText({ artists: track.artists })}
        </Typography>
      </Box>
    </Box>
  );
};
