import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Box, Typography } from "@mui/material";

import { ArtistText } from "@/features/artists";
import { useAppDispatch, useAppSelector } from "@/hooks";
import {
  moveInQueue,
  removeFromQueue,
  setActiveQueueIndex,
  setPlayback,
} from "@/stores";

// a drag only counts as a swipe past this many pixels (as in PlayerBar)
const AXIS_LOCK_PX = 10;
// a swipe this far across the row (as a share of its width), or a flick, removes it
const REMOVE_SHARE = 0.35;
const FLICK_PX_PER_MS = 0.5;
// dragging a track this close to the top or bottom of the list scrolls it
const EDGE_PX = 56;
const EDGE_SPEED_PX = 10;
const SHIFT_MS = 200;
// the dragged row, lifted a little
const LIFTED = "scale(1.02)";

type Drag = { from: number; to: number; height: number };

/**
 * The tracks coming up after the current one. Tapping a track plays it, the handle
 * on the right drags it to another place, and swiping it sideways removes it.
 *
 * Rows move with transforms (never re-laid out mid-gesture); the queue itself
 * changes only once a gesture is over.
 */
export const QueueList = ({
  scrollerRef,
}: {
  // the element the list scrolls in, scrolled while a track is dragged to its edges
  scrollerRef: React.RefObject<HTMLElement>;
}) => {
  const dispatch = useAppDispatch();
  const { queue, activeQueueIndex } = useAppSelector((state) => state.player);

  const start = activeQueueIndex + 1;
  const upcoming = queue.slice(start);

  // keys that stay with a track as it moves, even for a track queued twice
  const seen = new Map<string, number>();
  const keys = upcoming.map((track) => {
    const n = seen.get(track.id) ?? 0;
    seen.set(track.id, n + 1);
    return `${track.id}:${n}`;
  });

  // gestures outlive renders: they read the latest list from here
  const latest = useRef({ start, keys });
  latest.current = { start, keys };

  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const contentRefs = useRef(new Map<string, HTMLDivElement>());

  // --- dragging a track by its handle to another place ---

  const [drag, setDrag] = useState<Drag | null>(null);
  // the drop has to land without the other rows animating back: see below
  const [instant, setInstant] = useState(false);
  const dragging = useRef<{
    key: string;
    from: number;
    to: number;
    height: number;
    startY: number;
    startScroll: number;
    y: number;
    frame: number;
  } | null>(null);
  // where the dropped row was drawn, relative to its new place
  const dropped = useRef<{ key: string; offset: number } | null>(null);

  const dragOffset = () => {
    const d = dragging.current!;
    const scroll = scrollerRef.current?.scrollTop ?? 0;
    return d.y - d.startY + scroll - d.startScroll;
  };

  const followPointer = () => {
    const d = dragging.current;
    if (!d) return;

    const dy = dragOffset();
    const row = rowRefs.current.get(d.key);
    if (row) row.style.transform = `translateY(${dy}px) ${LIFTED}`;

    const last = latest.current.keys.length - 1;
    const to = Math.min(last, Math.max(0, d.from + Math.round(dy / d.height)));
    if (to !== d.to) {
      d.to = to;
      setDrag({ from: d.from, to, height: d.height });
    }
  };

  // near the top or bottom of the list, scroll it along
  const edgeScroll = () => {
    const d = dragging.current;
    const scroller = scrollerRef.current;
    if (!d || !scroller) return;

    const rect = scroller.getBoundingClientRect();
    if (d.y < rect.top + EDGE_PX) scroller.scrollTop -= EDGE_SPEED_PX;
    else if (d.y > rect.bottom - EDGE_PX) scroller.scrollTop += EDGE_SPEED_PX;
    followPointer();

    d.frame = requestAnimationFrame(edgeScroll);
  };

  const onHandleDown = (e: React.PointerEvent, i: number, key: string) => {
    if (dragging.current || e.button > 0) return;
    const row = rowRefs.current.get(key);
    if (!row) return;

    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);

    const height = row.offsetHeight;
    dragging.current = {
      key,
      from: i,
      to: i,
      height,
      startY: e.clientY,
      startScroll: scrollerRef.current?.scrollTop ?? 0,
      y: e.clientY,
      frame: 0,
    };
    setDrag({ from: i, to: i, height });
    dragging.current.frame = requestAnimationFrame(edgeScroll);
  };

  const onHandleMove = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    dragging.current.y = e.clientY;
    followPointer();
  };

  const onHandleUp = () => {
    const d = dragging.current;
    if (!d) return;
    cancelAnimationFrame(d.frame);

    dropped.current = {
      key: d.key,
      offset: dragOffset() - (d.to - d.from) * d.height,
    };
    dragging.current = null;

    // The other rows were moved aside with transforms; with the queue reordered
    // they are laid out there instead. Both change in one go, without animating.
    setInstant(true);
    setDrag(null);
    // where the track is now: the current track may have changed mid-drag
    const { start, keys } = latest.current;
    const from = keys.indexOf(d.key);
    const to = Math.min(keys.length - 1, Math.max(0, from + d.to - d.from));
    if (from >= 0 && to !== from)
      dispatch(moveInQueue({ from: start + from, to: start + to }));
  };

  // the dropped row glides from where it was let go into its place
  useLayoutEffect(() => {
    if (!instant) return;

    const drop = dropped.current;
    dropped.current = null;
    const row = drop && rowRefs.current.get(drop.key);
    if (row) {
      row.style.transition = "none";
      row.style.transform = `translateY(${drop.offset}px) ${LIFTED}`;
    }
    // applies the moves above (and the rows' unanimated reset) before animating
    void row?.offsetHeight;
    if (row) {
      row.style.transition = `transform ${SHIFT_MS}ms ease`;
      row.style.transform = "translateY(0px) scale(1)";
    }
    setInstant(false);
  }, [instant]);

  // --- swiping a track sideways to remove it ---

  const swipe = useRef<{
    key: string;
    x: number;
    y: number;
    axis: "x" | "y" | null;
    dx: number;
    trail: { x: number; t: number }[];
  } | null>(null);
  // a swipe ends with a click on the row, which must not play the track
  const swallowClick = useRef(false);
  const removing = useRef(new Set<string>());

  // Once a swipe is sideways the row keeps it: without this the browser may still
  // start scrolling the list mid-swipe (pointercancel), snapping the row back.
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const hold = (e: TouchEvent) => {
      if (swipe.current?.axis === "x" && e.cancelable) e.preventDefault();
    };
    list.addEventListener("touchmove", hold, { passive: false });
    return () => list.removeEventListener("touchmove", hold);
  }, [upcoming.length > 0]);

  const onRowDown = (e: React.PointerEvent, key: string) => {
    swallowClick.current = false;
    if (dragging.current || removing.current.has(key) || e.button > 0) return;
    swipe.current = {
      key,
      x: e.clientX,
      y: e.clientY,
      axis: null,
      dx: 0,
      trail: [{ x: e.clientX, t: e.timeStamp }],
    };
  };

  const onRowMove = (e: React.PointerEvent) => {
    const s = swipe.current;
    if (!s) return;
    const content = contentRefs.current.get(s.key);
    if (!content) return;

    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (!s.axis) {
      if (Math.hypot(dx, dy) < AXIS_LOCK_PX) return;
      s.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      // up and down scrolls the list
      if (s.axis === "y") {
        swipe.current = null;
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      content.style.transition = "none";
    }

    s.dx = dx;
    s.trail.push({ x: e.clientX, t: e.timeStamp });
    if (s.trail.length > 5) s.trail.shift();

    const width = content.offsetWidth;
    content.style.transform = `translateX(${dx}px)`;
    content.style.opacity = String(1 - Math.min(Math.abs(dx) / width, 1) * 0.8);
  };

  const onRowUp = () => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || s.axis !== "x") return;
    swallowClick.current = true;

    const row = rowRefs.current.get(s.key);
    const content = contentRefs.current.get(s.key);
    if (!row || !content) return;

    const first = s.trail[0];
    const last = s.trail[s.trail.length - 1];
    const velocity = (last.x - first.x) / Math.max(last.t - first.t, 1);
    const width = content.offsetWidth;
    const far = Math.abs(s.dx) > width * REMOVE_SHARE;
    const flicked =
      Math.abs(velocity) > FLICK_PX_PER_MS &&
      Math.sign(velocity) === Math.sign(s.dx);

    content.style.transition = "transform .25s ease, opacity .25s ease";

    if (!far && !flicked) {
      content.style.transform = "";
      content.style.opacity = "";
      return;
    }

    // off the side, then the gap closes, then the track leaves the queue
    removing.current.add(s.key);
    content.style.transform = `translateX(${Math.sign(s.dx) * width}px)`;
    content.style.opacity = "0";
    setTimeout(() => {
      row
        .animate(
          [
            { height: `${row.offsetHeight}px` },
            { height: "0px", paddingTop: "0px", paddingBottom: "0px" },
          ],
          { duration: 180, easing: "ease", fill: "forwards" }
        )
        .finished.then(() => {
          removing.current.delete(s.key);
          const { start, keys } = latest.current;
          const index = keys.indexOf(s.key);
          if (index >= 0) dispatch(removeFromQueue(start + index));
        });
    }, 230);
  };

  const onRowClick = (i: number, key: string) => {
    if (swallowClick.current) {
      swallowClick.current = false;
      return;
    }
    if (removing.current.has(key)) return;
    dispatch(setActiveQueueIndex(start + i));
    dispatch(setPlayback(true));
  };

  if (!upcoming.length)
    return (
      <Typography sx={{ opacity: 0.5, py: 2 }}>Nothing up next</Typography>
    );

  return (
    <div ref={listRef}>
      {upcoming.map((track, i) => {
        const key = keys[i];
        const lifted = drag?.from === i;

        // the rows between where the track was and where it is going make room
        let shift = 0;
        if (drag && !lifted) {
          if (drag.from < drag.to && i > drag.from && i <= drag.to)
            shift = -drag.height;
          if (drag.from > drag.to && i >= drag.to && i < drag.from)
            shift = drag.height;
        }

        return (
          <div
            key={key}
            ref={(el) => {
              if (el) rowRefs.current.set(key, el);
              else rowRefs.current.delete(key);
            }}
            style={{
              position: "relative",
              zIndex: lifted ? 2 : 0,
              overflow: "hidden",
              // the lifted row is moved by the drag itself
              ...(!lifted && {
                transform: `translateY(${shift}px) scale(1)`,
                transition: instant ? "none" : `transform ${SHIFT_MS}ms ease`,
              }),
              ...(lifted && {
                transition: "none",
                borderRadius: 8,
                background: "rgba(255, 255, 255, .1)",
                boxShadow: "0 8px 24px rgba(0, 0, 0, .3)",
              }),
              // room for the lifted row's background around its content
              margin: "0 -8px",
              padding: "0 8px",
            }}
          >
            <div
              ref={(el) => {
                if (el) contentRefs.current.set(key, el);
                else contentRefs.current.delete(key);
              }}
              onPointerDown={(e) => onRowDown(e, key)}
              onPointerMove={onRowMove}
              onPointerUp={onRowUp}
              onPointerCancel={onRowUp}
              onClick={() => onRowClick(i, key)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "8px 0",
                cursor: "pointer",
                // sideways drags are swipes; up and down still scrolls
                touchAction: "pan-y",
                userSelect: "none",
                WebkitTapHighlightColor: "transparent",
              }}
            >
              <img
                src={track.thumbnails[0].url}
                alt=""
                loading="lazy"
                draggable={false}
                style={{
                  width: 48,
                  height: 48,
                  flexShrink: 0,
                  objectFit: "cover",
                  borderRadius: 6,
                  background: "rgba(255, 255, 255, .08)",
                }}
              />
              <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                <Typography fontWeight={500} noWrap>
                  {track.title}
                </Typography>
                <Typography color="text.secondary" fontSize={14} noWrap>
                  <ArtistText artists={track.artists} />
                </Typography>
              </Box>
              <Box
                aria-label="Drag to reorder"
                onPointerDown={(e) => onHandleDown(e, i, key)}
                onPointerMove={onHandleMove}
                onPointerUp={onHandleUp}
                onPointerCancel={onHandleUp}
                onClick={(e) => e.stopPropagation()}
                sx={{
                  flexShrink: 0,
                  alignSelf: "stretch",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "flex-end",
                  width: 44,
                  cursor: lifted ? "grabbing" : "grab",
                  // the handle drags; it never scrolls the list
                  touchAction: "none",
                  opacity: 0.6,
                }}
              >
                <svg width="20" height="14" viewBox="0 0 20 14" aria-hidden>
                  {[1, 7, 13].map((y) => (
                    <line
                      key={y}
                      x1="1"
                      x2="19"
                      y1={y}
                      y2={y}
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  ))}
                </svg>
              </Box>
            </div>
          </div>
        );
      })}
    </div>
  );
};
