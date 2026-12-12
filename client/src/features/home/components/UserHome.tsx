import { CardSlider, DelayFade, LoadingBubblesPage } from "@/components";

import { AlbumCards } from "@/features/albums";
import { Card } from "@/components/misc/List/CardView";
import { GenericCard } from "@/types";
import { Card as PlaylistCard, PlaylistCards } from "@/features/playlists";
import { Typography } from "@mui/material";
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
              // 80% of the other rows' card sizes (these are sized for a grid)
              width: {
                xs: "calc(0.8 * calc(100% - 16px) / 2.075)",
                sm: "calc(0.8 * calc(100% - 32px) / 3)",
                md: "calc(0.8 * calc(100% - 48px) / 4)",
                lg: "calc(0.8 * calc(100% - 64px) / 5)",
                xl: "calc(0.8 * calc(100% - 80px) / 6)",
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
    : section.type == "discover" || section.type == "mood"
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
  if (section.type == "mood")
    // the mixes' names are on their covers
    return (
      <PlaylistCards
        title={section.title}
        playlists={section.playlists}
        moreUrl={`/explore/moods/${section.params}`}
        hideTitles
      />
    );
  if (section.type == "videos") {
    // played on through the chart, like the explore page's Trending Videos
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

  const empty =
    !feed.mixes.length && !feed.jumpBackIn.length && !feed.sections.length;

  return (
    <DelayFade
      in={Boolean(feed)}
      sx={{ display: "flex", flexDirection: "column", gap: 5 }}
    >
      {feed.mixes.length > 0 && (
        // the covers carry the mixes' names; their artists go underneath
        <PlaylistCards title="Your mixes" playlists={feed.mixes} hideTitles />
      )}
      {feed.building && !feed.mixes.length && (
        <Typography color="text.secondary">
          Making your mixes from what you play and save…
        </Typography>
      )}
      {feed.jumpBackIn.length > 0 && <JumpBackIn items={feed.jumpBackIn} />}
      {/* the rest in the order the server laid out for the day */}
      {feed.sections.map((section) => (
        <Section key={sectionKey(section)} section={section} />
      ))}
      {empty && !feed.building && (
        <Typography color="text.secondary">
          Play and save some music: your mixes and recommendations will show up
          here.
        </Typography>
      )}
    </DelayFade>
  );
};
