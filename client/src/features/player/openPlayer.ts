const OPEN_PLAYER = "open-player";

/** Opens the full player on phones (the bottom bar's card); no effect on desktop. */
export const openPlayer = () => window.dispatchEvent(new Event(OPEN_PLAYER));

/** Calls `open` whenever something asks for the player to be opened. */
export const onOpenPlayer = (open: () => void) => {
  window.addEventListener(OPEN_PLAYER, open);
  return () => window.removeEventListener(OPEN_PLAYER, open);
};

const CLOSE_PLAYER = "close-player";

/** Minimizes the full player on phones (e.g. to show a page a toast links to). */
export const closePlayer = () => window.dispatchEvent(new Event(CLOSE_PLAYER));

/** Calls `close` whenever something asks for the player to be minimized. */
export const onClosePlayer = (close: () => void) => {
  window.addEventListener(CLOSE_PLAYER, close);
  return () => window.removeEventListener(CLOSE_PLAYER, close);
};

/** How the open player's card slides up and down (see BottomBar). */
export const SHEET_MS = 500;
export const SHEET_EASING = "cubic-bezier(.32, .72, 0, 1)";
