/**
 * Who a vertical drag on the lyrics belongs to: the lyrics (scrolling them) or the
 * expanded player card (pulling it down to close it).
 *
 * - Dragging up always scrolls the lyrics.
 * - Dragging down pulls the card, unless the user has just been using the lyrics:
 *   they scrolled them, or pulled the card from there and let it bounce back. Then
 *   a downward drag scrolls the lyrics for a while.
 * - When the lyrics cannot scroll further down (at the top), the card takes it.
 *
 * The card's drag lives in BottomBar and the lyrics in LyricsView; this is the bit
 * of state they share. There is one player, so a module-level object is enough.
 */

// how long the lyrics keep downward drags after the user last used them
const CLAIM_MS = 5000;

let claimedUntil = 0;
// the user scrolled the lyrics away from the current line and is reading
let browsing = false;
// the drag in progress started on the lyrics and is pulling the card
let pullingCard = false;

export const lyricsGesture = {
  /** The lyrics keep downward drags for a while: the user is using them. */
  claim() {
    claimedUntil = Date.now() + CLAIM_MS;
  },
  /** Downward drags go back to the card (the lyrics follow the track again). */
  release() {
    claimedUntil = 0;
  },
  setBrowsing(value: boolean) {
    browsing = value;
  },
  /** Whether a downward drag starting on these lyrics should scroll them. */
  ownsDownwardDrag(scroller: HTMLElement) {
    if (scroller.scrollTop <= 0) return false;
    return browsing || Date.now() < claimedUntil;
  },
  get pullingCard() {
    return pullingCard;
  },
  set pullingCard(value: boolean) {
    pullingCard = value;
  },
};
