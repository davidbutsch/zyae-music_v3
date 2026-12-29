import { PayloadAction, createSlice } from "@reduxjs/toolkit";

import { QueueSource } from "@/features/player";
import { Track } from "@/features/tracks";
import { savedQueue } from "./playbackStorage";

const fisherYatesShuffle = (queue: Player["queue"], fixedIndex?: number) => {
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    if (i === fixedIndex || j === fixedIndex) continue;

    const temp = queue[i];
    queue[i] = queue[j];
    queue[j] = temp;
  }
  return queue;
};

export type Player = {
  isPlaying: boolean;
  queue: Track[];
  oldQueue: Track[];
  activeQueueIndex: number;
  /**
   * Where the tracks the user queued end (the place past the last of them): they
   * play after the current track, before the rest, and the next one queued joins
   * the end of them. Taken as no earlier than the place after the current track.
   */
  queuedEnd: number;
  queueSource: QueueSource;
  loadingAudio: Boolean;
  /** a music video's video (not its audio) has not loaded yet */
  loadingVideo: boolean;
  /** the playing track was cued (a shared track): it loads without playing */
  cued: boolean;
  options: {
    shuffle: Boolean;
    loop: Boolean;
  };
};

const initialState: Player = {
  isPlaying: false,
  queue: [],
  oldQueue: [],
  activeQueueIndex: 0,
  queuedEnd: 0,
  queueSource: { title: "Suggested tracks" },
  loadingAudio: false,
  loadingVideo: false,
  cued: false,
  options: {
    shuffle: false,
    loop: false,
  },
  // the last session's queue, paused (see playbackStorage)
  ...savedQueue,
};

const playerSlice = createSlice({
  name: "player",
  initialState,
  reducers: {
    setPlayback: (state, action: PayloadAction<boolean>) => {
      state.isPlaying = action.payload;
    },
    setQueue: (
      state,
      action: PayloadAction<Track[] | { fixedIndex?: number; tracks: Track[] }>
    ) => {
      state.queuedEnd = 0;
      if (Array.isArray(action.payload)) state.queue = action.payload;
      else {
        // the given track plays (0 is a track too: the first one), else the start
        state.activeQueueIndex = action.payload.fixedIndex ?? 0;

        if (state.options.shuffle) {
          state.oldQueue = [...action.payload.tracks];
          const queue = fisherYatesShuffle(
            [...action.payload.tracks],
            action.payload.fixedIndex
          );
          state.queue = queue;
        } else {
          state.queue = action.payload.tracks;
        }
      }
    },
    setOldQueue: (state, action: PayloadAction<Track[]>) => {
      state.oldQueue = action.payload;
    },
    setActiveQueueIndex: (state, action: PayloadAction<number>) => {
      state.activeQueueIndex = action.payload;
    },
    setQueueSource: (state, action: PayloadAction<QueueSource>) => {
      state.queueSource = action.payload;
    },
    // a queue set up to play, paused on its track until the play button (a shared
    // track): see `cued`
    cueQueue: (
      state,
      action: PayloadAction<{
        tracks: Track[];
        index: number;
        source: QueueSource;
      }>
    ) => {
      const { tracks, index, source } = action.payload;
      state.queue = tracks;
      state.oldQueue = [...tracks];
      state.activeQueueIndex = index;
      state.queuedEnd = 0;
      state.queueSource = source;
      state.options.shuffle = false;
      state.isPlaying = false;
      state.cued = true;
    },
    clearCued: (state, _action: PayloadAction<void>) => {
      state.cued = false;
    },
    // after the current track and the tracks queued before these
    addToQueue: (state, action: PayloadAction<Track[]>) => {
      const at = Math.min(
        state.queue.length,
        Math.max(state.activeQueueIndex + 1, state.queuedEnd || 0)
      );
      state.queue.splice(at, 0, ...action.payload);
      state.queuedEnd = at + action.payload.length;
    },
    // takes the track at this place out of the queue (and out of the order
    // turning shuffle off goes back to)
    removeFromQueue: (state, action: PayloadAction<number>) => {
      const index = action.payload;
      const [removed] = state.queue.splice(index, 1);
      if (!removed) return;
      if (index < state.activeQueueIndex) state.activeQueueIndex--;
      if (index < state.queuedEnd) state.queuedEnd--;

      if (state.options.shuffle) {
        const old = state.oldQueue.findIndex((track) => track.id === removed.id);
        if (old >= 0) state.oldQueue.splice(old, 1);
      }
    },
    // moves the track at one place in the queue to another
    moveInQueue: (state, action: PayloadAction<{ from: number; to: number }>) => {
      const { from, to } = action.payload;
      const active = state.activeQueueIndex;
      const [moved] = state.queue.splice(from, 1);
      if (!moved) return;
      state.queue.splice(to, 0, moved);

      // a queued track moved out of the queued ones, or another moved in among them
      const end = state.queuedEnd;
      if (from > state.activeQueueIndex && from < end && to >= end - 1)
        state.queuedEnd = to === end - 1 ? end : end - 1;
      else if (from >= end && to < end && to > state.activeQueueIndex)
        state.queuedEnd = end + 1;

      if (from === active) state.activeQueueIndex = to;
      else if (from < active && to >= active) state.activeQueueIndex--;
      else if (from > active && to <= active) state.activeQueueIndex++;
    },
    clearQueue: (state, _action: PayloadAction<void>) => {
      state.queue = [];
      state.activeQueueIndex = 0;
      state.queuedEnd = 0;
    },
    skipForward: (state, _action: PayloadAction<void>) => {
      if (state.queue.length > state.activeQueueIndex + 1)
        state.activeQueueIndex = state.activeQueueIndex + 1;
      else state.isPlaying = false;
    },
    skipBackward: (state, _action: PayloadAction<void>) => {
      const audio = document.querySelector<HTMLAudioElement>("#audio");
      if (!audio) return;

      if (state.activeQueueIndex !== 0) {
        if (audio.currentTime > 5) audio.currentTime = 0;
        else state.activeQueueIndex = state.activeQueueIndex - 1;
      } else audio.currentTime = 0;
    },
    setLoadingAudio: (state, action: PayloadAction<boolean>) => {
      state.loadingAudio = action.payload;
    },
    setLoadingVideo: (state, action: PayloadAction<boolean>) => {
      state.loadingVideo = action.payload;
    },
    // only the option: for a queue about to be replaced (setQueue shuffles it then).
    // setShuffle would rearrange the queue being replaced, from a stale oldQueue
    setShuffleOption: (state, action: PayloadAction<Boolean>) => {
      state.options.shuffle = action.payload;
    },
    setShuffle: (state, action: PayloadAction<Boolean>) => {
      // already so: rearranging again would lose the order to go back to
      if (Boolean(state.options.shuffle) === Boolean(action.payload)) return;

      const enableShuffle = () => {
        state.options.shuffle = true;
        state.oldQueue = [...state.queue];
        const queue = fisherYatesShuffle(
          [...state.queue],
          state.activeQueueIndex
        );
        state.queue = queue;
      };

      const disableShuffle = () => {
        state.options.shuffle = false;
        const index = state.oldQueue.findIndex(
          (oldQueueTrack) =>
            oldQueueTrack.id === state.queue[state.activeQueueIndex].id
        );
        state.activeQueueIndex = index >= 0 ? index : 0;
        state.queue = [...state.oldQueue];
      };

      if (action.payload) enableShuffle();
      else disableShuffle();
      // the order is new: the tracks queued are mixed in with the rest
      state.queuedEnd = 0;
    },
  },
});

export const {
  setPlayback,
  setQueue,
  setOldQueue,
  setActiveQueueIndex,
  setQueueSource,
  cueQueue,
  clearCued,
  addToQueue,
  removeFromQueue,
  moveInQueue,
  clearQueue,
  skipForward,
  skipBackward,
  setLoadingAudio,
  setLoadingVideo,
  setShuffle,
  setShuffleOption,
} = playerSlice.actions;

export default playerSlice.reducer;
