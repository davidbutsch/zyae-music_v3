import {
  Artist,
  ArtistCards,
  useArtist,
  useArtistSavedTracks,
} from "@/features/artists";
import {
  BannerImage,
  CollectionHead,
  Content,
  DelayFade,
  DescriptionBox,
  FontIcon,
  LoadingBubblesPage,
  MobileHeader,
  PillRow,
  Playing,
  ProgressiveImage,
  Spinner,
} from "@/components";
import {
  Box,
  Button,
  IconButton,
  Stack,
  Typography,
  alpha,
  useMediaQuery,
} from "@mui/material";
import { PaletteColor } from "@/types";
import { tint as radioTint } from "@/features/home/components/RadioCard";
import {
  useAppNavigate,
  useAppSelector,
  useLeaveOnError,
  useShare,
} from "@/hooks";
import { useSaveArtist, useSavedStatus, useUnsaveItem } from "@/features/saved";

import { AlbumCards } from "@/features/albums";
import { TracksList } from "@/features/tracks";
import { VideoSlider } from "@/features/search/components/VideoSlider";
import { RefObject, useLayoutEffect, useRef } from "react";
import { theme } from "@/styles";
import { useParams } from "react-router-dom";
import { useQueue } from "@/features/player";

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

/**
 * The tracks the user saved by this artist: a card like the home page's radios (tinted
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
          0.07,
        )} 60%, ${alpha(color, 0.03)} 100%)`,
        boxShadow: `inset 0 0.5px 0 ${alpha("#fff", 0.12)}, inset 0 0 0 0.5px ${alpha(
          "#fff",
          0.06,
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

/**
 * The artist's actions: a row of pills under the name.
 */
const ArtistPills = ({
  artist,
  onShuffle,
  loading,
  shuffleActive,
}: {
  artist: Artist;
  onShuffle: () => void;
  loading: boolean;
  shuffleActive: boolean;
}) => {
  const share = useShare();

  const saved = useSavedStatus(artist.id);
  const saveArtistMutation = useSaveArtist();
  const unsaveMutation = useUnsaveItem();

  const thumbnail = artist.thumbnails[0]?.url;

  return (
    <PillRow align="start" sx={{ mt: { xs: 1, sm: 0 } }}>
      <Button
        sx={{ px: 2, gap: 1.5 }}
        variant="translucent"
        onClick={onShuffle}
      >
        {loading ? (
          <Spinner size={16} />
        ) : shuffleActive ? (
          <Playing />
        ) : (
          <FontIcon icon="fi fi-rr-shuffle" />
        )}
        Shuffle
      </Button>
      <Button
        sx={{ px: 2, gap: 1.5 }}
        variant="translucent"
        onClick={() =>
          saved
            ? unsaveMutation.mutate(artist.id)
            : saveArtistMutation.mutate(artist)
        }
      >
        <FontIcon icon={`zi-${saved ? "saved-solid" : "save"}`} />
        {saved ? "Saved" : "Save"}
      </Button>
      <Button
        sx={{ px: 2, gap: 1.5 }}
        variant="translucent"
        onClick={() => share({ title: artist.name, thumbnail })}
      >
        <FontIcon icon="zi-share" />
        Share
      </Button>
    </PillRow>
  );
};

const ArtistContent = ({ artist }: { artist?: Artist }) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const titleRef = useRef<HTMLElement>(null);
  useFitText(titleRef, xs ? undefined : artist?.name);

  const { queueSource, isPlaying, options } = useAppSelector(
    (state) => state.player,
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

  const shuffleActive =
    isPlaying &&
    queueSource.id &&
    queueSource.id == artist.tracks.id &&
    options.shuffle;

  const pills = (
    <ArtistPills
      artist={artist}
      onShuffle={() => playQueue()}
      loading={status == "loading"}
      shuffleActive={!!shuffleActive}
    />
  );

  const sections = (
    <>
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
        <ArtistCards title="Similar Artists" artists={artist.similar.results} />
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
    </>
  );

  // phones: the head albums and playlists have
  if (xs)
    return (
      <DelayFade
        in={Boolean(artist)}
        sx={{
          display: "flex",
          flexDirection: "column",
          gap: 5,
        }}
      >
        {/* the head has its own space under it, as on albums (which pull their
            tracks up into it) */}
        <Box sx={{ mb: -4 }}>
          <CollectionHead
            cover={artist.thumbnails[artist.thumbnails.length - 1].url}
            title={artist.name}
            palette={artist.palette}
            titleSize={44}
          >
            {pills}
          </CollectionHead>
        </Box>
        {sections}
      </DelayFade>
    );

  // wider screens: the artist's banner across the page, the name and pills on it
  return (
    <DelayFade in={Boolean(artist)}>
      <BannerImage
        src={artist.banners.desktop}
        height={50}
        sx={{ height: "47.5vh" }}
      />
      <Content
        sx={{
          display: "flex",
          flexDirection: "column",
          gap: 5,
          mt: -20,
        }}
      >
        <Stack spacing={3} sx={{ position: "relative" }}>
          <Typography
            variant="h3"
            fontSize={{ sm: 64, md: 76 }}
            fontWeight={500}
            ref={titleRef}
            sx={{
              // one line, always: useFitText shrinks it to fit
              whiteSpace: "nowrap",
              overflow: "hidden",
              textShadow: "0 1px 12px rgba(0,0,0,.45)",
            }}
          >
            {artist.name}
          </Typography>
          {pills}
        </Stack>
        {sections}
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

  if (!xs) return <ArtistContent artist={artist} />;

  return (
    <Content
      sx={{
        position: "relative",
        pt: "48px !important",
      }}
    >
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
      <ArtistContent artist={artist} />
    </Content>
  );
};
