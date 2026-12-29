import { env } from "@/config";
import { downloadTrack } from "@/utils";
import { ArtistLink, ArtistText } from "@/features/artists";
import {
  Box,
  Button,
  Stack,
  Typography,
  alpha,
  darken,
  keyframes,
  lighten,
} from "@mui/material";
import {
  DelayFade,
  FontIcon,
  IconButton,
  ProgressiveImage,
  Spinner,
} from "@/components";
import { MenuHeader, OptionItem, OptionsList } from "@/features/menus";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Track, trackLink } from "@/features/tracks";
import { addToQueue, setPlayback, skipBackward, skipForward } from "@/stores";
import { PlaylistPicker } from "@/features/playlists/components/PlaylistPicker";
import {
  useAppDispatch,
  useAppNavigate,
  useAppSelector,
  useColorSort,
  useShare,
} from "@/hooks";

import { PlayerControls } from "./PlayerControls";
import { PlayerSlider } from "./PlayerSlider";
import { LyricsView } from "./LyricsView";
import { QueueList } from "./QueueList";
import { useLyrics, useRadio } from "../hooks";
import { useAudioElement } from "../hooks/useAudioElement";
import { Video } from ".";
import { colors, glassRing } from "@/styles";
import { TrackGradient, mixHex } from "./TrackGradient";
import { ScrollingText } from "./ScrollingText";
import { SHEET_MS } from "../openPlayer";
import { clonePill } from "../clonePill";
import { useMenu } from "@/features/menus/hooks/useMenu";
import { useNotification } from "@/providers";
import { SaveTrackButton } from "@/features/tracks/components/SaveTrackButton";

// animated background of the expanded mobile player, switched off for now
const SHOW_TRACK_GRADIENT = true;

/**
 * The track's gradient colours (see TrackGradient): base, the cover's dominant colour
 * sunk towards the app background so text stays readable; waves, its most striking
 * colours (repeated if the palette is small). Undefined until the palette is loaded,
 * so the gradient keeps the previous track's colours meanwhile.
 */
const useGradientColors = (playing?: Track) => {
  const { sortColors } = useColorSort(playing?.palette);
  if (!playing) return undefined;

  const isVideo =
    parseInt(playing.thumbnails[0].height) /
      parseInt(playing.thumbnails[0].width) !==
    1;

  const waves = sortColors(["intensity", "area"]).map((c) => c.hex);
  const backgroundColor = sortColors(["area"])[0]?.hex;
  return waves.length
    ? ([
        mixHex(backgroundColor, colors.bg, isVideo ? 0.85 : 0.55),
        waves[0 % waves.length],
        waves[1 % waves.length],
        waves[2 % waves.length],
      ] as [string, string, string, string])
    : undefined;
};

/**
 * The closed player's pill, lifted a little off the tabs: its own blurred glass, with
 * the glass buttons' rim.
 */
// as Apple Music's: 48 tall, a 32px cover
const MINI_PILL_HEIGHT = 52;
const MINI_ART = 36;
const miniPillSx = {
  mx: 2,
  height: MINI_PILL_HEIGHT,
  borderRadius: `${MINI_PILL_HEIGHT / 2}px`,
  overflow: "hidden",
  color: "#fff",
  bgcolor: alpha(lighten(colors.bg, 0.07), 0.72),
  backdropFilter: "blur(20px) saturate(1.4)",
  WebkitBackdropFilter: "blur(20px) saturate(1.4)",
  boxShadow: `0 4px 16px ${alpha("#000", 0.25)}`,
  // fainter than the buttons' rim: on a shape this large a stronger one reads as an outline
  "&::before": { ...glassRing(0.6), zIndex: 1 },
};

/**
 * How far through the track it is, as a faint line along the pill's bottom edge, end
 * to end. Drawn with a transform (scaleX), every
 * frame while the track plays and the pill shows; otherwise when the time jumps.
 */
const MiniProgress = ({
  active,
  playing,
}: {
  active: boolean;
  playing: boolean;
}) => {
  const audio = useAudioElement();
  const fillRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!audio) return;
    let drawn = -1;
    const paint = () => {
      const fill = fillRef.current;
      if (!fill) return;
      const total = Number.isFinite(audio.duration) ? audio.duration : 0;
      // the restored track, before it has got back to where it was left
      const time =
        audio.dataset.startAt && audio.dataset.startFor === audio.dataset.trackId
          ? Number(audio.dataset.startAt)
          : audio.currentTime;
      const progress = total > 0 ? Math.min(Math.max(time / total, 0), 1) : 0;
      if (progress === drawn) return;
      fill.style.transform = `scaleX(${progress})`;
      drawn = progress;
    };
    paint();

    const events = ["timeupdate", "seeked", "durationchange", "emptied", "loadedmetadata"];
    events.forEach((e) => audio.addEventListener(e, paint));
    let frame = 0;
    if (active && playing) {
      const loop = () => {
        paint();
        frame = requestAnimationFrame(loop);
      };
      loop();
    }
    return () => {
      events.forEach((e) => audio.removeEventListener(e, paint));
      cancelAnimationFrame(frame);
    };
  }, [audio, active, playing]);

  return (
    <Box
      aria-hidden
      sx={{
        position: "absolute",
        // the whole bottom edge (the pill's rounded ends clip it to their curve)
        left: 0,
        right: 0,
        bottom: 0,
        height: 2,
        overflow: "hidden",
        pointerEvents: "none",
        bgcolor: "rgba(255, 255, 255, .06)",
      }}
    >
      <Box
        ref={fillRef}
        sx={{
          height: "100%",
          bgcolor: "rgba(255, 255, 255, .3)",
          transformOrigin: "left",
          transform: "scaleX(0)",
        }}
      />
    </Box>
  );
};

const NotPlaying = (): JSX.Element => {
  return (
    <Stack
      direction="row"
      alignItems="center"
      gap={1.25}
      pl={2.25}
      pr={1.25}
      sx={{ ...miniPillSx, position: "relative" }}
    >
      <FontIcon
        sx={{
          height: MINI_ART,
          width: MINI_ART,
          minWidth: MINI_ART,

          display: "flex",
          alignItems: "center",
          justifyContent: "center",

          bgcolor: "rgba(255, 255, 255, .08)",
          color: "rgba(255, 255, 255, .40)",
          borderRadius: "8px",
          position: "relative",
          "&::after": { ...glassRing(0.5), color: "#fff" },
        }}
        icon="fi fi-sr-music-alt"
        size={18}
      />
      {/* where the title and artist go: neutral, see-through bars, the height of
          the two lines of text they stand in for */}
      <Stack spacing={0.75} justifyContent="center" width="100%" maxWidth={200}>
        <Box
          component="span"
          sx={{
            display: "flex",

            height: 10,
            bgcolor: alpha("#fff", 0.1),
            borderRadius: 5,
          }}
        />
        <Box
          component="span"
          sx={{
            display: "flex",

            width: "75%",

            height: 10,
            bgcolor: alpha("#fff", 0.06),
            borderRadius: 5,
          }}
        />
      </Stack>

      <Stack
        direction="row"
        alignItems="center"
        justifyContent="right"
        width="100%"
      >
        <IconButton>
          <FontIcon icon="zi-play" size={20} />
        </IconButton>
      </Stack>
    </Stack>
  );
};

// The minimized player's picture of a playing video: the expanded player's video
// (which keeps playing while it is hidden) copied onto a small canvas each frame, so
// the video is not loaded twice. Until it has a frame the thumbnail under it shows.
const MiniVideo = ({ active }: { active: boolean }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!active) return;
    let frame = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      const video = document.querySelector<HTMLVideoElement>("#video");
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx) {
        // until the video shows a picture (see Video), the thumbnail stays
        if (video?.dataset.picture && video.readyState >= 2 && video.videoWidth)
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        else ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [active]);

  return (
    <canvas
      ref={canvasRef}
      width={192}
      height={108}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        objectFit: "cover",
      }}
    />
  );
};

const Minimized = ({
  hidden,
  setExpanded,
}: {
  hidden: Boolean;
  setExpanded: React.Dispatch<React.SetStateAction<boolean>>;
}): JSX.Element => {
  const dispatch = useAppDispatch();

  const { queue, activeQueueIndex, isPlaying, loadingAudio, loadingVideo } =
    useAppSelector((state) => state.player);
  const playing = queue[activeQueueIndex];
  // videos have wide thumbnails; audio tracks square ones
  const isVideo =
    !!playing &&
    parseInt(playing.thumbnails[0].height) /
      parseInt(playing.thumbnails[0].width) !==
      1;
  // the audio plays, the video is still on its way: the cover pulses
  const videoPending = isVideo && loadingVideo && !loadingAudio;

  // a faint wash of the cover's most striking colour, deepened so the text stays
  // readable; it keeps the last track's colour until the next palette arrives
  const { sortColors } = useColorSort(playing?.palette);
  const accent = sortColors(["intensity", "area"])[0]?.hex;
  const [hue, setHue] = useState<string>();
  // the glass rim catches the same colour: a light tint of it, so it still reads as
  // light on the edge
  const [rimHue, setRimHue] = useState<string>();
  useEffect(() => {
    if (!accent) return;
    setHue(mixHex(accent, colors.bg, 0.35));
    setRimHue(mixHex(accent, "#ffffff", 0.45));
  }, [accent]);

  // --- swiping the pill sideways changes tracks, as the big player's artwork does:
  // left the next one, right the previous. The whole pill follows the finger; let go,
  // it leaves that way and a pill with the new track comes in from the other side
  // (transforms only).
  const pillRef = useRef<HTMLDivElement>(null);
  const swipe = useRef<{
    x: number;
    y: number;
    axis: "x" | "y" | null;
    dx: number;
    // recent positions, for the speed of the flick on release
    trail: { x: number; t: number }[];
  } | null>(null);
  // a swipe must not also count as tapping the pill (which opens the player)
  const swipedAt = useRef(0);

  const onTouchStart = (e: React.TouchEvent) => {
    if (hidden || e.touches.length > 1) return;
    const { clientX: x, clientY: y } = e.touches[0];
    swipe.current = { x, y, axis: null, dx: 0, trail: [{ x, t: e.timeStamp }] };
  };

  const onTouchMove = (e: React.TouchEvent) => {
    const s = swipe.current;
    const pill = pillRef.current;
    if (!s || !pill) return;

    const { clientX, clientY } = e.touches[0];
    const dx = clientX - s.x;
    const dy = clientY - s.y;
    if (!s.axis) {
      if (Math.hypot(dx, dy) < AXIS_LOCK_PX) return;
      s.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    }
    if (s.axis === "y") {
      // swiped up: the player opens (its card grows out of the pill, see BottomBar),
      // as tapping it does
      if (dy < 0) {
        swipe.current = null;
        swipedAt.current = Date.now();
        setExpanded(true);
      }
      return;
    }

    // resists past the first or last track
    const blocked =
      (dx > 0 && activeQueueIndex === 0) ||
      (dx < 0 && activeQueueIndex >= queue.length - 1);
    s.dx = blocked ? dx / 4 : dx;
    s.trail.push({ x: clientX, t: e.timeStamp });
    if (s.trail.length > 5) s.trail.shift();

    pill.style.transform = `translateX(${s.dx}px)`;
  };

  const onTouchEnd = () => {
    const s = swipe.current;
    swipe.current = null;
    const pill = pillRef.current;
    if (!s || s.axis !== "x" || !pill) return;
    swipedAt.current = Date.now();

    const first = s.trail[0];
    const last = s.trail[s.trail.length - 1];
    const velocity = (last.x - first.x) / Math.max(last.t - first.t, 1); // px/ms

    const dir = s.dx < 0 ? 1 : -1;
    const available =
      dir === 1 ? activeQueueIndex < queue.length - 1 : activeQueueIndex > 0;
    const far = Math.abs(s.dx) > pill.offsetWidth * 0.25;
    const flicked =
      Math.abs(velocity) > 0.4 &&
      Math.abs(s.dx) > 30 &&
      Math.sign(velocity) === Math.sign(s.dx);

    const at = { transform: `translateX(${s.dx}px)` };
    pill.style.transform = "";
    const motion = { duration: 380, easing: SLIDE_EASING };

    if (!(available && (far || flicked))) {
      // not far enough: back into place
      pill.animate([at, { transform: "translateX(0px)" }], motion);
      return;
    }

    // A still copy of this pill leaves the way it was swiped, while the pill itself,
    // now showing the new track, comes in from the other side.
    const offscreen = window.innerWidth;
    const leaving = clonePill(pill, (copy) => pill.after(copy));
    leaving
      .animate([at, { transform: `translateX(${-dir * offscreen}px)` }], {
        ...motion,
        fill: "forwards",
      })
      .finished.then(() => leaving.remove(), () => leaving.remove());
    pill.animate(
      [
        { transform: `translateX(${dir * offscreen}px)` },
        { transform: "translateX(0px)" },
      ],
      motion,
    );

    const audio = document.querySelector<HTMLAudioElement>("#audio");
    // at the start of the track, so going back means the previous track
    if (audio) audio.currentTime = 0;
    dispatch(dir === 1 ? skipForward() : skipBackward());
  };

  if (playing)
    return (
      <Stack
        direction="row"
        // the cover sits a little further in from the rounded end than from the top
        // and bottom
        pl={2.25}
        pr={1.25}
        alignItems="center"
        onClick={() => {
          if (Date.now() - swipedAt.current > 400) setExpanded(true);
        }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        ref={pillRef}
        // the open player's card grows out of here and back into it (see BottomBar)
        data-mini-pill
        sx={{
          ...miniPillSx,
          // the rim (glassRing) is drawn in its own colour: the track's, tinted
          "&::before": {
            ...miniPillSx["&::before"],
            color: rimHue ?? "#fff",
            transition: "color 1.2s ease",
          },
          position: "absolute",
          width: "calc(100% - 32px)",
          zIndex: 1,
          // The open player's card slides over the pill, which stays as it is: once
          // covered it is only hidden, so its blur is no longer drawn. (It used to
          // shrink away, re-laying out and re-blurring it every frame of the slide.)
          visibility: hidden ? "hidden" : "visible",
          transition: hidden ? `visibility 0s ${SHEET_MS}ms` : "visibility 0s",
          // drags on the pill are its own: sideways to change tracks, up to open
          touchAction: "none",
        }}
      >
        <Box
          aria-hidden
          sx={{
            position: "absolute",
            inset: 0,
            zIndex: -1,
            pointerEvents: "none",
            bgcolor: hue ?? "transparent",
            // strongest behind the artwork, fading out towards the controls
            opacity: hue ? 0.22 : 0,
            maskImage: "linear-gradient(90deg, #000, rgba(0, 0, 0, .35))",
            WebkitMaskImage: "linear-gradient(90deg, #000, rgba(0, 0, 0, .35))",
            transition: "background-color 1.2s ease, opacity 1.2s ease",
          }}
        />
        <MiniProgress active={!hidden} playing={!!isPlaying} />
        {/* the cover and title */}
        <Stack
          direction="row"
          alignItems="center"
          sx={{ flex: 1, minWidth: 0 }}
        >
          <Box
            // the big artwork flies out of here and back (see BottomBar)
            data-mini-cover
            sx={{
              position: "relative",
              maxHeight: MINI_ART,
              minWidth: MINI_ART,
              width: "fit-content",
              borderRadius: "8px",
              overflow: "hidden",
              animation: videoPending
                ? "coverPulse 1.6s ease-in-out infinite"
                : "none",
              // a faint glass rim around the cover, over the picture
              color: "#fff",
              "&::after": { ...glassRing(0.5), zIndex: 3 },
            }}
          >
            {(loadingAudio || videoPending) && (
              <DelayFade
                in
                delay={loadingAudio ? 1000 : 600}
                sx={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,

                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",

                  overflow: "hidden",

                  // the video's cover keeps pulsing under its spinner, undimmed
                  backdropFilter: loadingAudio ? "brightness(25%)" : "none",

                  zIndex: 2,
                }}
              >
                <Spinner size={18} />
              </DelayFade>
            )}
            <ProgressiveImage
              src={playing.thumbnails[0].url}
              sx={{
                height: MINI_ART,
              }}
            />
            {isVideo && <MiniVideo active={!hidden} />}
          </Box>

          <Stack
            justifyContent="center"
            flexGrow={1}
            ml={1.5}
            sx={{
              position: "relative",
              // shrinks to the room left; too long, the lines slide (ScrollingText)
              minWidth: 0,
            }}
          >
            <Typography fontSize={14} fontWeight={500} lineHeight={1.25}>
              <ScrollingText>{playing.title}</ScrollingText>
            </Typography>
            <Typography
              fontSize={12}
              lineHeight={1.25}
              sx={{
                color: "text.secondary",
              }}
            >
              <ScrollingText>
                <ArtistText artists={playing.artists} />
              </ScrollingText>
            </Typography>
          </Stack>
        </Stack>
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="right"
          onClick={(e) => e.stopPropagation()}
        >
          <IconButton onClick={() => dispatch(setPlayback(!isPlaying))}>
            <FontIcon icon={isPlaying ? "zi-pause" : "zi-play"} size={20} />
          </IconButton>
        </Stack>
      </Stack>
    );
  else return <NotPlaying />;
};

const OptionsButton = ({
  track,
  setExpanded,
}: {
  track?: Track;
  setExpanded: React.Dispatch<React.SetStateAction<boolean>>;
}) => {
  const navigate = useAppNavigate();
  const dispatch = useAppDispatch();

  const trackOptionsMenu = useMenu();
  const artistsMenu = useMenu();
  const playlistMenu = useMenu();
  // the playlist drawer opens next to this button once this menu has closed
  const buttonRef = useRef<HTMLButtonElement>(null);

  const { setNotification } = useNotification();
  const share = useShare();

  const closePlayer = () => setTimeout(() => setExpanded(false), 0);

  const artistsOptions =
    track?.artists.map((artist) => ({
      icon: "fi-rs-user-music",
      title: artist.name,
      onClick: () => {
        navigate(`../../artist/${artist.id}`);
        closePlayer();
      },
    })) || [];

  const trackOptions: OptionItem[] = [
    {
      icon: "zi-save",
      title: "Add to playlist",
      onClick: () => {
        if (buttonRef.current) playlistMenu.openAt(buttonRef.current);
      },
      disabled: !Boolean(track),
    },
    {
      icon: "fi-rr-plus",
      title: "Add to queue",
      onClick: () => {
        if (track) {
          setNotification({
            message: "Added to queue",
            thumbnail: track.thumbnails[0].url,
          });
          dispatch(addToQueue([track]));
        }
      },
    },
    {
      icon: "fi-rs-record-vinyl",
      title: "Go to album",
      onClick: () => {
        navigate(`../../album/${track?.album?.id}`);
        closePlayer();
      },
      disabled: Boolean(!track?.album),
    },
    {
      icon: "fi-rs-user-music",
      title: "Go to artist",
      onClick: (e) => {
        if (track?.artists.length == 1) artistsOptions[0]?.onClick();
        else artistsMenu.open(e);
      },
    },
    {
      icon: "fi-rr-download",
      title: "Download",
      onClick: () => {
        downloadTrack(track);
      },
    },
    {
      icon: "zi-share",
      title: "Share",
      disabled: !track,
      onClick: () => {
        if (!track) return;
        share({
          title: `${track.title} · ${ArtistText({ artists: track.artists })}`,
          url: trackLink(track.id),
          thumbnail: track.thumbnails[0].url,
        });
      },
    },
  ];

  return (
    <>
      {/* <Snackbar
        open={true}
        autoHideDuration={6000}
        onClose={() => {}}
        message="Note archived"
      /> */}
      <artistsMenu.Element {...artistsMenu.elementProps}>
        <OptionsList variant="sheet" items={artistsOptions || []} />
      </artistsMenu.Element>
      <trackOptionsMenu.Element
        {...trackOptionsMenu.elementProps}
        header={
          <MenuHeader
            head={track?.title}
            sub={`Track • ${ArtistText({ artists: track?.artists })}`}
            thumbnail={track?.thumbnails[0].url}
          />
        }
      >
        <OptionsList variant="sheet" items={trackOptions} />
      </trackOptionsMenu.Element>
      <PlaylistPicker track={track} menu={playlistMenu} />
      <IconButton ref={buttonRef} size="large" onClick={trackOptionsMenu.open}>
        <FontIcon
          icon="fi-rr-menu-dots-vertical"
          size={22}
          sx={{ transition: "color 3s" }}
        />
      </IconButton>
    </>
  );
};

// the album art's size and gap when it sits beside the title (lyrics view)
const ART_SMALL = 52;
const ART_GAP = 12;
// one motion for everything that moves between the artwork and lyrics views
const VIEW_TRANSITION = ".55s cubic-bezier(.3, .9, .3, 1)";

type PlayerView = "player" | "queue" | "lyrics";

const TrackDetails = ({
  playing,
  setExpanded,
  artBeside,
  rowRef,
  textRef,
  outgoing,
  outgoingTextRef,
}: {
  playing: Track;
  setExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  // makes room on the left for the album art (lyrics view)
  artBeside: boolean;
  rowRef: React.RefObject<HTMLDivElement>;
  // the title and artists, and the previous track's while they slide out (see Player)
  textRef: React.RefObject<HTMLDivElement>;
  outgoing: OutgoingArt | null;
  outgoingTextRef: React.RefObject<HTMLDivElement>;
}) => {
  const navigate = useAppNavigate();

  return (
    <Stack
      direction="row"
      alignItems="center"
      ref={rowRef}
      sx={{ minHeight: ART_SMALL }}
    >
      {/* the space the album art moves into; the art itself is drawn by Player */}
      <Box
        sx={{
          flexShrink: 0,
          width: artBeside ? ART_SMALL + ART_GAP : 0,
          transition: `width ${VIEW_TRANSITION}`,
        }}
      />
      <Box
        sx={{
          mx: "-12px",
          px: "12px",

          position: "relative",
          flexGrow: 1,
          minWidth: 0,

          textAlign: "left",

          overflow: "hidden",
          mask: "linear-gradient(90deg, transparent, #000 12px, #000 95%, transparent)",
        }}
      >
        {outgoing && (
          <div
            key={outgoing.key}
            ref={outgoingTextRef}
            style={{
              position: "absolute",
              top: 0,
              left: 12,
              right: 12,
              pointerEvents: "none",
            }}
          >
            <Typography fontWeight={500} fontSize={24} noWrap>
              {outgoing.track.title}
            </Typography>
            <Typography noWrap sx={{ opacity: 0.7 }}>
              <ArtistText artists={outgoing.track.artists} />
            </Typography>
          </div>
        )}
        <div key={playing.id} ref={textRef}>
          {/* too long, they slide (the row's edges are already faded) */}
          <Typography
            fontWeight={500}
            fontSize={24}
            onClick={() => {
              if (playing.album) {
                navigate(`../album/${playing.album?.id}`);
                setExpanded(false);
              }
            }}
          >
            <ScrollingText fade={false}>{playing.title}</ScrollingText>
          </Typography>
          <Typography
            sx={{
              opacity: 0.7,
            }}
            onClick={() => setExpanded(false)}
          >
            <ScrollingText fade={false}>
              <ArtistLink artists={playing.artists} />
            </ScrollingText>
          </Typography>
        </div>
      </Box>
      <SaveTrackButton
        track={playing}
        iconSize={24}
        sx={{
          mr: -1,
          ml: 2,
        }}
        iconSx={{ transition: "3s" }}
      />
    </Stack>
  );
};

type ArtLayout = {
  // the big artwork, centred in the art area
  left: number;
  top: number;
  size: number;
  // the small artwork, beside the title
  smallLeft: number;
  smallTop: number;
};

// The row under the controls: plain icons, and a glass circle around the one whose
// view is open (the same glass as translucent buttons elsewhere).
const BarButton = ({
  icon,
  activeIcon,
  active = false,
  disabled,
  onClick,
  children,
}: {
  icon?: string;
  activeIcon?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children?: React.ReactNode;
}) => (
  <IconButton
    variant={active ? "translucent" : "default"}
    disabled={disabled}
    onClick={onClick}
  >
    {children || (
      <FontIcon icon={active && activeIcon ? activeIcon : icon!} size={18} />
    )}
  </IconButton>
);

// a check that pops in over the Radio icon once the radio has started
const checkPop = keyframes`
  0% { transform: scale(0); opacity: 0; }
  60% { transform: scale(1.35); opacity: 1; }
  100% { transform: scale(1); opacity: 1; }
`;
// how long the check stays before the tower icon comes back
const RADIO_CHECK_MS = 1500;

// Starts the playing track's radio: the track keeps playing, and its radio (a
// playlist of tracks like it) goes on after it; a spinner shows while it is made,
// then a check pops up briefly once it has started.
const RadioButton = ({ track }: { track: Track }) => {
  const { startRadio, loading } = useRadio();
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (!started) return;
    const timeout = setTimeout(() => setStarted(false), RADIO_CHECK_MS);
    return () => clearTimeout(timeout);
  }, [started]);

  return (
    <Button
      variant="translucent"
      size="small"
      disabled={loading}
      sx={{ px: 1.5, gap: 0.75, ml: 1, fontSize: 13 }}
      onClick={async () => {
        if (await startRadio(track)) setStarted(true);
      }}
    >
      {loading ? (
        <Spinner size={14} />
      ) : started ? (
        <FontIcon
          icon="fi-rr-check"
          size={14}
          sx={{ animation: `${checkPop} 300ms ease-out` }}
        />
      ) : (
        <FontIcon icon="fi-rr-broadcast-tower" size={14} />
      )}
      Radio
    </Button>
  );
};

// a drag only counts as a swipe (or as pulling the card down) past this many pixels;
// BottomBar uses the same rule, so a gesture is only ever one of the two
const AXIS_LOCK_PX = 10;
// how the outgoing artwork leaves and the next one arrives when the track changes
const SLIDE_MS = 450;
const SLIDE_EASING = "cubic-bezier(.25, .8, .3, 1)";
// the title and artists move a shorter way than the artwork, fading
const TEXT_SLIDE_PX = 90;
const TEXT_DRAG_FACTOR = 0.35;

type OutgoingArt = {
  key: number;
  src: string;
  track: Track;
  // 1: the next track (art leaves to the left), -1: the previous one
  dir: number;
  // where it already is, when a swipe started the change
  from: number;
};

const Player = ({
  hidden,
  setExpanded,
  view,
  setView,
}: {
  hidden: Boolean;
  setExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  view: PlayerView;
  setView: React.Dispatch<React.SetStateAction<PlayerView>>;
}) => {
  const dispatch = useAppDispatch();

  const { queue, activeQueueIndex, loadingAudio, loadingVideo } =
    useAppSelector((state) => state.player);
  const playing = queue[activeQueueIndex];

  const { data: lyrics, isInitialLoading: lyricsLoading } = useLyrics(
    playing?.id,
  );
  const hasLyrics = lyrics?.state === "synced" || lyrics?.state === "plain";
  // While the next track's lyrics load, the lyrics view stays as it is instead of
  // bringing the artwork back for a moment; a track without lyrics shows its artwork.
  const lyricsOpen = view === "lyrics" && (hasLyrics || lyricsLoading);
  const showLyrics = lyricsOpen && hasLyrics;
  const showQueue = view === "queue";

  // the last view opened beside the player: tapping the artwork goes back to it
  const lastSideView = useRef<"lyrics" | "queue">("lyrics");
  if (view !== "player") lastSideView.current = view;

  // the queue list is only built once it is first opened, then kept for the fades
  const [queueMounted, setQueueMounted] = useState(false);
  const queueScrollerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (showQueue) setQueueMounted(true);
  }, [showQueue]);
  // opening the queue starts at the top, wherever it was left
  useLayoutEffect(() => {
    if (showQueue && !hidden && queueScrollerRef.current)
      queueScrollerRef.current.scrollTop = 0;
  }, [showQueue, hidden]);

  const rootRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<ArtLayout | null>(null);

  // The artwork is one element that moves between the two spots with a transform
  // (cheap for the GPU, never re-laid out), so both spots are measured here.
  useLayoutEffect(() => {
    const measure = () => {
      const root = rootRef.current?.getBoundingClientRect();
      const area = areaRef.current?.getBoundingClientRect();
      const row = rowRef.current?.getBoundingClientRect();
      if (!root || !area || !row) return;

      const size = Math.min(area.width, area.height, window.innerHeight * 0.45);
      const next: ArtLayout = {
        left: area.left - root.left + (area.width - size) / 2,
        top: area.top - root.top + (area.height - size) / 2,
        size,
        smallLeft: row.left - root.left,
        smallTop: row.top - root.top + (row.height - ART_SMALL) / 2,
      };

      setLayout((prev) =>
        prev &&
        (Object.keys(next) as (keyof ArtLayout)[]).every(
          (key) => Math.abs(prev[key] - next[key]) < 0.5,
        )
          ? prev
          : next,
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    [rootRef, areaRef, rowRef].forEach(
      (ref) => ref.current && observer.observe(ref.current),
    );
    return () => observer.disconnect();
  }, []);

  const isVideo =
    !!playing &&
    parseInt(playing.thumbnails[0].height) /
      parseInt(playing.thumbnails[0].width) !==
      1;
  const artBeside = lyricsOpen || showQueue || isVideo;
  // the audio plays, the video is still on its way: the cover pulses
  const videoPending = isVideo && loadingVideo && !loadingAudio;
  const artSrc = playing?.thumbnails[playing.thumbnails.length - 1].url;

  // --- changing tracks: the artwork slides out and the next one slides in ---

  const cardRef = useRef<HTMLDivElement>(null);
  const outgoingRef = useRef<HTMLDivElement>(null);
  const [outgoing, setOutgoing] = useState<OutgoingArt | null>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const outgoingTextRef = useRef<HTMLDivElement>(null);
  const previous = useRef<{
    track: Track;
    index: number;
    src: string;
  } | null>(null);
  // the offset a swipe left the artwork at, for the slide to continue from
  const releasedAt = useRef(0);

  useLayoutEffect(() => {
    if (!playing) return;
    const prev = previous.current;
    previous.current = { track: playing, index: activeQueueIndex, src: artSrc };
    const from = releasedAt.current;
    releasedAt.current = 0;

    // only a visible artwork slides (not while closed, nor for music videos)
    if (!prev || prev.track.id === playing.id || hidden || !layout) return;

    setOutgoing({
      key: Date.now(),
      src: prev.src,
      track: prev.track,
      dir: activeQueueIndex >= prev.index ? 1 : -1,
      from,
    });
  }, [playing?.id]);

  // runs before the frame is painted, so neither artwork is ever seen out of place
  useLayoutEffect(() => {
    if (!outgoing || !layout) return;

    // the big artwork leaves the screen; the small one only moves a little, fading
    const small = artBeside;
    const distance = layout.size * (small ? 0.6 : 1.15);
    const options = { duration: SLIDE_MS, easing: SLIDE_EASING };

    const leaving = outgoingRef.current?.animate(
      [
        { transform: `translateX(${outgoing.from}px)`, opacity: 1 },
        {
          transform: `translateX(${-outgoing.dir * distance}px)`,
          opacity: small ? 0 : 1,
        },
      ],
      { ...options, fill: "forwards" },
    );
    cardRef.current?.animate(
      [
        {
          transform: `translateX(${outgoing.dir * distance}px)`,
          opacity: small ? 0 : 1,
        },
        { transform: "translateX(0px)", opacity: 1 },
      ],
      options,
    );

    const key = outgoing.key;
    const done = () => setOutgoing((o) => (o?.key === key ? null : o));
    // the title and artists: the old ones leave with the artwork, the new ones follow it
    const textFrom = outgoing.from * TEXT_DRAG_FACTOR;
    outgoingTextRef.current?.animate(
      [
        {
          transform: `translateX(${textFrom}px)`,
          opacity: 1 - Math.min(Math.abs(textFrom) / TEXT_SLIDE_PX, 1),
        },
        {
          transform: `translateX(${-outgoing.dir * TEXT_SLIDE_PX}px)`,
          opacity: 0,
          offset: 0.6,
        },
        {
          transform: `translateX(${-outgoing.dir * TEXT_SLIDE_PX}px)`,
          opacity: 0,
        },
      ],
      { ...options, fill: "forwards" },
    );
    textRef.current?.animate(
      [
        {
          transform: `translateX(${outgoing.dir * TEXT_SLIDE_PX}px)`,
          opacity: 0,
        },
        {
          transform: `translateX(${outgoing.dir * TEXT_SLIDE_PX * 0.6}px)`,
          opacity: 0,
          offset: 0.2,
        },
        { transform: "translateX(0px)", opacity: 1 },
      ],
      options,
    );

    if (leaving) leaving.onfinish = done;
    else done();
  }, [outgoing?.key]);

  // the artwork of the tracks either side, so a skip slides in a loaded image
  useEffect(() => {
    [queue[activeQueueIndex - 1], queue[activeQueueIndex + 1]].forEach(
      (track) => {
        if (track)
          new Image().src = track.thumbnails[track.thumbnails.length - 1].url;
      },
    );
  }, [queue, activeQueueIndex]);

  // --- swiping the artwork for the next or previous track ---

  const swipe = useRef<{
    x: number;
    y: number;
    axis: "x" | "y" | null;
    dx: number;
    // recent positions, for the speed of the flick on release
    trail: { x: number; t: number }[];
  } | null>(null);

  const canSwipe = view === "player" && !isVideo && !hidden && !!layout;

  const onTouchStart = (e: React.TouchEvent) => {
    if (!canSwipe || e.touches.length > 1) return;
    const { clientX: x, clientY: y } = e.touches[0];
    swipe.current = { x, y, axis: null, dx: 0, trail: [{ x, t: e.timeStamp }] };
  };

  const onTouchMove = (e: React.TouchEvent) => {
    const s = swipe.current;
    const card = cardRef.current;
    if (!s || !card) return;

    const { clientX, clientY } = e.touches[0];
    const dx = clientX - s.x;
    const dy = clientY - s.y;

    if (!s.axis) {
      if (Math.hypot(dx, dy) < AXIS_LOCK_PX) return;
      s.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    }
    // a downward drag belongs to the card, which closes the player
    if (s.axis === "y") return;

    // resists past the first or last track
    const blocked =
      (dx > 0 && activeQueueIndex === 0) ||
      (dx < 0 && activeQueueIndex >= queue.length - 1);
    s.dx = blocked ? dx / 4 : dx;

    s.trail.push({ x: clientX, t: e.timeStamp });
    if (s.trail.length > 5) s.trail.shift();

    card.style.transform = `translateX(${s.dx}px)`;
    if (textRef.current) {
      const textX = s.dx * TEXT_DRAG_FACTOR;
      textRef.current.style.transform = `translateX(${textX}px)`;
      textRef.current.style.opacity = String(
        1 - Math.min(Math.abs(textX) / TEXT_SLIDE_PX, 1),
      );
    }
  };

  // a swipe of the artwork must not also count as tapping it
  const swipedAt = useRef(0);

  const onTouchEnd = () => {
    const s = swipe.current;
    swipe.current = null;
    if (s?.axis) swipedAt.current = Date.now();
    const card = cardRef.current;
    if (!s || s.axis !== "x" || !card || !layout) return;

    const first = s.trail[0];
    const last = s.trail[s.trail.length - 1];
    const velocity = (last.x - first.x) / Math.max(last.t - first.t, 1); // px/ms

    const dir = s.dx < 0 ? 1 : -1;
    const available =
      dir === 1 ? activeQueueIndex < queue.length - 1 : activeQueueIndex > 0;
    const far = Math.abs(s.dx) > layout.size * 0.3;
    const flicked =
      Math.abs(velocity) > 0.4 &&
      Math.abs(s.dx) > 30 &&
      Math.sign(velocity) === Math.sign(s.dx);

    card.style.transform = "";
    const text = textRef.current;
    if (text) {
      text.style.transform = "";
      text.style.opacity = "";
    }

    if (available && (far || flicked)) {
      const audio = document.querySelector<HTMLAudioElement>("#audio");
      // at the start of the track, so going back means the previous track
      if (audio) audio.currentTime = 0;
      releasedAt.current = s.dx;
      dispatch(dir === 1 ? skipForward() : skipBackward());
      return;
    }

    // not far enough: back into place
    card.animate(
      [
        { transform: `translateX(${s.dx}px)` },
        { transform: "translateX(0px)" },
      ],
      { duration: 300, easing: SLIDE_EASING },
    );
    const textX = s.dx * TEXT_DRAG_FACTOR;
    text?.animate(
      [
        {
          transform: `translateX(${textX}px)`,
          opacity: 1 - Math.min(Math.abs(textX) / TEXT_SLIDE_PX, 1),
        },
        { transform: "translateX(0px)", opacity: 1 },
      ],
      { duration: 300, easing: SLIDE_EASING },
    );
  };

  if (!playing) return;

  // Artwork transform: centred and big, or beside the title. Always the same function list,
  // so the browser can interpolate between any two of them.
  let artTransform = "translate(0px, 0px) scale(1)";
  let artRadius = 20;
  let artShadow = "0 0 64px 16px rgba(0, 0, 0, .24)";
  if (layout) {
    const smallScale = ART_SMALL / layout.size;
    const besideTitle = `translate(${layout.smallLeft - layout.left}px, ${
      layout.smallTop - layout.top
    }px) scale(${smallScale})`;

    // (closed, it stays put: the whole card shrinks into the pill, see BottomBar)
    // music videos play in the art area, so their thumbnail only ever sits small
    if (artBeside) {
      artTransform = besideTitle;
      // keep the small artwork's corners at 8px despite the scaling
      artRadius = 8 / smallScale;
      // a shadow in proportion to the small artwork; this one is scaled down with it,
      // so it is given at the size it should appear divided by the scale
      artShadow = `0 ${2 / smallScale}px ${8 / smallScale}px 0 rgba(0, 0, 0, .18)`;
    }
  }
  const artVisible = !!layout && (!isVideo || lyricsOpen || showQueue);
  const smallSpinner =
    (!!loadingAudio || videoPending) && artBeside && artVisible && !hidden;

  // Tapping the artwork switches between the player and the last view beside it.
  // The artwork lets touches through to the swipe below it, so the tap is found
  // by where it landed.
  const onArtClick = (e: React.MouseEvent) => {
    const card = cardRef.current;
    if (!card || !artVisible || hidden) return;
    if (Date.now() - swipedAt.current < 400) return;

    const r = card.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      return;

    if (lyricsOpen || showQueue) setView("player");
    else
      setView(
        lastSideView.current === "lyrics" && !hasLyrics && !lyricsLoading
          ? "queue"
          : lastSideView.current,
      );
  };

  const cardStyle: React.CSSProperties = {
    position: "absolute",
    inset: 0,
    overflow: "hidden",
    borderRadius: artRadius,
    boxShadow: artShadow,
    background: "rgba(255, 255, 255, .08)",
    transition: `border-radius ${VIEW_TRANSITION}, box-shadow ${VIEW_TRANSITION}`,
  };
  // a plain image: a remounted ProgressiveImage would fade in from nothing mid-slide
  const imageStyle: React.CSSProperties = {
    width: "100%",
    height: "100%",
    objectFit: "cover",
    display: "block",
  };

  // the lyrics and the queue fade in once the artwork has mostly moved out of the way
  // A hidden panel is also made invisible once it has faded: the two are stacked,
  // and some browsers (iOS Safari) scroll one under a finger despite pointer-events.
  // Shown, it inherits (not "visible"): a child marked visible is drawn even inside a
  // hidden parent, and the closed player's card is hidden (see BottomBar).
  const panelStyle = (shown: boolean): React.CSSProperties => ({
    opacity: shown ? 1 : 0,
    visibility: shown ? "inherit" : "hidden",
    transition: shown
      ? "opacity .35s ease .2s, visibility 0s"
      : "opacity .2s ease, visibility 0s .2s",
    pointerEvents: shown ? "auto" : "none",
  });

  return (
    <Stack
      ref={rootRef}
      onClick={onArtClick}
      sx={{ position: "relative", flex: 1, minHeight: 0, pt: 2 }}
    >
      <Box
        ref={areaRef}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        sx={{
          position: "relative",
          flex: "1 1 0",
          minHeight: 0,
          mb: 2,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        {loadingAudio && !artBeside && (
          <DelayFade
            in={!!loadingAudio}
            delay={1000}
            sx={{
              position: "absolute",
              top: "50%",
              left: "50%",

              transform: "translateX(-50%) translateY(-50%)",

              // over the artwork, the size it was measured at
              width: layout ? layout.size : "min(100%, 45vh)",

              aspectRatio: "1 / 1",

              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              alignItems: "center",

              borderRadius: 1,
              overflow: "hidden",

              zIndex: 2,
            }}
          >
            <Spinner />
            {(playing.duration || "0:00").split(":").reduce(function (
              seconds,
              v,
            ) {
              return +v + seconds * 60;
            }, 0) > 1200 && (
              <>
                <Typography mt={2} fontWeight={500}>
                  Longer tracks take more time to load
                </Typography>
                <Typography
                  fontWeight={500}
                  sx={{ opacity: 0.6 }}
                  onClick={() => alert("Not implemented")}
                >
                  Learn more
                </Typography>
              </>
            )}
          </DelayFade>
        )}
        {isVideo && (
          <Video
            sx={{
              position: "absolute",
              // the whole screen width: out through the player's padding (p: 3)
              left: (theme) => theme.spacing(-3),
              width: (theme) => `calc(100% + ${theme.spacing(6)})`,
              maxHeight: "100%",
              display: "flex",
              justifyContent: "center",
              opacity: lyricsOpen || showQueue ? 0 : 1,
              transition: `opacity ${VIEW_TRANSITION}`,
              pointerEvents: lyricsOpen || showQueue ? "none" : "auto",
            }}
          />
        )}
        {hasLyrics && (
          <LyricsView
            lyrics={lyrics}
            active={!!showLyrics && !hidden}
            style={panelStyle(!!showLyrics)}
          />
        )}
        {queueMounted && (
          <Box
            id="queueScroller"
            ref={queueScrollerRef}
            // scrolls itself: the player card does not treat drags here as pulling it down
            data-no-drag
            style={panelStyle(showQueue)}
            sx={{
              position: "absolute",
              inset: 0,
              overflowY: "auto",
              scrollbarWidth: "none",
              overscrollBehavior: "contain",
              // full width for the fades; the tracks line up with the controls
              mx: -3,
              px: 3,
              mask: "linear-gradient(transparent, #000 5%, #000 88%, transparent)",
            }}
          >
            <Box sx={{ pt: 1, pb: 6 }}>
              <QueueList scrollerRef={queueScrollerRef} />
            </Box>
          </Box>
        )}
      </Box>
      {/* the album art, positioned over both spots (see the layout above) */}
      {layout && (
        <Box
          // flown from and to the pill's cover as the player opens and closes (see
          // BottomBar)
          data-player-art
          style={{
            left: layout.left,
            top: layout.top,
            width: layout.size,
            height: layout.size,
            transform: artTransform,
            opacity: artVisible ? 1 : 0,
          }}
          sx={{
            position: "absolute",
            zIndex: 1,
            transformOrigin: "left top",
            willChange: "transform",
            pointerEvents: "none",
            transition: `transform ${VIEW_TRANSITION}, opacity .3s, filter .3s`,
            ...(loadingAudio && {
              filter: "brightness(25%)",
            }),
          }}
        >
          {outgoing && (
            <div key={outgoing.key} ref={outgoingRef} style={cardStyle}>
              <img src={outgoing.src} style={imageStyle} alt="" />
            </div>
          )}
          <div
            key={playing.id}
            ref={cardRef}
            style={{
              ...cardStyle,
              animation: videoPending
                ? "coverPulse 1.6s ease-in-out infinite"
                : "none",
            }}
          >
            <img src={artSrc} style={imageStyle} alt="" />
            {/* a music video keeps playing here while the lyrics or queue are open
                (the big one is hidden then); its thumbnail shows until it has a picture */}
            {isVideo && <MiniVideo active={artVisible && !hidden} />}
          </div>
        </Box>
      )}
      {/* loading, while the artwork sits small beside the title (the big one has its own) */}
      {layout && (
        <div
          style={{
            position: "absolute",
            left: layout.smallLeft,
            top: layout.smallTop,
            width: ART_SMALL,
            height: ART_SMALL,
            zIndex: 2,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
            opacity: smallSpinner ? 1 : 0,
            transition: "opacity .3s",
          }}
        >
          {smallSpinner && <Spinner size={20} />}
        </div>
      )}
      <Box>
        <TrackDetails
          playing={playing}
          setExpanded={setExpanded}
          // a music video has no artwork beside the title, only with lyrics or the queue
          artBeside={lyricsOpen || showQueue}
          rowRef={rowRef}
          textRef={textRef}
          outgoing={outgoing}
          outgoingTextRef={outgoingTextRef}
        />
        <PlayerSlider sx={{ mt: 1, mb: 1.5 }} />
        <PlayerControls />
        {/* a hairline between the playback controls and the view buttons, across
            the whole card (out through the card's padding) */}
        <Box
          sx={{
            height: "1px",
            mt: 2,
            mb: 1.5,
            mx: -3,
            bgcolor: "rgba(255, 255, 255, .1)",
            transform: "scaleY(.5)",
          }}
        />
        <Stack
          direction="row"
          alignItems="center"
          // the icons line up with the shuffle and repeat buttons above
          mx={-1}
        >
          <RadioButton track={playing} />
          <Stack direction="row" alignItems="center" gap={1} ml="auto">
            <BarButton
              icon="fi-rr-message-quote"
              activeIcon="fi-sr-message-quote"
              active={lyricsOpen}
              disabled={!hasLyrics && !lyricsLoading}
              onClick={() =>
                setView((prev) => (prev === "lyrics" ? "player" : "lyrics"))
              }
            />
            <BarButton
              icon="fi-rr-rectangle-list"
              activeIcon="fi-sr-rectangle-list"
              active={showQueue}
              onClick={() =>
                setView((prev) => (prev === "queue" ? "player" : "queue"))
              }
            />
          </Stack>
        </Stack>
      </Box>
    </Stack>
  );
};

const Expanded = ({
  hidden,
  setExpanded,
}: {
  hidden: Boolean;
  setExpanded: React.Dispatch<React.SetStateAction<boolean>>;
}) => {
  const navigate = useAppNavigate();

  const { queue, activeQueueIndex, queueSource } = useAppSelector(
    (state) => state.player,
  );
  const playing = queue[activeQueueIndex];

  const [view, setView] = useState<PlayerView>("player");

  const gradientColors = useGradientColors(playing);

  if (!playing) return;

  return (
    <Stack
      sx={[
        {
          p: 3,
          height:
            "calc(100vh - env(safe-area-inset-top, 24px) - env(safe-area-inset-bottom, 24px))",
          // In Safari (not the installed app) 100vh is the screen without its toolbar,
          // so the player ran under it. 100dvh is what is really shown: the artwork,
          // sized by the space left over (see Player), shrinks to fit. Installed, the
          // two are the same.
          "@supports (height: 100dvh)": {
            height:
              "calc(100dvh - env(safe-area-inset-top, 24px) - env(safe-area-inset-bottom, 24px))",
          },
        },
        // no fade: the card it sits on slides in and out (see BottomBar), and a
        // fading full-screen tree would be redrawn every frame of the slide
      ]}
    >
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          zIndex: -1,
          // behind a music video the middle is black (see Video), so the
          // gradient only shows above and below it
          opacity: 0.55,
        }}
      >
        {SHOW_TRACK_GRADIENT && (
          <TrackGradient colors={gradientColors} playing={!hidden} />
        )}
      </Box>
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        {/* both sides take the same width, so the title stays centred */}
        <Box sx={{ flex: "1 1 0", display: "flex" }}>
          <IconButton onClick={() => setExpanded(false)} size="large">
            <FontIcon
              size={24}
              icon="zi-angle-down"
              sx={{
                transition: "color 3s",
              }}
            />
          </IconButton>
        </Box>
        <Stack
          textAlign="center"
          onClick={() => {
            if (queueSource.id) {
              setExpanded(false);
              navigate(
                `/${queueSource.type}/${queueSource.id}/${
                  queueSource.queryParams || ""
                }`,
              );
            }
          }}
          sx={{
            minWidth: 0,
            maxWidth: "60%",
            overflow: "hidden",
            textOverflow: "fade",

            ...(!!queueSource.id && {
              "&:active": {
                transform: "scale(.975)",
                opacity: 0.5,
              },
              transition: ".3s",
            }),
          }}
        >
          <Typography px={2} fontWeight={500} noWrap>
            {queueSource.title}
          </Typography>
          <Typography
            px={2}
            fontSize={14}
            sx={{
              opacity: 0.6,
              textTransform: "capitalize",
            }}
          >
            {queueSource.label || queueSource.type}
          </Typography>
        </Stack>
        <Box
          sx={{ flex: "1 1 0", display: "flex", justifyContent: "flex-end" }}
        >
          <OptionsButton track={playing} setExpanded={setExpanded} />
        </Box>
      </Stack>
      <Player
        hidden={hidden}
        setExpanded={setExpanded}
        view={view}
        setView={setView}
      />
    </Stack>
  );
};

type PlayerSheetProps = {
  expanded: boolean;
  setExpanded: React.Dispatch<React.SetStateAction<boolean>>;
};

/** The closed player: the pill above the tabs (see BottomBar). */
export const PlayerBar = ({
  expanded,
  setExpanded,
}: PlayerSheetProps): JSX.Element => (
  // the pill, lifted 8px off the tabs
  <Box sx={{ height: MINI_PILL_HEIGHT + 8 }}>
    <Minimized hidden={expanded} setExpanded={setExpanded} />
  </Box>
);

/** The open player: the contents of the card BottomBar slides over the page. */
export const PlayerCard = ({
  expanded,
  setExpanded,
}: PlayerSheetProps): JSX.Element => (
  <Box sx={{ pt: "env(safe-area-inset-top, 24px)" }}>
    <Expanded hidden={!expanded} setExpanded={setExpanded} />
  </Box>
);
