import { CardSlider, DelayFade, FontIcon, LoadingBubblesPage } from "@/components";

import { AlbumCards } from "@/features/albums";
import { Card } from "@/components/misc/List/CardView";
import { GenericCard } from "@/types";
import { Card as PlaylistCard, PlaylistCards } from "@/features/playlists";
import { Stack, Typography } from "@mui/material";
import { useAppNavigate } from "@/hooks";
import { HomeSection, useHomeFeed } from "../api/getHomeFeed";
import { RadioCard } from "./RadioCard";
import { ArtistPicker } from "./ArtistPicker";
import { VideoSlider } from "@/features/search/components/VideoSlider";
import { DiscoverSlider } from "@/features/genres";

const JumpBackIn = ({ items }: { items: GenericCard[] }) => {
  const navigate = useAppNavigate();

  // titled by the slider itself, like the other rows, so the title lines up with its buttons
  return (
    <CardSlider title="Jump back in">
      {items.map((item) => (
        <Card
          key={item.id}
          item={item}
          elementProps={{
            onClick: () => navigate(`/${item.type}/${item.id}`),
            sx: {
              // 70% of the other rows' card sizes (these are sized for a grid)
              width: {
                xs: "calc(0.7 * calc(100% - 16px) / 2.075)",
                sm: "calc(0.7 * calc(100% - 32px) / 3)",
                md: "calc(0.7 * calc(100% - 48px) / 4)",
                lg: "calc(0.7 * calc(100% - 64px) / 5)",
                xl: "calc(0.7 * calc(100% - 80px) / 6)",
              },
              maxWidth: "none",
              ...(item.type == "artist" && {
                "> img": { borderRadius: "100% !important" },
              }),
            },
          }}
        />
      ))}
    </CardSlider>
  );
};

const sectionKey = (section: HomeSection) =>
  section.type == "radio"
    ? section.radio.id
    : section.type == "artistVideos"
    ? `videos-${section.artist.id}`
    : section.type == "discover"
    ? `${section.type}-${section.params}`
    : section.title;

const Section = ({ section }: { section: HomeSection }) => {
  if (section.type == "radio") return <RadioCard radio={section.radio} />;
  if (section.type == "discover")
    return (
      <DiscoverSlider
        title={section.title}
        items={section.items}
        moreUrl={`/genres/${section.params}`}
      />
    );
  if (section.type == "artistVideos") {
    // "More" goes to the artist's music videos, as from their page
    const title = `Videos from ${section.artist.name}`;
    const queryParams = `?compressed=true&title=${encodeURIComponent(title)}`;
    return (
      <VideoSlider
        title={title}
        videos={section.tracks}
        moreUrl={`/playlist/${section.playlistId}/${queryParams}`}
        queueSource={{
          title,
          id: section.playlistId,
          queryParams,
          type: "playlist",
        }}
      />
    );
  }
  if (section.type == "videos") {
    // played on through the chart, like the Charts page's Top Tracks
    const queryParams = `?compressed=true&title=${section.title}`;
    return (
      <VideoSlider
        title={section.title}
        videos={section.tracks}
        moreUrl={`/playlist/${section.playlistId}/${queryParams}`}
        queueSource={{
          title: "Trending",
          id: section.playlistId,
          queryParams,
          type: "playlist",
        }}
      />
    );
  }
  return (
    <AlbumCards
      title={section.title}
      albums={section.albums}
      leading={
        section.playlist && (
          <PlaylistCard
            key={section.playlist.id}
            playlist={section.playlist}
            carousel
            hideTitle
          />
        )
      }
    />
  );
};

/** Shown until the user has mixes: what to do to get them. */
const MixesComing = () => (
  <Stack
    direction="row"
    gap={2}
    sx={{
      alignItems: "center",
      p: { xs: 2, sm: 2.5 },
      maxWidth: 640,
      borderRadius: 3,
      bgcolor: "rgba(255,255,255,.05)",
      border: "1px solid rgba(255,255,255,.08)",
    }}
  >
    <Stack
      sx={{
        flexShrink: 0,
        width: 48,
        height: 48,
        borderRadius: "100%",
        alignItems: "center",
        justifyContent: "center",
        bgcolor: "rgba(255,255,255,.08)",
        color: "text.primary",
      }}
    >
      <FontIcon icon="fi fi-rr-headphones" size={22} />
    </Stack>
    <Stack gap={0.25} minWidth={0}>
      <Typography fontWeight={500}>Your mixes are on the way</Typography>
      <Typography color="text.secondary" fontSize={14}>
        Keep listening and saving music you like. The more you play, the more
        personalized your home page gets.
      </Typography>
    </Stack>
  </Stack>
);

/** The home page of a signed-in user: their mixes and recommendations. */
export const UserHome = () => {
  const { data: feed } = useHomeFeed();

  if (!feed) return <LoadingBubblesPage />;

  // a new user: nothing to make mixes from until they pick a few artists
  if (feed.needsOnboarding)
    return (
      <DelayFade in>
        <ArtistPicker />
      </DelayFade>
    );

  return (
    <DelayFade
      in={Boolean(feed)}
      sx={{ display: "flex", flexDirection: "column", gap: 5 }}
    >
      {feed.mixes.length > 0 ? (
        // the covers carry the mixes' names; their artists go underneath
        <PlaylistCards title="Your mixes" playlists={feed.mixes} hideTitles />
      ) : (
        <MixesComing />
      )}
      {feed.jumpBackIn.length > 0 && <JumpBackIn items={feed.jumpBackIn} />}
      {/* four of their albums on the covers: the names go underneath */}
      {feed.dailyMoods?.length > 0 && (
        <PlaylistCards title="Daily Moods" playlists={feed.dailyMoods} hideTitles />
      )}
      {/* the rest in the order the server laid out for the day */}
      {feed.sections.map((section) => (
        <Section key={sectionKey(section)} section={section} />
      ))}
    </DelayFade>
  );
};
