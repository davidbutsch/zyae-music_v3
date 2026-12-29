import {
  FontIcon,
  Playing,
  ProgressiveImage,
  RowHeader,
  ExplicitIcon,
} from "@/components";
import { ArtistLink, ArtistText } from "@/features/artists";
import { QueueSource, useQueue } from "@/features/player";
import { Track, TrackOptionsButton } from "@/features/tracks";
import { useAppNavigate, useAppSelector } from "@/hooks";
import { colors, theme } from "@/styles";
import {
  Box,
  ButtonBase,
  Grid,
  SxProps,
  Typography,
  styled,
  useMediaQuery,
} from "@mui/material";

import { Link } from "@mui/material";
import {
  forwardRef,
  memo,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Link as RouterLink } from "react-router-dom";
import { useSwipeToQueue, useTrackInPlaylists } from "../hooks";
import { SaveTrackButton } from "./SaveTrackButton";
import { DownloadedIcon } from "@/features/offline/components/DownloadedIcon";
import { usePlayable } from "@/features/offline/hooks";

type ThumbnailProps = {
  src: string;
  shy?: boolean;
  sx?: SxProps;
};
export const TrackThumbnail = ({
  src,
  shy = true,
  sx,
}: ThumbnailProps): JSX.Element => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  return (
    <ButtonBase
      sx={{
        borderRadius: { xs: 1 / 8, sm: 1 / 6 },
        overflow: "hidden",

        ...sx,
      }}
    >
      <FontIcon
        icon="zi-play"
        size={18}
        sx={{
          position: "absolute",

          width: "100%",
          height: "100%",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          bgcolor: "rgba(0, 0, 0, 0.5)",
          zIndex: 2,

          ...(xs && { opacity: "0 !important" }),
        }}
        className={shy ? " shy" : ""}
      />

      <ProgressiveImage
        src={src}
        sx={{
          // a square box: a video's wide picture is shrunk to fit inside it
          height: { xs: 48, sm: 36 },
          width: { xs: 48, sm: 36 },
          minWidth: { xs: 48, sm: 36 },
          objectFit: "contain",
        }}
      />
    </ButtonBase>
  );
};

const Row = styled(Grid)(({ theme }) =>
  theme.unstable_sx({
    py: 1,
    pl: { xs: 0, sm: 1 },

    "&:not(&:last-child)": {
      borderBottom: "1px solid rgba(255,255,255,.05)",
    },

    ".shy": {
      opacity: 0,
    },

    "&:hover .shy": {
      opacity: 1,
    },
  }),
);
Row.defaultProps = {
  container: true,
};

const Cell = styled(Grid)(({ theme }) =>
  theme.unstable_sx({
    display: "flex",
    alignItems: "center",

    "& p, h6, a": {
      overflow: "hidden",
      whiteSpace: "nowrap",
      textOverflow: "ellipsis",
    },
  }),
);
Cell.defaultProps = {
  item: true,
  zeroMinWidth: true,
};

type TrackRowProps = {
  track: Track;
  variant: "artist" | "album" | "playlist";
  emulateMobile?: boolean;
  shy?: boolean;
  /** numbered, as in a chart */
  ranked?: boolean;
  i: number;
  /** plays the i-th track (the same function for every row and render: see Tracks) */
  onPlay: (i: number) => void;
  /**
   * Reordering: the row's options give way to a handle that drags it (these handle
   * its pointer; the same object for every row and render), and it does not play.
   */
  reorder?: ReorderHandlers;
};

type ReorderHandlers = {
  down: (e: React.PointerEvent, i: number) => void;
  move: (e: React.PointerEvent) => void;
  up: () => void;
};

/** three lines: what reorders (the handle on each row, and the button that shows them) */
export const ReorderIcon = ({ size = 20 }: { size?: number }) => (
  <svg
    width={size}
    height={(size * 14) / 20}
    viewBox="0 0 20 14"
    aria-hidden
    style={{ display: "block" }}
  >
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
);

/** the handle a row is dragged by, at its right edge, where its options were */
const DragHandle = ({
  i,
  reorder,
}: {
  i: number;
  reorder: ReorderHandlers;
}) => (
  <Box
    aria-label="Drag to reorder"
    data-drag-handle
    onPointerDown={(e) => reorder.down(e, i)}
    onPointerMove={reorder.move}
    onPointerUp={reorder.up}
    onPointerCancel={reorder.up}
    onClick={(e) => e.stopPropagation()}
    sx={{
      alignSelf: "stretch",
      display: "flex",
      alignItems: "center",
      justifyContent: "flex-end",
      width: 56,
      pr: 1,
      cursor: "grab",
      // the handle drags; it never scrolls the page
      touchAction: "none",
      opacity: 0.6,
    }}
  >
    <ReorderIcon />
  </Box>
);

/** "Queue", just past a row's right edge: a row swiped left shows it */
const QueueTag = forwardRef<HTMLDivElement>(function QueueTag(_props, ref) {
  return (
    <Box
      ref={ref}
      aria-hidden
      sx={{
        position: "absolute",
        top: 0,
        bottom: 0,
        left: "100%",
        width: 110,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 1,
        opacity: 0.3,
        transition: "color .15s",
        pointerEvents: "none",
      }}
    >
      <FontIcon icon="fi-rr-list-music" size={16} />
      <Typography fontSize={14} fontWeight={500} color="inherit">
        Queue
      </Typography>
    </Box>
  );
});

/** a chart's rank, before the thumbnail */
const Rank = ({ i }: { i: number }) => (
  <Typography
    align="center"
    fontWeight={500}
    fontSize={14}
    color="text.secondary"
    sx={{ width: 24, mr: 1, flexShrink: 0 }}
  >
    {i + 1}
  </Typography>
);

// Memoized, and subscribed only to what it shows: a page re-renders on every scroll
// (its header follows the scroll) and the player's state changes several times as a
// track starts, and every row of a long list re-rendering each time froze the page.
const TrackRow = memo(function TrackRow({
  track,
  variant,
  emulateMobile,
  shy = true,
  ranked,
  i,
  onPlay,
  reorder,
}: TrackRowProps) {
  const sm = emulateMobile || useMediaQuery(theme.breakpoints.down("md"));

  const active = useAppSelector(
    (state) =>
      state.player.queue[state.player.activeQueueIndex]?.id == track.id,
  );
  const isPlaying = useAppSelector((state) => active && state.player.isPlaying);
  // reordering, a row only moves
  const playTrack = () => !reorder && onPlay(i);

  const saved = useTrackInPlaylists(track.id);
  // offline, a track that is not downloaded cannot play: faded, and not played
  const playable = usePlayable(track.id);
  const unplayableSx = playable ? {} : { opacity: 0.35 };

  // swiped left, the track is queued (see QueueTag, shown past the row's right edge)
  const queueTag = useRef<HTMLDivElement>(null);
  const swipe = useSwipeToQueue(track, {
    enabled: sm && playable && !reorder,
    onDrag: (share) => {
      const tag = queueTag.current;
      if (!tag) return;
      tag.style.opacity = String(Math.max(0.3, share));
      tag.style.color = share >= 1 ? colors.primary : "";
    },
  });

  if (sm)
    return (
      <Row
        ref={swipe.ref}
        {...swipe.handlers}
        onClick={(e) => {
          if (swipe.swiped()) return;
          if (e.target instanceof Element) {
            // if clicked target is not within a bottom sheet
            if (!e.target.closest("reach-portal") && playable) playTrack();
          }
        }}
        sx={{
          position: "relative",
          // sideways drags are swipes; up and down still scrolls
          touchAction: "pan-y",
          "&:active": {
            opacity: playable ? 0.75 : undefined,
          },
          transition: ".15s",
        }}
      >
        <QueueTag ref={queueTag} />
        {ranked && (
          <Cell>
            <Rank i={i} />
          </Cell>
        )}
        <Cell justifyContent="center">
          {variant == "album" ? (
            <Box
              position="relative"
              sx={{
                position: "relative",
                width: 30,

                display: "flex",
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              {active ? (
                <Playing color={colors.primary} isPlaying={isPlaying} />
              ) : (
                <Typography className="index" align="center" fontSize={14}>
                  {i + 1}
                </Typography>
              )}
            </Box>
          ) : (
            <>
              {active && (
                <Playing
                  isPlaying={isPlaying}
                  sx={{
                    position: "absolute",
                  }}
                />
              )}
              <TrackThumbnail
                src={track.thumbnails[0].url}
                sx={{
                  ...(active && {
                    filter: "brightness(50%)",
                  }),
                }}
              />
            </>
          )}
        </Cell>
        <Cell xs ml={1.5} sx={unplayableSx}>
          <Box
            sx={{
              position: "relative",

              overflow: "hidden",
              whiteSpace: "nowrap",
              textOverflow: "ellipsis",
            }}
            component="span"
          >
            <Typography
              fontWeight={500}
              sx={{
                cursor: "pointer",
                color: active ? colors.primary : "inherit",
              }}
            >
              {track.title}
              {track.isExplicit && <ExplicitIcon sx={{ px: 1 }} />}
            </Typography>
            <Typography color="text.secondary" fontSize={14}>
              <DownloadedIcon trackId={track.id} />
              <ArtistText artists={track.artists} />
            </Typography>
          </Box>
        </Cell>
        {reorder ? (
          <Cell sx={{ alignSelf: "stretch" }}>
            <DragHandle i={i} reorder={reorder} />
          </Cell>
        ) : (
          <Cell id="actionButtons">
            {/* hidden rather than removed when unsaved: its playlist drawer may be open */}
            <SaveTrackButton
              track={track}
              sx={saved ? undefined : { display: "none" }}
            />
            <TrackOptionsButton track={track} />
          </Cell>
        )}
      </Row>
    );
  else
    return (
      <Row
        sx={{
          "&:hover .index": {
            opacity: 0,
          },
        }}
      >
        {ranked && (
          <Cell>
            <Rank i={i} />
          </Cell>
        )}
        <Cell
          justifyContent="center"
          onClick={playable ? playTrack : undefined}
          sx={unplayableSx}
        >
          {variant == "album" ? (
            <Box position="relative" width="30px">
              <Typography className="index" align="center" fontSize={14}>
                {i + 1}
              </Typography>
              <FontIcon
                icon="zi-play"
                size={18}
                sx={{
                  position: "absolute",
                  top: 0,
                  left: 2,
                  width: "100%",
                  height: "100%",
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  cursor: "pointer",
                }}
                className={shy ? "shy" : ""}
              />
            </Box>
          ) : (
            <TrackThumbnail src={track.thumbnails[0].url} />
          )}
        </Cell>
        <Cell
          xs={!track.album?.id || variant == "playlist" ? 6.5 : 4.5}
          justifyContent="space-between"
          gap={1}
          sx={unplayableSx}
        >
          <Typography
            fontWeight={500}
            sx={{
              ml: 2,
              cursor: playable ? "pointer" : "default",
              "&:hover": { textDecoration: playable ? "underline" : "none" },
            }}
            onClick={playable ? playTrack : undefined}
          >
            {track.title}
          </Typography>
          {track.isExplicit && <ExplicitIcon sx={{ pr: 2 }} />}
        </Cell>
        <Cell xs sx={unplayableSx}>
          <Typography color="text.secondary">
            <DownloadedIcon trackId={track.id} />
            <ArtistLink artists={track.artists} />
          </Typography>
        </Cell>
        <Cell xs>
          <Link
            component={RouterLink}
            to={`/album/${track.album?.id}`}
            color="text.secondary"
          >
            {track.album?.title}
          </Link>
        </Cell>
        {reorder ? (
          <Cell sx={{ alignSelf: "stretch" }}>
            <DragHandle i={i} reorder={reorder} />
          </Cell>
        ) : (
          <Cell>
            <SaveTrackButton
              track={track}
              className={!saved ? "shy" : undefined}
            />
            <TrackOptionsButton track={track} className="shy" />
          </Cell>
        )}
      </Row>
    );
});

type TracksProps = {
  tracks: Track[];
  variant: "artist" | "album" | "playlist";
  emulateMobile?: boolean;
  shy?: boolean;
  ranked?: boolean;
  queueSource?: QueueSource;
  /** these tracks (or the ones given) are the queue: the server is not asked for one */
  localQueue?: boolean | Track[];
};

// TODO decomplicate this (variants and screen size)
export const Tracks = ({
  tracks,
  variant,
  emulateMobile,
  shy = true,
  ranked,
  queueSource,
  localQueue,
}: TracksProps): JSX.Element[] => {
  const { playQueue } = useQueue({
    queueSource,
    tracks: localQueue === true ? tracks : localQueue || undefined,
  });

  // the rows are memoized: they get one function that always plays with the latest
  // queue and tracks, rather than a new one each render
  const play = useRef((i: number) => playQueue(tracks[i]));
  play.current = (i: number) => playQueue(tracks[i]);
  const onPlay = useCallback((i: number) => play.current(i), []);

  return tracks.map((track, i) => (
    <TrackRow
      key={i}
      track={track}
      variant={variant}
      emulateMobile={emulateMobile}
      shy={shy}
      ranked={ranked}
      i={i}
      onPlay={onPlay}
    />
  ));
};

// dragging a row this close to the top or bottom of the screen scrolls the page (the
// header, and the player and tab bar on phones, cover the screen's edges)
const EDGE_TOP_PX = 120;
const EDGE_BOTTOM_PX = 180;
const EDGE_SPEED_PX = 10;
const SHIFT_MS = 200;
// the dragged row, lifted a little
const LIFTED = "scale(1.02)";

type Drag = { from: number; to: number; height: number };

const noPlay = () => {};

/**
 * The tracks as rows that can be put in another order: each row's handle drags it
 * (the page scrolls along near the screen's edges), and `onMove` is told once it is
 * dropped. Rows move with transforms while dragging (never re-laid out mid-gesture);
 * the list itself changes once the row is dropped. Like the player's queue.
 */
const ReorderableTracks = ({
  tracks,
  variant,
  emulateMobile,
  onMove,
}: {
  tracks: Track[];
  variant: "artist" | "album" | "playlist";
  emulateMobile?: boolean;
  onMove: (from: number, to: number) => void;
}) => {
  // keys that stay with a track as it moves, even for a track in the list twice
  const seen = new Map<string, number>();
  const keys = tracks.map((track) => {
    const n = seen.get(track.id) ?? 0;
    seen.set(track.id, n + 1);
    return `${track.id}:${n}`;
  });
  // gestures outlive renders: they read the latest list from here
  const latest = useRef({ keys, onMove });
  latest.current = { keys, onMove };

  const rowRefs = useRef(new Map<string, HTMLDivElement>());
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
    return d.y - d.startY + window.scrollY - d.startScroll;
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

  const edgeScroll = () => {
    const d = dragging.current;
    if (!d) return;
    if (d.y < EDGE_TOP_PX) window.scrollBy(0, -EDGE_SPEED_PX);
    else if (d.y > window.innerHeight - EDGE_BOTTOM_PX)
      window.scrollBy(0, EDGE_SPEED_PX);
    followPointer();
    d.frame = requestAnimationFrame(edgeScroll);
  };

  // the same handlers for every row and render: the rows are memoized
  const handlers = useRef<ReorderHandlers>({
    down: (e, i) => {
      const key = latest.current.keys[i];
      const row = rowRefs.current.get(key);
      if (dragging.current || e.button > 0 || !row) return;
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
        startScroll: window.scrollY,
        y: e.clientY,
        frame: 0,
      };
      setDrag({ from: i, to: i, height });
      dragging.current.frame = requestAnimationFrame(edgeScroll);
    },
    move: (e) => {
      if (!dragging.current) return;
      dragging.current.y = e.clientY;
      followPointer();
    },
    up: () => {
      const d = dragging.current;
      if (!d) return;
      cancelAnimationFrame(d.frame);
      dropped.current = {
        key: d.key,
        offset: dragOffset() - (d.to - d.from) * d.height,
      };
      dragging.current = null;
      // The other rows were moved aside with transforms; with the list reordered
      // they are laid out there instead. Both change in one go, without animating.
      setInstant(true);
      setDrag(null);
      if (d.to !== d.from) latest.current.onMove(d.from, d.to);
    },
  });

  // the dropped row glides from where it was let go into its place
  useLayoutEffect(() => {
    if (!instant) return;
    const drop = dropped.current;
    dropped.current = null;
    const row = drop && rowRefs.current.get(drop.key);
    if (row) {
      row.style.transition = "none";
      row.style.transform = `translateY(${drop.offset}px) ${LIFTED}`;
      void row.offsetHeight;
      row.style.transition = `transform ${SHIFT_MS}ms ease`;
      row.style.transform = "translateY(0px) scale(1)";
    }
    setInstant(false);
  }, [instant]);

  return (
    <>
      {tracks.map((track, i) => {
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
              // the rows' dividers (each row is alone in here, so its own is not drawn)
              borderBottom:
                i < tracks.length - 1 && !lifted
                  ? "1px solid rgba(255,255,255,.05)"
                  : "1px solid transparent",
              // the lifted row is moved by the drag itself
              ...(!lifted && {
                transform: `translateY(${shift}px) scale(1)`,
                transition: instant ? "none" : `transform ${SHIFT_MS}ms ease`,
              }),
              ...(lifted && {
                transition: "none",
                borderRadius: 8,
                background: "rgba(40, 44, 45, .96)",
                boxShadow: "0 8px 24px rgba(0, 0, 0, .35)",
              }),
              userSelect: "none",
              WebkitUserSelect: "none",
            }}
          >
            <TrackRow
              track={track}
              variant={variant}
              emulateMobile={emulateMobile}
              i={i}
              onPlay={noPlay}
              reorder={handlers.current}
            />
          </div>
        );
      })}
    </>
  );
};

type TracksListProps = {
  title?: string;
  variant?: "artist" | "album" | "playlist";
  tracks: Track[];
  emulateMobile?: boolean;
  /** numbered, as in a chart */
  ranked?: boolean;
  queueSource?: QueueSource;
  /** these tracks (or the ones given) are the queue: the server is not asked for one */
  localQueue?: boolean | Track[];
  /**
   * Reordering: each row has a handle that drags it to another place, and this is
   * told where it went (the rows do not play meanwhile).
   */
  onMove?: (from: number, to: number) => void;
  buttons?: {
    variant: "shuffle" | "more" | "custom";
    moreUrl?: string;
    title?: string;
    onClick?: React.MouseEventHandler<HTMLButtonElement>;
  }[];
  sx?: SxProps;
};

export const TracksList = ({
  title,
  variant = "artist",
  tracks,
  emulateMobile,
  ranked,
  queueSource,
  localQueue,
  onMove,
  buttons,
  sx,
}: TracksListProps): JSX.Element => {
  const navigate = useAppNavigate();

  const { playQueue, status } = useQueue({
    queueSource,
    tracks: localQueue === true ? tracks : localQueue || undefined,
    options: {
      shuffle: true,
      fixedIndex: undefined,
    },
  });

  return (
    <RowHeader
      title={title}
      sx={sx}
      buttons={buttons?.map((button) => ({
        title: button.variant !== "custom" ? button.variant : button.title,
        onClick:
          button.variant == "more"
            ? () => navigate(button.moreUrl || "")
            : button.variant == "shuffle"
              ? () =>
                  playQueue(!queueSource || localQueue ? tracks[0] : undefined)
              : button.onClick,
        props: {
          sx: {
            transform: `scale(${
              status == "loading" && button.variant == "shuffle" ? 0.95 : 1
            })`,
            opacity:
              status == "loading" && button.variant == "shuffle" ? 0.4 : 1,
          },
        },
      }))}
    >
      {onMove ? (
        <ReorderableTracks
          tracks={tracks}
          variant={variant}
          emulateMobile={emulateMobile}
          onMove={onMove}
        />
      ) : (
        <Tracks
          tracks={tracks}
          variant={variant}
          queueSource={queueSource}
          localQueue={localQueue}
          emulateMobile={emulateMobile}
          ranked={ranked}
        />
      )}
    </RowHeader>
  );
};
