import { Stack, Typography } from "@mui/material";

import { List } from "@/components";
import { TracksList } from "@/features/tracks";
import { GenericCard } from "@/types";
import { useDownloads } from "../hooks";

const megabytes = (bytes: number) =>
  bytes >= 1e9
    ? `${(bytes / 1e9).toFixed(1)} GB`
    : `${Math.max(1, Math.round(bytes / 1e6))} MB`;

/**
 * What is downloaded: the albums and playlists, then every downloaded track (played
 * as one queue, offline too). On the Saved page, and the home page when offline.
 */
export const Downloads = () => {
  const { tracks, collections, size } = useDownloads();

  if (!tracks.length && !collections.length)
    return (
      <Typography color="text.secondary">
        Nothing is downloaded yet. Download tracks, albums or playlists from their
        menus to play them without a connection.
      </Typography>
    );

  const cards: GenericCard[] = collections.map((collection) => ({
    id: collection.id,
    type: collection.type,
    title: collection.title,
    sub: collection.sub,
    thumbnails: collection.thumbnails,
  }));

  return (
    <Stack gap={5}>
      <Typography color="text.secondary" mb={-3}>
        {tracks.length} {tracks.length == 1 ? "track" : "tracks"}
        {size > 0 && ` • ${megabytes(size)}`}
      </Typography>
      {cards.length > 0 && <List items={cards} view="cards" />}
      {tracks.length > 0 && (
        <TracksList
          title="Tracks"
          variant="playlist"
          tracks={tracks}
          queueSource={{ title: "Downloads" }}
          localQueue
          buttons={[{ variant: "shuffle" }]}
        />
      )}
    </Stack>
  );
};
