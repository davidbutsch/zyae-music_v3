import type { Player } from "./playerReducer";

// The queue and where it was, kept on this device so the app opens on the
// same track after a reload or a restart. The position in the track is kept
// apart, since it changes every few seconds and the queue can be long.
const QUEUE_KEY = "playback";
const TIME_KEY = "playbackTime";

type SavedQueue = Pick<
  Player,
  "queue" | "oldQueue" | "activeQueueIndex" | "queuedEnd" | "queueSource" | "options"
>;

const readQueue = (): SavedQueue | null => {
  try {
    const saved = JSON.parse(localStorage.getItem(QUEUE_KEY) || "null");
    if (
      !saved ||
      !Array.isArray(saved.queue) ||
      !Array.isArray(saved.oldQueue) ||
      typeof saved.activeQueueIndex !== "number" ||
      !saved.queue[saved.activeQueueIndex]
    )
      return null;
    return { queuedEnd: 0, ...saved };
  } catch {
    return null;
  }
};

/** what was playing when the app was last open, read once at startup */
export const savedQueue = readQueue();

export const saveQueue = (player: Player) => {
  const saved: SavedQueue = {
    queue: player.queue,
    oldQueue: player.oldQueue,
    activeQueueIndex: player.activeQueueIndex,
    queuedEnd: player.queuedEnd,
    queueSource: player.queueSource,
    options: player.options,
  };
  try {
    if (player.queue.length)
      localStorage.setItem(QUEUE_KEY, JSON.stringify(saved));
    else localStorage.removeItem(QUEUE_KEY);
  } catch {
    // storage full or blocked: the next start just opens without a track
  }
};

export const saveTime = (trackId: string, time: number) => {
  try {
    localStorage.setItem(TIME_KEY, JSON.stringify({ trackId, time }));
  } catch {
    // as above
  }
};

/** where the track was left, if that track is still the one playing */
export const savedTime = (trackId: string): number => {
  try {
    const saved = JSON.parse(localStorage.getItem(TIME_KEY) || "null");
    return saved?.trackId === trackId && typeof saved.time === "number"
      ? saved.time
      : 0;
  } catch {
    return 0;
  }
};
