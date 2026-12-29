import { Box, Button, Skeleton, Stack, Typography, keyframes } from "@mui/material";
import { getSimilarArtists, useCompleteOnboarding, useOnboardingArtists } from "../api/onboarding";
import { useEffect, useState } from "react";

import { ArtistCard } from "@/features/artists";
import { FontIcon, ProgressiveImage } from "@/components";
import { useAppSelector } from "@/hooks";

/** Fewer than this and the first mixes have too little to go on. */
const MIN_PICKS = 3;

/** The picker's progress, kept on this device (one per user) until it is submitted. */
type Progress = { artists: ArtistCard[]; picked: string[] };
const progressKey = (userId?: string) => `onboarding:${userId || "guest"}`;
const loadProgress = (key: string): Progress | null => {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    return saved && Array.isArray(saved.artists) && Array.isArray(saved.picked)
      ? saved
      : null;
  } catch {
    return null;
  }
};
const saveProgress = (key: string, progress: Progress | null) => {
  try {
    if (progress) localStorage.setItem(key, JSON.stringify(progress));
    else localStorage.removeItem(key);
  } catch {
    // storage full or blocked: the picks are only kept while the page is open
  }
};

const appear = keyframes`
  from { opacity: 0; transform: scale(.85); }
  to { opacity: 1; transform: scale(1); }
`;

const Tile = ({
  artist,
  picked,
  added,
  onClick,
}: {
  artist: ArtistCard;
  picked: boolean;
  /** shown after the grid first loaded (similar to a pick): fades in */
  added: boolean;
  onClick: () => void;
}) => (
  <Stack
    onClick={onClick}
    sx={{
      minWidth: 0,
      cursor: "pointer",
      alignItems: "center",
      animation: added ? `${appear} .35s ease-out` : undefined,
      "&:active": { transform: "scale(.975)" },
      transition: "transform .2s",
    }}
  >
    <Box sx={{ position: "relative", width: "100%" }}>
      <ProgressiveImage
        src={artist.thumbnails[artist.thumbnails.length - 1]?.url}
        sx={{
          display: "block",
          width: "100%",
          aspectRatio: "1",
          objectFit: "cover",
          borderRadius: "100%",
          // the halo: a white ring around the picture
          outline: picked ? "2.5px solid #fff" : "2.5px solid transparent",
          outlineOffset: 3,
          boxShadow: picked ? "0 0 16px rgba(255,255,255,.35)" : "none",
          opacity: picked ? 0.5 : 1,
          transition: ".2s",
        }}
      />
      {picked && (
        <Stack
          sx={{
            position: "absolute",
            inset: 0,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Stack
            sx={{
              color: "#fff",
              // so it reads on light pictures too
              filter: "drop-shadow(0 1px 4px rgba(0,0,0,.5))",
            }}
          >
            <FontIcon icon="fi fi-rr-check" size={28} />
          </Stack>
        </Stack>
      )}
    </Box>
    <Typography
      sx={{
        mt: 1.5,
        width: "100%",
        fontSize: { xs: 12, sm: 15 },
        fontWeight: 500,
        textAlign: "center",
        whiteSpace: "nowrap",
        textOverflow: "ellipsis",
        overflow: "hidden",
        color: "text.primary",
      }}
    >
      {artist.name}
    </Typography>
  </Stack>
);

const grid = {
  display: "grid",
  gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
  columnGap: { xs: 1.5, sm: 3 },
  rowGap: { xs: 3, sm: 4 },
  maxWidth: 760,
};

/**
 * A new user's first step: pick a few favourite artists (the more the better), each
 * pick bringing artists like it in next to it. They are saved, and the mixes are made
 * from them.
 */
export const ArtistPicker = () => {
  const { data: starters } = useOnboardingArtists();
  const complete = useCompleteOnboarding();
  const userId = useAppSelector((state) => state.user?._id);
  const key = progressKey(userId);

  // picked up where it was left: the grid as it had grown, and the picks
  const [artists, setArtists] = useState<ArtistCard[]>(
    () => loadProgress(key)?.artists || []
  );
  const [picked, setPicked] = useState<string[]>(
    () => loadProgress(key)?.picked || []
  );
  const [added, setAdded] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (starters && !artists.length) setArtists(starters);
  }, [starters]);

  useEffect(() => {
    if (artists.length) saveProgress(key, { artists, picked });
  }, [key, artists, picked]);

  const submit = () =>
    complete.mutate(picked, { onSuccess: () => saveProgress(key, null) });

  const pick = async (artist: ArtistCard) => {
    if (picked.includes(artist.id)) {
      setPicked((ids) => ids.filter((id) => id != artist.id));
      return;
    }
    setPicked((ids) => [...ids, artist.id]);

    const similar = await getSimilarArtists(artist.id).catch(() => []);
    // right after the one picked; the ones already on the grid stay where they are
    setArtists((current) => {
      const fresh = similar.filter((s) => !current.some((a) => a.id == s.id));
      const at = current.findIndex((a) => a.id == artist.id) + 1;
      // only the new ones fade in (adding to the set twice changes nothing)
      setAdded((ids) => new Set([...ids, ...fresh.map((s) => s.id)]));
      return [...current.slice(0, at), ...fresh, ...current.slice(at)];
    });
  };

  const remaining = MIN_PICKS - picked.length;

  return (
    <Stack gap={3}>
      <Stack gap={0.5}>
        <Typography variant="h5" fontWeight={500}>
          Pick artists you like
        </Typography>
        <Typography color="text.secondary">
          Choose {MIN_PICKS} or more to personalize your recommendations
        </Typography>
      </Stack>

      <Box sx={grid}>
        {artists.length
          ? artists.map((artist) => (
              <Tile
                key={artist.id}
                artist={artist}
                picked={picked.includes(artist.id)}
                added={added.has(artist.id)}
                onClick={() => pick(artist)}
              />
            ))
          : Array.from({ length: 12 }, (_, i) => (
              <Stack key={i} alignItems="center">
                <Skeleton
                  variant="circular"
                  sx={{ width: "100%", height: "auto", aspectRatio: "1" }}
                />
                <Skeleton width="60%" sx={{ mt: 1.5 }} />
              </Stack>
            ))}
      </Box>

      {/* stays in reach however far down the grid has grown */}
      <Stack
        direction="row"
        gap={2}
        sx={{
          position: "sticky",
          bottom: 16,
          maxWidth: 760,
          py: 1.5,
          zIndex: 1,
        }}
      >
        <Button
          variant="contained"
          disabled={remaining > 0 || complete.isLoading}
          onClick={submit}
          sx={{ px: 3, flex: 1 }}
        >
          {remaining > 0
            ? `Pick ${remaining} more`
            : complete.isLoading
            ? "Saving…"
            : `Done (${picked.length})`}
        </Button>
      </Stack>
    </Stack>
  );
};
