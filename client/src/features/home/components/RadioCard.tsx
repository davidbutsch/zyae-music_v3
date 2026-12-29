import { Box, Button, Stack, Typography, alpha } from "@mui/material";
import { FontIcon, IconButton, ProgressiveImage, Spinner } from "@/components";
import { MenuHeader, OptionItem, OptionsList } from "@/features/menus";
import { Track, Tracks, getTrackQueue } from "@/features/tracks";
import { useAppDispatch, useAppNavigate, useAppSelector } from "@/hooks";
import { useSavePlaylist, useSavedStatus, useUnsaveItem } from "@/features/saved";

import { HomeRadio } from "../api/getHomeFeed";
import { PaletteColor } from "@/types";
import { addToQueue } from "@/stores";
import { colors } from "@/styles";
import { useMenu } from "@/features/menus/hooks/useMenu";
import { useNotification } from "@/providers";
import { useQueue } from "@/features/player";
import { removeFromTaste, restoreToTaste, TasteItem } from "../api/taste";

/** The cover's most telling colour: a strong one that covers enough of it. */
export const tint = (palette: PaletteColor[] = []) =>
  [...palette]
    .filter((color) => color.lightness > 0.2)
    .sort(
      (a, b) =>
        b.saturation * Math.sqrt(b.area) - a.saturation * Math.sqrt(a.area)
    )[0]?.hex ||
  palette[0]?.hex ||
  colors.accent;

const radioSource = (radio: HomeRadio) => ({
  id: radio.id,
  type: "playlist" as const,
  title: radio.title,
  label: "Radio",
});

/** the pill buttons: smaller than the playlist page's */
const pill = { height: 28, px: 1.25, gap: 0.75, fontSize: 12 };

/** Plays the radio from a random track, shuffled. */
const ShufflePill = ({ radio }: { radio: HomeRadio }) => {
  const { playQueue, status } = useQueue({
    queueSource: radioSource(radio),
    options: { shuffle: true, fixedIndex: undefined },
    // its seed may be what is playing: playing it starts the radio
    openIfPlaying: false,
  });
  return (
    <Button
      variant="translucent"
      size="small"
      sx={pill}
      onClick={(e) => {
        e.stopPropagation();
        playQueue();
      }}
    >
      {status == "loading" ? <Spinner size={12} /> : <FontIcon icon="fi fi-rr-shuffle" size={12} />}
      Shuffle
    </Button>
  );
};

/** Saves the radio to the library, or takes it out. */
const SavePill = ({ radio }: { radio: HomeRadio }) => {
  const user = useAppSelector((state) => state.user);
  const saved = useSavedStatus(radio.id);
  const save = useSavePlaylist();
  const unsave = useUnsaveItem();
  return (
    <Button
      variant="translucent"
      size="small"
      disabled={!user}
      sx={pill}
      onClick={(e) => {
        e.stopPropagation();
        if (saved) unsave.mutate(radio.id);
        else
          save.mutate({
            id: radio.id,
            title: radio.title,
            thumbnails: radio.thumbnails,
            author: { name: "Zyae Music" },
          });
      }}
    >
      <FontIcon icon={saved ? "zi-saved-solid" : "zi-save"} size={12} />
      {saved ? "Saved" : "Save"}
    </Button>
  );
};

/** The radio's ⋮ menu: play it, queue it, open it. */
const RadioOptionsButton = ({ radio }: { radio: HomeRadio }) => {
  const menu = useMenu();
  const navigate = useAppNavigate();
  const dispatch = useAppDispatch();
  const { setNotification } = useNotification();
  const { playQueue } = useQueue({
    queueSource: radioSource(radio),
    options: { shuffle: false, fixedIndex: true },
    // its seed may be what is playing: playing it starts the radio
    openIfPlaying: false,
  });
  const thumbnail = radio.thumbnails[radio.thumbnails.length - 1].url;

  const remove = (item: TasteItem) =>
    removeFromTaste(item)
      .then(() =>
        setNotification({
          message: `${item.name} removed from your taste`,
          thumbnail,
          action: { label: "Undo", onClick: () => restoreToTaste(item.id) },
        })
      )
      .catch(() =>
        setNotification({
          message: "Could not remove it",
          icon: "fi-rr-exclamation",
        })
      );
  const seed = radio.seed;
  const seedArtist = seed?.artists.find((artist) => artist.id);

  const options: OptionItem[] = [
    {
      icon: "zi-play",
      title: "Play",
      onClick: () => playQueue(radio.tracks[0] as Track),
    },
    {
      icon: "fi-rr-plus",
      title: "Add to queue",
      onClick: () =>
        getTrackQueue(radio.id, "playlist")
          .then((tracks) => {
            dispatch(addToQueue(tracks));
            setNotification({ message: "Added to queue", thumbnail });
          })
          .catch(() =>
            setNotification({
              message: "Could not add to queue",
              icon: "fi-rr-exclamation",
            })
          ),
    },
    {
      icon: "fi-rr-broadcast-tower",
      title: "Go to radio",
      onClick: () => navigate(`/playlist/${radio.id}`),
    },
    // tell the recommendations to leave the radio's track, or its artist, out
    ...(seed
      ? [
          {
            icon: "fi-rr-ban",
            title: "Not interested in this track",
            onClick: () => remove({ type: "track", id: seed.id, name: seed.title }),
          },
        ]
      : []),
    ...(seedArtist?.id
      ? [
          {
            icon: "fi-rr-user-slash",
            title: `Don't recommend ${seedArtist.name}`,
            onClick: () =>
              remove({ type: "artist", id: seedArtist.id!, name: seedArtist.name }),
          },
        ]
      : []),
  ];

  return (
    <>
      <menu.Element
        {...menu.elementProps}
        header={
          <MenuHeader head={radio.title} sub={`Radio • ${radio.trackCount} tracks`} thumbnail={thumbnail} />
        }
      >
        <OptionsList variant="sheet" items={options} />
      </menu.Element>
      {/* in line with the tracks' option buttons below (same size, same right edge) */}
      <IconButton
        sx={{ flexShrink: 0 }}
        onClick={(e) => {
          e.stopPropagation();
          menu.open(e);
        }}
      >
        <FontIcon icon="fi-rr-menu-dots-vertical" />
      </IconButton>
    </>
  );
};

/**
 * A radio on the home page: its cover, with its name, main artists and Shuffle and
 * Save buttons beside it and a ⋮ menu, and its first tracks under them, on a card
 * faintly tinted with the cover's colour.
 */
export const RadioCard = ({ radio }: { radio: HomeRadio }) => {
  const navigate = useAppNavigate();
  const queueSource = radioSource(radio);
  const color = tint(radio.palette);

  return (
    <Box
      sx={{
        borderRadius: 0.8,
        // the tracks' "Queue" tag waits past each row's right edge (shown by swiping
        // the row): hidden by the card's edge, as it is by the screen's elsewhere
        overflow: "hidden",
        maxWidth: { sm: 640 },
        p: { xs: 1.5, sm: 2 },
        pb: { xs: 0.5, sm: 1 },
        background: `linear-gradient(160deg, ${alpha(color, 0.22)} 0%, ${alpha(
          color,
          0.07
        )} 60%, ${alpha(color, 0.03)} 100%)`,
        boxShadow: `inset 0 0.5px 0 ${alpha("#fff", 0.12)}, inset 0 0 0 0.5px ${alpha(
          "#fff",
          0.06
        )}`,
      }}
    >
      <Stack
        direction="row"
        alignItems="center"
        gap={2}
        onClick={() => navigate(`/playlist/${radio.id}`)}
        sx={{
          cursor: "pointer",
          mb: { xs: 1, sm: 1.5 },
        }}
      >
        <ProgressiveImage
          src={radio.thumbnails[radio.thumbnails.length - 1].url}
          sx={{
            width: { xs: 104, sm: 120 },
            minWidth: { xs: 104, sm: 120 },
            aspectRatio: "1",
            borderRadius: 1 / 4,
            boxShadow: `0 4px 16px ${alpha("#000", 0.35)}`,
          }}
        />
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography fontSize={{ xs: 18, sm: 20 }} fontWeight={600} noWrap>
            {radio.title}
          </Typography>
          <Typography fontSize={14} color="text.secondary" noWrap>
            Radio • {radio.artists.join(", ")}
          </Typography>
          <Stack direction="row" gap={1} mt={1.25}>
            <ShufflePill radio={radio} />
            <SavePill radio={radio} />
          </Stack>
        </Box>
        <RadioOptionsButton radio={radio} />
      </Stack>
      <Tracks
        tracks={radio.tracks}
        variant="playlist"
        queueSource={queueSource}
        emulateMobile
      />
    </Box>
  );
};
