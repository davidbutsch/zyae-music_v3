import {
  Artist,
  ArtistCards,
  useArtist,
  useArtistSavedTracks,
} from "@/features/artists";
import {
  BannerImage,
  Content,
  DelayFade,
  DescriptionBox,
  FontIcon,
  LoadingBubblesPage,
  MobileHeader,
  Playing,
  ProgressiveImage,
  Spinner,
} from "@/components";
import {
  Button,
  IconButton,
  Stack,
  Typography,
  alpha,
  lighten,
  styled,
  useMediaQuery,
} from "@mui/material";
import { PaletteColor } from "@/types";
import { tint as radioTint } from "@/features/home/components/RadioCard";
import { useAppNavigate, useAppSelector, useLeaveOnError } from "@/hooks";
import { RefObject, useLayoutEffect, useRef } from "react";
import { useSaveArtist, useSavedStatus, useUnsaveItem } from "@/features/saved";

import { AlbumCards } from "@/features/albums";
import { TracksList } from "@/features/tracks";
import { VideoSlider } from "@/features/search/components/VideoSlider";
import { theme } from "@/styles";
import { useParams } from "react-router-dom";
import { useQueue } from "@/features/player";

/** Two colours, one end of the gradient each. */
type Ink = [string, string];

/** white mixed toward a colour: pronounced, but still light enough to read */
const tint = (hex: string, amount = 0.45) => lighten(hex, 1 - amount);

/**
 * The artist's ink, as on the New Releases cover (off-white leaning toward two of
 * the picture's colours, corner to corner) but leaning further: the boldest colour,
 * and the one most unlike it in hue.
 */
const artistInk = (palette: PaletteColor[] = []): Ink => {
  const vivid = [...palette]
    .filter((color) => color.lightness > 0.08)
    .sort(
      (a, b) =>
        b.saturation * Math.sqrt(b.area) - a.saturation * Math.sqrt(a.area)
    );
  const first = vivid[0];
  if (!first) return ["#f2f2f2", "#d9d9d9"];
  const hueGap = (color: PaletteColor) => {
    const gap = Math.abs(color.hue - first.hue) % 360;
    return Math.min(gap, 360 - gap);
  };
  const second =
    vivid
      .slice(1)
      .filter((color) => color.saturation > 0.12)
      .sort((a, b) => hueGap(b) - hueGap(a))[0] || first;
  return [
    tint(first.hex),
    // one colour only: the far end lighter, so it still reads as a gradient
    second == first ? tint(first.hex, 0.2) : tint(second.hex),
  ];
};

const gradient = ([from, to]: Ink, opacity = 1) =>
  `linear-gradient(120deg, ${alpha(from, opacity)}, ${alpha(to, opacity)})`;

/** Text (and font icons) painted with the ink. */
const inkText = (ink: Ink) => ({
  backgroundImage: gradient(ink),
  backgroundClip: "text",
  WebkitBackgroundClip: "text",
  WebkitTextFillColor: "transparent",
  color: ink[0],
});

type BannerButtonProps = {
  ink: Ink;
};

/** An outlined button in the artist's ink: its border, fill, label and icon. */
const BannerButton = styled(Button, {
  shouldForwardProp: (prop) => prop !== "ink",
})<BannerButtonProps>(({ theme, ink }) => {
  return theme.unstable_sx({
    px: 3,

    gap: 1.5,

    color: ink[0],
    borderColor: "transparent",
    backgroundImage: gradient(ink, 0.08),

    // the label and its icon
    // (spans: the spinner and playing bars are divs, drawn in ink[0])
    "& > span": inkText(ink),

    // the border: a gradient ring (masked to the edge, the inside left clear)
    "&::before": {
      content: '""',
      position: "absolute",
      inset: -1,
      borderRadius: "inherit",
      padding: "1px",
      backgroundImage: gradient(ink, 0.5),
      WebkitMask:
        "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
      WebkitMaskComposite: "xor",
      maskComposite: "exclude",
      pointerEvents: "none",
      transition: "opacity .2s",
    },

    "&:hover": {
      borderColor: "transparent",
      backgroundImage: gradient(ink, 0.16),
      "&::before": { backgroundImage: gradient(ink, 0.9) },
    },
  });
});

/**
 * Keeps a one-line text inside its box: at its full (CSS) size when it fits, shrunk
 * just enough when not. Fitted again when the text or the box's width changes, and
 * once the web font has loaded (it is measured in the fallback font until then).
 */
const useFitText = (ref: RefObject<HTMLElement>, text?: string) => {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;

    let width = -1;
    const fit = () => {
      // measured at the size the stylesheet gives it, for the current breakpoint
      element.style.fontSize = "";
      const available = element.clientWidth;
      const needed = element.scrollWidth;
      width = available;
      if (!available || needed <= available) return;
      const size = parseFloat(getComputedStyle(element).fontSize);
      // text width grows with font size; a little under, so rounding never overflows
      element.style.fontSize = `${Math.floor(size * (available / needed) * 0.98)}px`;
    };

    fit();
    const observer = new ResizeObserver(() => {
      // a new size changes the height only: no need to fit again for that
      if (element.clientWidth != width) fit();
    });
    observer.observe(element);
    document.fonts?.ready.then(fit);
    return () => observer.disconnect();
  }, [ref.current, text]);
};

const SaveButton = ({ artist, ink }: { artist: Artist; ink: Ink }) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const saved = useSavedStatus(artist.id);
  const saveArtistMutation = useSaveArtist();
  const unsaveMutation = useUnsaveItem();

  return (
    <BannerButton
      fullWidth={xs}
      sx={{ px: 2, gap: 1.5 }}
      variant="outlined"
      onClick={() => {
        saved
          ? unsaveMutation.mutate(artist.id)
          : saveArtistMutation.mutate(artist);
      }}
      ink={ink}
    >
      <FontIcon icon={`zi-${saved ? "saved-solid" : "save"}`} />
      <span>{saved ? "saved" : "save"}</span>
    </BannerButton>
  );
};

/**
 * The songs the user saved by this artist: a card like the home page's radios (tinted
 * with the artist's colour), with the artist's picture, that opens the list.
 */
const FromSaved = ({
  artistId,
  name,
  thumbnail,
  palette,
}: {
  artistId: string;
  name: string;
  thumbnail?: string;
  palette?: PaletteColor[];
}) => {
  const navigate = useAppNavigate();

  const tracks = useArtistSavedTracks(artistId);

  if (tracks.length == 0) return;

  const color = radioTint(palette);

  return (
    <Stack
      onClick={() => navigate("./saved")}
      direction="row"
      alignItems="center"
      gap={2}
      sx={{
        width: "100%",
        maxWidth: { sm: 640 },
        p: { xs: 1.5, sm: 2 },
        cursor: "pointer",
        borderRadius: 0.8,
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
      <ProgressiveImage
        src={thumbnail || tracks[0].thumbnails[0].url}
        sx={{
          width: { xs: 64, sm: 72 },
          minWidth: { xs: 64, sm: 72 },
          aspectRatio: "1",
          borderRadius: "50%",
          boxShadow: `0 4px 16px ${alpha("#000", 0.35)}`,
        }}
      />
      <Stack justifyContent="center" sx={{ minWidth: 0 }}>
        <Typography fontSize={18} fontWeight={500} noWrap>
          Saved by {name}
        </Typography>
        <Typography fontSize={14} sx={{ opacity: 0.6 }}>
          {tracks.length} {tracks.length == 1 ? "track" : "tracks"}
        </Typography>
      </Stack>
      <IconButton sx={{ ml: "auto", flexShrink: 0 }}>
        <FontIcon icon="zi-angle-forward" />
      </IconButton>
    </Stack>
  );
};

const ArtistContent = ({ artist }: { artist?: Artist }) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));
  const sm = useMediaQuery(theme.breakpoints.down("sm"));
  const navigate = useAppNavigate();

  const titleRef = useRef<HTMLElement>(null);
  useFitText(titleRef, artist?.name);

  const { queueSource, isPlaying, options } = useAppSelector(
    (state) => state.player
  );

  const { playQueue, status } = useQueue({
    queueSource: {
      id: artist?.tracks.id || "",
      title: `By ${artist?.name}`,
      type: "playlist",
      savedId: artist?.id,
      queryParams: "?compressed=true&title=Top Tracks",
    },
    options: {
      shuffle: true,
      fixedIndex: undefined,
    },
  });

  if (!artist) return <LoadingBubblesPage />;

  const ink = artistInk(artist.palette);

  const shuffleActive =
    isPlaying &&
    queueSource.id &&
    queueSource.id == artist.tracks.id &&
    options.shuffle;

  return (
    <DelayFade in={Boolean(artist)}>
      <BannerImage
        src={artist.banners[sm ? "mobile" : "desktop"]}
        height={50}
        sx={{
          height: "47.5vh",
        }}
      />
      <Content
        sx={{
          display: "flex",
          flexDirection: "column",
          gap: 5,
          mt: { xs: -10, sm: -20 },
        }}
      >
        <Stack
          spacing={3}
          sx={{
            position: "relative",
          }}
        >
          <Typography
            variant="h3"
            fontSize={{ xs: 56, sm: 56, md: 64 }}
            fontWeight={500}
            align={xs ? "center" : "left"}
            ref={titleRef}
            sx={{
              // one line, always: useFitText shrinks it to fit
              whiteSpace: "nowrap",
              overflow: "hidden",
              // room for descenders under the clipped gradient
              pb: 0.5,
              ...inkText(ink),
            }}
          >
            {artist.name}
          </Typography>
          <Stack direction="row" alignItems="center" spacing={xs ? 2 : 1.5}>
            <BannerButton
              variant="outlined"
              fullWidth={xs}
              ink={ink}
              onClick={() => playQueue()}
            >
              {status == "loading" ? (
                <Spinner color={ink[0]} size={16} />
              ) : shuffleActive ? (
                <Playing color={ink[0]} />
              ) : (
                <FontIcon icon="fi fi-rr-shuffle" />
              )}
              <span>Shuffle</span>
            </BannerButton>
            <SaveButton artist={artist} ink={ink} />
          </Stack>
        </Stack>
        {artist.tracks.results.length > 0 && (
          <TracksList
            queueSource={{
              id: artist.tracks.id || "",
              title: `By ${artist.name}`,
              type: "playlist",
              savedId: artist.id,
            }}
            title="Top Tracks"
            variant="artist"
            tracks={artist.tracks.results}
            buttons={[
              {
                variant: "more",
                moreUrl: `../../playlist/${artist.tracks.id}/?compressed=true&title=Top Tracks`,
              },
            ]}
            sx={{ flexGrow: 2 }}
          />
        )}
        {artist.albums.results.length > 0 && (
          <AlbumCards
            title="Albums & EPs"
            moreUrl={artist.albums.id ? "discography/albums" : undefined}
            albums={artist.albums.results}
          />
        )}
        {artist.singles.results.length > 0 && (
          <AlbumCards
            title="Singles"
            moreUrl={artist.singles.id ? "discography/singles" : undefined}
            albums={artist.singles.results}
          />
        )}
        {xs && (
          <BannerButton
            variant="outlined"
            onClick={() => navigate("./discography/all")}
            ink={ink}
            sx={{
              mx: "auto",
              px: 3,

              maxWidth: "fit-content",

              gap: 1.5,
            }}
          >
            <FontIcon icon="fi fi-rr-album-collection" />
            <span>View discography</span>
          </BannerButton>
        )}
        {artist.videos.results.length > 0 && (
          <VideoSlider
            queueSource={{
              id: artist.videos.id || "",
              title: `By ${artist.name}`,
              type: "playlist",
              savedId: artist.id,
            }}
            title="Music Videos"
            videos={artist.videos.results}
            moreUrl={`../../playlist/${artist.videos.id}/?compressed=true&title=Music Videos`}
            sx={{ flexGrow: 2, minWidth: 0 }}
          />
        )}
        {artist.similar.results.length > 0 && (
          <ArtistCards
            title="Similar Artists"
            artists={artist.similar.results}
          />
        )}
        <FromSaved
          artistId={artist.id}
          name={artist.name}
          thumbnail={artist.thumbnails[artist.thumbnails.length - 1]?.url}
          palette={artist.palette}
        />
        {artist.description && (
          <DescriptionBox
            head={artist.name}
            text={artist.description}
            palette={artist.palette}
            thumbnail={artist.banners.mobile}
          />
        )}
      </Content>
    </DelayFade>
  );
};

export const ArtistPage = () => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  var { artistId } = useParams();
  if (!artistId) return null;
  const { data: artist, isError } = useArtist(artistId);
  useLeaveOnError(isError, "Couldn't load this artist");

  const saved = useSavedStatus(artistId);
  const saveArtistMutation = useSaveArtist();
  const unsaveMutation = useUnsaveItem();

  return (
    <>
      {xs && (
        <MobileHeader
          head={artist?.name || ""}
          fadeTrigger={{
            y: window.innerHeight * 0.3,
            fadeHeadY: window.innerHeight * 0.3,
          }}
          options={{
            headerOptions: {
              type: "artist",
              head: artist?.name,
              sub: "Artist",
              thumbnail: artist?.thumbnails[0].url,
            },
            items: [
              {
                icon: saved ? "zi-saved-solid" : "zi-save",
                title: saved ? "Remove from Saved" : "Add to Saved",
                onClick: saved
                  ? () => unsaveMutation.mutate(artistId)
                  : () => saveArtistMutation.mutate(artist),
              },
              {
                icon: "zi-share",
                title: "Share",
                onClick: () =>
                  navigator.share({
                    url: window.location.href,
                  }),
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
      <ArtistContent artist={artist} />
    </>
  );
};
