import { configureStore } from "@reduxjs/toolkit";
import playerReducer from "./playerReducer";
import { userReducer } from "./userReducer";
import { saveQueue } from "./playbackStorage";

// reducers
export * from "./userReducer";
export * from "./playerReducer";
export { savedQueue, saveTime, savedTime } from "./playbackStorage";

export const store = configureStore({
  reducer: {
    user: userReducer,
    player: playerReducer,
  },
});
export type RootState = ReturnType<typeof store.getState>;

// keep the queue on this device whenever it changes (a moment later, so a burst
// of changes is written once), and before the page goes away
let savedPlayer = store.getState().player;
let saveTimeout: ReturnType<typeof setTimeout> | undefined;
const flushQueue = () => {
  clearTimeout(saveTimeout);
  saveTimeout = undefined;
  saveQueue(store.getState().player);
};
store.subscribe(() => {
  const player = store.getState().player;
  if (
    player.queue === savedPlayer.queue &&
    player.oldQueue === savedPlayer.oldQueue &&
    player.activeQueueIndex === savedPlayer.activeQueueIndex &&
    player.queueSource === savedPlayer.queueSource &&
    player.options === savedPlayer.options
  )
    return;
  savedPlayer = player;
  clearTimeout(saveTimeout);
  saveTimeout = setTimeout(flushQueue, 500);
});
window.addEventListener("pagehide", () => {
  if (saveTimeout) flushQueue();
});
export type AppDispatch = typeof store.dispatch;
