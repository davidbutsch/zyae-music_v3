import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { LyricLine, Lyrics } from "../hooks";
import { setPlayback } from "@/stores";
import { useAppDispatch } from "@/hooks";
import { lyricsGesture } from "../lyricsGesture";

// how long auto-scrolling waits after the user scrolled the lyrics themselves
const USER_SCROLL_PAUSE_MS = 3000;
// where the current line sits, as a share of the view's height
const ANCHOR = 0.3;
// how long the lyrics must be still before a user scroll counts as finished
const SCROLL_SETTLE_MS = 150;

/** The line being sung at this point in the track, or -1 before the first. */
const lineAt = (lines: LyricLine[], ms: number) => {
  let i = -1;
  // lines are sorted; a short list, so a linear scan is plenty
  while (i + 1 < lines.length && lines[i + 1].t <= ms) i++;
  return i;
};

const audioMs = () =>
  (document.querySelector<HTMLAudioElement>("#audio")?.currentTime ?? 0) * 1000;

/**
 * Apple Music style lyrics: the current line is bright and kept in place as the
 * track plays, the others are dimmed. Tapping a line plays from there.
 *
 * Styles here are inline on purpose: lines change several times a minute, and
 * `sx` values would add a new CSS rule to the page each time (see PlayerSlider).
 */
export const LyricsView = ({
  lyrics,
  active,
  style,
}: {
  lyrics: Lyrics;
  // false while hidden: stops following the audio
  active: boolean;
  style?: React.CSSProperties;
}) => {
  const dispatch = useAppDispatch();

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [index, setIndex] = useState(-1);

  // only touches and the wheel count: scrolls made here to follow the track do not
  const lastUserScroll = useRef(0);
  // the user is reading elsewhere: lines lose their blur so they can be read
  const [browsing, setBrowsing] = useState(false);
  const touching = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout>>();
  // the settle timer reads the line from here, not from a stale render
  const indexRef = useRef(index);
  indexRef.current = index;

  const lines = lyrics.state === "synced" ? lyrics.lines : [];

  // follow the audio, re-rendering only when the line changes
  useEffect(() => {
    if (!active || !lines.length) return;

    let frame: number;

    const tick = () => {
      setIndex(lineAt(lines, audioMs()));
      frame = requestAnimationFrame(tick);
    };
    tick();

    return () => cancelAnimationFrame(frame);
  }, [active, lines]);

  const scrollToLine = (i: number, smooth: boolean) => {
    const scroller = scrollerRef.current;
    const line = lineRefs.current[Math.max(i, 0)];
    if (!scroller || !line) return;

    scroller.scrollTo({
      top: line.offsetTop - scroller.clientHeight * ANCHOR,
      behavior: smooth ? "smooth" : "auto",
    });
  };

  // keep the current line in place as the track moves on, unless the user is
  // reading elsewhere (opening the view is handled below, without scrolling)
  useEffect(() => {
    if (!active) return;
    if (Date.now() - lastUserScroll.current < USER_SCROLL_PAUSE_MS) return;
    setBrowsing(false);
    scrollToLine(index, true);
  }, [index]);

  // Opening the view (or a new track) starts at the line playing now, before it
  // shows: the line it last saw may be long gone, as it stops following the
  // audio while hidden.
  useLayoutEffect(() => {
    if (!active) return;
    const now = lineAt(lines, audioMs());
    indexRef.current = now;
    setIndex(now);
    lastUserScroll.current = 0;
    setBrowsing(false);
    scrollToLine(now, false);
  }, [active, lyrics]);

  const markUserScroll = () => {
    lastUserScroll.current = Date.now();
  };

  // a touch alone is not browsing: tapping a line would flash the blur off
  const markBrowsing = () => {
    markUserScroll();
    setBrowsing(true);
  };

  // the user scrolled back to the current line and let go: follow the track again
  const resumeIfCurrentLineInView = () => {
    if (!lastUserScroll.current || touching.current) return;

    const scroller = scrollerRef.current;
    const line = lineRefs.current[Math.max(indexRef.current, 0)];
    if (!scroller || !line) return;

    // the line's middle, inside the part of the view the fade mask leaves visible
    const middle = line.offsetTop + line.offsetHeight / 2 - scroller.scrollTop;
    const height = scroller.clientHeight;
    if (middle < height * 0.08 || middle > height * 0.8) return;

    lastUserScroll.current = 0;
    setBrowsing(false);
    scrollToLine(indexRef.current, true);
  };

  // a scroll is finished once it stops moving (after momentum, too)
  const onScroll = () => {
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(resumeIfCurrentLineInView, SCROLL_SETTLE_MS);
  };

  useEffect(() => () => clearTimeout(settleTimer.current), []);

  // while the user reads elsewhere, a drag down scrolls the lyrics, not the card;
  // closing the lyrics forgets it all, so the next drag down pulls the card again
  useEffect(() => {
    lyricsGesture.setBrowsing(active && browsing);
    if (!active) lyricsGesture.release();
  }, [active, browsing]);

  const seekTo = (i: number) => {
    const audio = document.querySelector<HTMLAudioElement>("#audio");
    if (!audio) return;

    audio.currentTime = lines[i].t / 1000;
    dispatch(setPlayback(true));

    lastUserScroll.current = 0;
    setBrowsing(false);
    setIndex(i);
    scrollToLine(i, true);
  };

  return (
    <div
      ref={scrollerRef}
      // drags here are shared with the player card: see lyricsGesture
      data-lyrics-scroller
      onTouchStart={() => {
        touching.current = true;
        markUserScroll();
      }}
      onTouchMove={() => {
        // this drag is pulling the player card down, not scrolling the lyrics
        if (!lyricsGesture.pullingCard) markBrowsing();
      }}
      onTouchEnd={() => {
        touching.current = false;
        // lifting the finger without a fling gives no more scroll events
        onScroll();
      }}
      onTouchCancel={() => (touching.current = false)}
      onWheel={markBrowsing}
      onScroll={onScroll}
      style={{
        position: "absolute",
        // reaches a little past the sides, so the glow is not cut off there;
        // the padding keeps the text where it was
        inset: "0 -16px",
        padding: "0 16px",
        overflowY: "auto",
        // the bigger current line must not make the lyrics scroll sideways
        overflowX: "hidden",
        scrollbarWidth: "none",
        overscrollBehavior: "contain",
        WebkitMaskImage:
          "linear-gradient(transparent, #000 8%, #000 80%, transparent)",
        maskImage: "linear-gradient(transparent, #000 8%, #000 80%, transparent)",
        ...style,
      }}
    >
      {lyrics.state === "synced" ? (
        <div style={{ padding: "12% 0 70%" }}>
          {lines.map((line, i) => (
            <div
              key={i}
              ref={(el) => (lineRefs.current[i] = el)}
              onClick={() => seekTo(i)}
              style={{
                padding: "10px 0",
                cursor: "pointer",
                WebkitTapHighlightColor: "transparent",
              }}
            >
              <div
                style={{
                  // leaves room for the bigger current line, which is not re-wrapped
                  width: "96%",
                  fontSize: 26,
                  fontWeight: 700,
                  lineHeight: 1.25,
                  opacity: i === index ? 1 : 0.3,
                  transform: `scale(${i === index ? 1.04 : 0.97})`,
                  transformOrigin: "left center",
                  // the current line lights up, like a glowing bar
                  textShadow:
                    i === index
                      ? "0 0 4px rgba(255, 255, 255, .22), 0 0 14px rgba(255, 255, 255, .1)"
                      : "0 0 4px rgba(255, 255, 255, 0), 0 0 14px rgba(255, 255, 255, 0)",
                  // lines blur more the farther they are from the current one
                  filter:
                    i === index || browsing
                      ? "blur(0px)"
                      : `blur(${0.8 + 0.4 * (Math.min(Math.abs(i - index), 4) - 1)}px)`,
                  transition:
                    "opacity .45s ease, transform .5s cubic-bezier(.3, 1.3, .5, 1), text-shadow .5s ease, filter .5s ease",
                }}
              >
                {/* an empty line marks an instrumental part */}
                {line.text || "• • •"}
              </div>
            </div>
          ))}
        </div>
      ) : lyrics.state === "plain" ? (
        <div style={{ padding: "8% 0 40%" }}>
          <div style={{ fontSize: 13, opacity: 0.5, marginBottom: 16 }}>
            These lyrics aren't synced to the track
          </div>
          <div
            style={{
              fontSize: 22,
              fontWeight: 600,
              lineHeight: 1.45,
              whiteSpace: "pre-wrap",
              opacity: 0.85,
            }}
          >
            {lyrics.text}
          </div>
        </div>
      ) : null}
    </div>
  );
};
