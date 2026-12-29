import { useEffect, useRef } from "react";

import { useAppDispatch } from "@/hooks";
import { useNotification } from "@/providers";
import { addToQueue } from "@/stores";
import { Track } from "../types";

// a drag only counts as a swipe past this many pixels (as in QueueList)
const AXIS_LOCK_PX = 10;
// a swipe left this far (or a flick) queues the track
const QUEUE_PX = 72;
const FLICK_PX_PER_MS = 0.5;
// the row stops following the finger here, and moves less past it
const MAX_PX = 110;

/**
 * Swiping a track's row left adds it to the queue: the row slides with the finger
 * (showing what lies past its right edge), then springs back. Spread `handlers` on
 * the row and give it `ref`; a click that ends a swipe is swallowed (see `swiped`).
 * `onDrag` hears how far the row is across (0 to 1 is the way to queuing it).
 */
export const useSwipeToQueue = (
  track: Track,
  { enabled = true, onDrag }: { enabled?: boolean; onDrag?: (share: number) => void } = {},
) => {
  const dispatch = useAppDispatch();
  const { setNotification } = useNotification();

  const ref = useRef<HTMLDivElement>(null);
  const swipe = useRef<{
    x: number;
    y: number;
    axis: "x" | "y" | null;
    dx: number;
    trail: { x: number; t: number }[];
  } | null>(null);
  const swallowClick = useRef(false);

  // Up and down is the browser's own (it scrolls the page without waiting on any
  // script), sideways is the swipe's: the browser never starts scrolling the page
  // mid-swipe (pointercancel, snapping the row back). This used to be a
  // non-passive touchmove listener on every row, calling preventDefault once the
  // swipe was sideways: with one under the finger, iOS waited on the main thread
  // before each scroll, which lagged on long lists.
  useEffect(() => {
    const row = ref.current;
    if (!row || !enabled) return;
    row.style.touchAction = "pan-y";
    return () => {
      row.style.touchAction = "";
    };
  }, [enabled]);

  const place = (dx: number, animate: boolean) => {
    const row = ref.current;
    if (!row) return;
    // let go, the row's own transition springs it back
    row.style.transition = animate ? "" : "none";
    row.style.transform = dx ? `translateX(${dx}px)` : "";
    onDrag?.(Math.min(1, -dx / QUEUE_PX));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    swallowClick.current = false;
    if (!enabled || e.button > 0 || e.pointerType === "mouse") return;
    swipe.current = {
      x: e.clientX,
      y: e.clientY,
      axis: null,
      dx: 0,
      trail: [{ x: e.clientX, t: e.timeStamp }],
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = swipe.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (!s.axis) {
      if (Math.hypot(dx, dy) < AXIS_LOCK_PX) return;
      s.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      // up and down scrolls the page
      if (s.axis === "y") {
        swipe.current = null;
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
    }

    s.dx = dx;
    s.trail.push({ x: e.clientX, t: e.timeStamp });
    if (s.trail.length > 5) s.trail.shift();

    // only leftwards; past the most, it gives a little
    const left = Math.max(0, -dx);
    const shown = left <= MAX_PX ? left : MAX_PX + (left - MAX_PX) * 0.2;
    place(-shown, false);
  };

  const onPointerUp = () => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || s.axis !== "x") return;
    swallowClick.current = true;

    const first = s.trail[0];
    const last = s.trail[s.trail.length - 1];
    const velocity = (last.x - first.x) / Math.max(last.t - first.t, 1);
    const queued =
      s.dx <= -QUEUE_PX || (s.dx < -AXIS_LOCK_PX * 2 && velocity < -FLICK_PX_PER_MS);

    place(0, true);
    if (!queued) return;

    dispatch(addToQueue([track]));
    navigator.vibrate?.(10);
    setNotification({
      message: "Added to queue",
      thumbnail: track.thumbnails[0]?.url,
    });
  };

  /** whether this click ended a swipe (and so must not play the track) */
  const swiped = () => {
    const was = swallowClick.current;
    swallowClick.current = false;
    return was;
  };

  return {
    ref,
    swiped,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: onPointerUp,
    },
  };
};
