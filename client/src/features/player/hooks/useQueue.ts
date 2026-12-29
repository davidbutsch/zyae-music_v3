import { Track, getTrackQueue } from "@/features/tracks";
import {
  setActiveQueueIndex,
  setPlayback,
  setQueue,
  setQueueSource,
  setShuffleOption,
} from "@/stores";
import { useCallback, useState } from "react";

import { QueueSource } from "..";
import { openPlayer } from "../openPlayer";
import { useAppDispatch, useAppSelector } from "@/hooks";
import { markItemPlayed } from "@/features/saved/api/markItemPlayed";
import {
  isDownloaded,
  isOffline,
  offlineCollection,
  offlineReady,
} from "@/features/offline";

/**
 * The queue without a server: the downloaded album's or playlist's tracks, or the
 * track alone.
 */
const offlineQueue = (queueSource?: QueueSource, track?: Track): Track[] => {
  const collection = queueSource?.id ? offlineCollection(queueSource.id) : null;
  if (collection) return collection.data.tracks;
  return track ? [track] : [];
};

// BUG different components (such as TracksList and ResultRow) which both call this hook create seperate hook instances.
// this means that playing a track in one component and then switching to a previously played track in another component
// will not actually switch the tracks playing (because that component is not aware that other tracks have been played
// (it only has access to its own state(because its a seperate instance)))

type useQueueProps = {
  queueSource?: QueueSource;
  options?: { shuffle?: Boolean; fixedIndex?: boolean };
  /** the queue itself (such as the downloaded tracks): the server is not asked for one */
  tracks?: Track[];
  /**
   * Playing the track that is already playing opens the player instead (on phones;
   * resumed if paused). Off where playing it means starting something new from it,
   * such as a radio from its seed.
   */
  openIfPlaying?: boolean;
};

export const useQueue = ({
  queueSource,
  options,
  tracks,
  openIfPlaying = true,
}: useQueueProps = {}) => {
  if (!options) {
    options = {
      shuffle: false,
      fixedIndex: true,
    };
  }

  const dispatch = useAppDispatch();
  const signedIn = useAppSelector((state) => Boolean(state.user));
  const currentId = useAppSelector(
    (state) => state.player.queue[state.player.activeQueueIndex]?.id
  );
  const isPlaying = useAppSelector((state) => state.player.isPlaying);

  // all this is a temporary solution (force state update)
  const [, updateState] = useState();
  const forceUpdate = useCallback(() => updateState({} as any), []);

  const [status, setStatus] = useState<
    "idle" | "loading" | "error" | "success"
  >("idle");

  // `source` overrides the hook's queueSource (known only once a radio is made)
  const playQueue = async (track?: Track, source: QueueSource | undefined = queueSource) => {
    const queueSource = source;
    if (openIfPlaying && track && currentId && track.id == currentId) {
      if (!isPlaying) dispatch(setPlayback(true));
      openPlayer();
      return;
    }
    await offlineReady;
    // offline, only downloaded tracks play
    if (track && isOffline() && !isDownloaded(track.id)) return;
    setStatus("loading");
    if (track) {
      dispatch(setQueue([track]));
      dispatch(setActiveQueueIndex(0));
    }
    dispatch(setQueueSource(queueSource || { title: "Suggested tracks" }));

    // for sorting saved items by recently played
    const savedId = queueSource?.savedId || queueSource?.id;
    if (signedIn && savedId) markItemPlayed(savedId);

    let queue: Track[];
    if (tracks) queue = tracks;
    else
      try {
        queue = await getTrackQueue(
          queueSource?.id || track?.id!,
          queueSource?.type
        );
      } catch {
        queue = offlineQueue(queueSource, track);
      }
    if (isOffline()) queue = queue.filter((queued) => isDownloaded(queued.id));
    if (!queue.length) {
      setStatus("error");
      return;
    }
    // suggestions are shuffled; a list given here plays in its order, like a playlist
    if ((!queueSource?.type && !tracks) || options?.shuffle)
      dispatch(setShuffleOption(true));
    else dispatch(setShuffleOption(false));

    const index = queue.findIndex((queueTrack) => queueTrack.id == track?.id);
    dispatch(
      setQueue({
        tracks: queue,
        fixedIndex: options?.fixedIndex ? (index >= 0 ? index : 0) : undefined,
      })
    );
    dispatch(setQueueSource(queueSource || { title: "Suggested tracks" }));
    setStatus("success");

    forceUpdate();
  };

  return { playQueue, status };
};
