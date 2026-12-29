import {
  BannerImage,
  Content,
  DelayFade,
  FontIcon,
  LoadingBubblesPage,
  MobileHeader,
  Playing,
  Spinner,
} from "@/components";
import { Button, Stack, Typography, useMediaQuery } from "@mui/material";
import { useSaveGenre, useSavedStatus, useUnsaveItem } from "@/features/saved";

import { DiscoverSlider } from "./DiscoverSlider";
import { useAppSelector } from "@/hooks";
import { useGenreDiscover } from "../api/getGenreDiscover";
import { useQueue } from "@/features/player";

import { AlbumCards } from "@/features/albums";
import { Genre } from "../types";
import { MoodBox } from "@/features/moods/components";
import { PlaylistCards } from "@/features/playlists";
import { TracksList } from "@/features/tracks";
import { VideoSlider } from "@/features/search/components/VideoSlider";
import { insertIf } from "@/utils";
import { theme } from "@/styles";
import { useGenre } from "../api/getGenre";
import { useParams } from "react-router-dom";

// Following a genre saves it (it shapes the user's mixes and home), but it is shown as
// followed, not as saved: genres are not listed with the saved items.
const FollowButton = ({ genre }: { genre: Genre }) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const followed = useSavedStatus(genre.params);
  const saveGenreMutation = useSaveGenre();
  const unsaveMutation = useUnsaveItem();

  return (
    <Button
      fullWidth={xs}
      sx={{ px: 2, gap: 1.5 }}
      variant="translucent"
      onClick={() => {
        followed
          ? unsaveMutation.mutate(genre.params)
          : saveGenreMutation.mutate(genre);
      }}
    >
      <FontIcon icon={followed ? "fi-rr-check" : "fi-rr-plus"} />
      {followed ? "Following" : "Follow"}
    </Button>
  );
};

/** Shuffle (the genre's popular tracks) and follow, as on album and playlist pages. */
const GenreOptions = ({ genre }: { genre: Genre }) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));
  const user = useAppSelector((state) => state.user);

  const { playQueue, status } = useQueue({
    queueSource: {
      id: genre.tracks.id,
      title: `Popular Now – ${genre.title}`,
      type: "playlist",
    },
    options: {
      shuffle: true,
      fixedIndex: undefined,
    },
  });

  const { queueSource, isPlaying, options } = useAppSelector(
    (state) => state.player
  );

  const shuffleActive =
    isPlaying && queueSource.id == genre.tracks.id && options.shuffle;

  return (
    <Stack
      direction="row"
      alignItems="center"
      justifyContent={{ xs: "center", sm: "inherit" }}
      gap={2}
      mt={-2}
    >
      <Button
        fullWidth={xs}
        sx={{ px: 2, gap: 1.5 }}
        variant="translucent"
        disabled={!genre.tracks.results.length}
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
      {user && <FollowButton genre={genre} />}
    </Stack>
  );
};

const GenreContent = ({ genre }: { genre?: Genre }) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));
  const user = useAppSelector((state) => state.user);

  const { data: discover } = useGenreDiscover(genre?.params || "", {
    enabled: Boolean(genre && user),
  });

  if (!genre) return <LoadingBubblesPage />;

  return (
    <DelayFade in={Boolean(genre)}>
      <BannerImage src={genre.thumbnails[1].url || ""} />
      <Content
        sx={{
          display: "flex",
          flexDirection: "column",
          gap: 5,
          mt: -12.5,
        }}
      >
        <Typography
          variant="h3"
          fontSize={{ xs: 56, sm: 56, md: 64 }}
          fontWeight={500}
          align={xs ? "center" : "left"}
        >
          {genre.title}
        </Typography>
        <Typography
          variant="h3"
          fontSize={{ xs: 17 }}
          fontWeight={500}
          color="rgba(255, 255, 255, .5)"
          align={xs ? "center" : "left"}
          mt={-3.75}
        >
          Music Genre
        </Typography>
        <GenreOptions genre={genre} />

        {genre.tracks.results.length > 0 && (
          <TracksList
            queueSource={{
              id: genre.tracks.id,
              title: `Popular Now – ${genre?.title}`,
              type: "playlist",
            }}
            tracks={genre.tracks.results.slice(0, 5)}
            title={"Popular Now"}
            // shuffling is the Shuffle button at the top of the page
            buttons={[
              ...insertIf(genre.tracks.results.length > 5, {
                variant: "more",
                moreUrl: `../../playlist/${genre.tracks.id}`,
              }),
            ]}
          />
        )}
        {discover && (
          <DiscoverSlider title={discover.title} items={discover.items} />
        )}
        {!!genre.videos?.results.length && (
          <VideoSlider
            videos={genre.videos.results.slice(0, 10)}
            title={"Music Videos"}
            queueSource={{
              id: genre.videos.id,
              title: `Music Videos – ${genre.title}`,
              type: "playlist",
            }}
            moreUrl={
              genre.videos.results.length > 10
                ? `../../playlist/${genre.videos.id}`
                : undefined
            }
          />
        )}
        {genre.albums.length > 0 && (
          <AlbumCards
            albums={genre.albums.slice(0, 10)}
            title={`${genre.title} Albums`}
            moreUrl={genre.albums.length > 10 ? "albums" : undefined}
          />
        )}
        {genre.playlists.length > 0 && (
          <PlaylistCards
            playlists={genre.playlists.slice(0, 10)}
            title={`${genre.title} Playlists`}
            moreUrl={genre.playlists.length > 10 ? "playlists" : undefined}
          />
        )}

        {genre.moods.map((mood) => {
          return <MoodBox mood={mood} />;
        })}
      </Content>
    </DelayFade>
  );
};

export const GenrePage = () => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const { params } = useParams();
  if (!params) return;
  const { data: genre } = useGenre(params);

  return (
    <>
      {xs && (
        <MobileHeader
          head={genre?.title || ""}
          fadeTrigger={{
            y: window.innerHeight * 0.25,
            fadeHeadY: window.innerHeight * 0.25,
          }}
          sx={{
            "&:before": {
              transition: ".3s",
            },
          }}
        />
      )}
      <GenreContent genre={genre} />
    </>
  );
};
