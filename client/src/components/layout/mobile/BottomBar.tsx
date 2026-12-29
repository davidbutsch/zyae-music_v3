import {
  Box,
  Stack,
  alpha,
  decomposeColor,
  lighten,
  recomposeColor,
} from "@mui/material";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { NavBar } from ".";
import {
  PlayerBar,
  PlayerCard,
  SHEET_EASING,
  SHEET_MS,
  onClosePlayer,
  onOpenPlayer,
} from "@/features/player";
import { lyricsGesture } from "@/features/player/lyricsGesture";
import { clonePill } from "@/features/player/clonePill";
import { colors } from "@/styles";
import { TOAST_OFFSET_VAR } from "@/providers/toastOffset";

// the open card's outline: the whole screen, its top corners rounded
const FULL_CLIP = "inset(0px 0px 0px 0px round 24px 24px 0px 0px)";
const AT_REST = "translate(0px, 0px) scale(1)";

/**
 * The pill's colour as it is seen, near enough: its glass over the page (taken as the
 * app's background: the bar fades the page out under it), and the wash of the track's
 * colour over that (Minimized; on average about two thirds of its opacity, as it fades
 * out towards the controls). The card turns this colour as it becomes the pill, so the
 * real one takes over with as little change as can be.
 */
const pillColour = (pill: HTMLElement) => {
  const mix = (under: number[], over: number[], a: number) =>
    [0, 1, 2].map((i) => over[i] * a + under[i] * (1 - a));

  const glass = decomposeColor(getComputedStyle(pill).backgroundColor);
  let seen = mix(
    decomposeColor(colors.bg).values,
    glass.values,
    glass.values[3] ?? 1,
  );
  const wash = pill.firstElementChild as HTMLElement | null;
  if (wash) {
    const style = getComputedStyle(wash);
    const colour = decomposeColor(style.backgroundColor);
    const amount = (colour.values[3] ?? 1) * Number(style.opacity) * 0.68;
    if (amount > 0) seen = mix(seen, colour.values, amount);
  }
  return recomposeColor({
    type: "rgb",
    values: seen.map(Math.round) as [number, number, number],
  });
};

/**
 * A stand-in for the big artwork, for it to fly between its place in the player and
 * the pill's cover: a copy of its picture, positioned (in the card) where the artwork
 * is at rest, with the transform that instead puts it over the pill's cover. Only when
 * the artwork is the big one (not small beside the title, nor a music video's).
 */
const flyArtwork = (card: HTMLElement) => {
  const art = card.querySelector<HTMLElement>("[data-player-art]");
  const cover = document.querySelector<HTMLElement>(
    "[data-mini-pill] [data-mini-cover]",
  );
  const picture = art?.querySelector<HTMLImageElement>("img:last-of-type");
  if (!art || !cover || !picture || getComputedStyle(art).opacity === "0")
    return null;

  // where the card is now (dragged, it is lower), and where it comes to rest
  const cardBox = card.getBoundingClientRect();
  const a = art.getBoundingClientRect();
  if (a.width < 120) return null; // small, beside the title
  const c = cover.getBoundingClientRect();
  // the artwork in the card; the cover where it will be with the card at rest
  const here = { left: a.left - cardBox.left, top: a.top - cardBox.top };
  const radius =
    parseFloat(
      getComputedStyle(picture.parentElement ?? picture).borderTopLeftRadius,
    ) || 20;

  const el = document.createElement("div");
  el.setAttribute("data-art-flight", "");
  el.setAttribute("aria-hidden", "true");
  Object.assign(el.style, {
    position: "absolute",
    left: `${here.left}px`,
    top: `${here.top}px`,
    width: `${a.width}px`,
    height: `${a.height}px`,
    zIndex: "2",
    overflow: "hidden",
    transformOrigin: "0 0",
    willChange: "transform",
    pointerEvents: "none",
    boxShadow: "0 0 64px 16px rgba(0, 0, 0, .24)",
    // Shown only by an animation as long as the one hiding the real artwork (swap,
    // below), so the two change places in the same frame: removed a moment after
    // the real one came back, both showed, and their shadows doubled for a frame.
    opacity: "0",
  });
  const img = document.createElement("img");
  img.src = picture.currentSrc || picture.src;
  Object.assign(img.style, {
    width: "100%",
    height: "100%",
    objectFit: "cover",
    display: "block",
  });
  el.appendChild(img);
  card.appendChild(el);

  /** Shows the stand-in, and hides the real artwork, for `ms`. */
  const swap = (ms: number) => [
    el.animate([{ opacity: 1 }, { opacity: 1 }], { duration: ms }),
    art.animate([{ opacity: 0 }, { opacity: 0 }], { duration: ms }),
  ];

  // where it rests in the card, its width and corners; the pill's cover
  return { el, art, here, width: a.width, radius, cover: c, swap };
};

/** A CSS cubic-bezier() timing function, to work out the in-between frames. */
const cubicBezier =
  (x1: number, y1: number, x2: number, y2: number) => (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const at = (t: number, a: number, b: number) =>
      3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
    let lo = 0;
    let hi = 1;
    let t = x;
    for (let i = 0; i < 30; i++) {
      t = (lo + hi) / 2;
      if (at(t, x1, x2) < x) lo = t;
      else hi = t;
    }
    return at(t, y1, y2);
  };
// SHEET_EASING, as a function
const sheetCurve = cubicBezier(0.32, 0.72, 0, 1);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/**
 * Turns the open player's card into the mini player's pill, or the pill into the
 * card, as Apple Music does: the card never fades, it becomes the pill.
 *
 * - its outline goes between the whole screen's and the pill's (clip-path: clips
 *   without laying anything out, and redraws only the card's plain background)
 * - its colour goes between its own and the pill's
 * - the player in it scales between its own width and the pill's, fading out early
 * - a copy of the pill's contents rides the card's top edge, fading in as it lands
 *
 * Only the compositor's properties change besides: nothing is re-laid out on the way.
 * It starts from wherever the card is: dragged down, or part way through the last one.
 */
const morphCard = (
  card: HTMLElement,
  content: HTMLElement,
  open: boolean,
  running: Animation[],
): Animation[] => {
  const moving = running.some((a) => a.playState === "running");
  const now = getComputedStyle(card);
  const nowContent = getComputedStyle(content);
  const from = {
    clip: moving && now.clipPath !== "none" ? now.clipPath : null,
    transform: now.transform === "none" ? "translateY(0px)" : now.transform,
    colour: moving ? now.backgroundColor : null,
    contentTransform:
      nowContent.transform === "none" ? AT_REST : nowContent.transform,
    contentOpacity: moving ? +nowContent.opacity : open ? 0 : 1,
  };
  running.forEach((a) => a.cancel());
  card
    .querySelectorAll("[data-pill-copy], [data-art-flight]")
    .forEach((el) => el.remove());
  // a drag leaves the card where the finger let go; the animation takes it from there
  card.style.transform = "";

  const pill = document.querySelector<HTMLElement>("[data-mini-pill]");
  if (!pill || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    return [];

  const W = card.offsetWidth;
  const H = card.offsetHeight;
  const p = pill.getBoundingClientRect();
  const r =
    parseFloat(getComputedStyle(pill).borderTopLeftRadius) || p.height / 2;
  const pillClip = `inset(${p.top}px ${W - p.right}px ${H - p.bottom}px ${p.left}px round ${r}px ${r}px ${r}px ${r}px)`;
  // the player as wide as the pill, its top at the pill's
  const inPill = `translate(${p.left}px, ${p.top}px) scale(${p.width / W})`;
  const cardColour = getComputedStyle(card).backgroundColor;
  const asPill = pillColour(pill);

  // the pill's contents (a still copy: it only shows for a moment), riding the card's
  // top edge: at the screen's top while the card is whole, in the pill's place at the end
  const copy = clonePill(pill, (el) => {
    el.setAttribute("data-pill-copy", "");
    Object.assign(el.style, {
      position: "absolute",
      left: `${p.left}px`,
      top: `${p.top}px`,
      width: `${p.width}px`,
      height: `${p.height}px`,
      margin: "0",
      zIndex: "1",
      visibility: "visible",
      transition: "none",
      // its own glass and shadow are the card's to draw now
      background: "transparent",
      boxShadow: "none",
      backdropFilter: "none",
      webkitBackdropFilter: "none",
      pointerEvents: "none",
      willChange: "transform, opacity",
    });
    card.appendChild(el);
  });
  const atTop = `translateY(${-p.top}px)`;
  // (measured now, with everything at rest: before the animations below start)
  const flight = moving ? null : flyArtwork(card);
  const landed = "translateY(0px)";

  const D = SHEET_MS;
  const motion = { duration: D, easing: SHEET_EASING };
  const fade = (delay: number, duration: number) => ({
    delay,
    duration,
    easing: "linear",
    fill: "both" as const,
  });

  // the pill's colour, see-through: the card fades through it into the real pill
  const clear = recomposeColor({
    ...decomposeColor(asPill),
    type: "rgba",
    values: [...decomposeColor(asPill).values.slice(0, 3), 0] as [
      number,
      number,
      number,
      number,
    ],
  });
  // turned back part way through opening, the card hands over to the real pill as it
  // comes to rest in its place
  const HANDOFF = D * 0.8;

  // when the card has handed over (see handOver) and everything is at rest
  const END = D * 1.1;

  const animations = open
    ? [
        card.animate(
          [
            {
              clipPath: from.clip ?? pillClip,
              transform: from.transform,
              opacity: 1,
              visibility: "visible",
            },
            {
              clipPath: FULL_CLIP,
              transform: "translateY(0px)",
              opacity: 1,
              visibility: "visible",
            },
          ],
          motion,
        ),
        // from the pill's colour to its own
        card.animate(
          [
            { backgroundColor: from.colour ?? asPill },
            { backgroundColor: cardColour },
          ],
          moving ? motion : { ...motion, delay: D * 0.12, fill: "backwards" },
        ),
        content.animate(
          [
            { transform: moving ? from.contentTransform : inPill },
            { transform: AT_REST },
          ],
          motion,
        ),
        content.animate(
          [{ opacity: from.contentOpacity }, { opacity: 1 }],
          fade(D * 0.08, D * 0.32),
        ),
        copy.animate([{ transform: landed }, { transform: atTop }], motion),
        copy.animate(
          [{ opacity: moving ? 0 : 1 }, { opacity: 0 }],
          fade(D * 0.12, D * 0.12),
        ),
        // ...but first it covers the real pill, fading in over its glass
        ...(moving
          ? []
          : [
              card.animate(
                [{ backgroundColor: clear }, { backgroundColor: asPill }],
                {
                  duration: D * 0.12,
                  easing: "linear",
                },
              ),
            ]),
        // and the real pill goes, once covered: the card is the pill, growing (it is
        // hidden after this anyway, see Minimized)
        pill.animate([{ visibility: "hidden" }, { visibility: "hidden" }], {
          delay: moving ? 0 : D * 0.12,
          duration: D * (moving ? 1 : 0.88),
          fill: "forwards",
        }),
      ]
    : moving
      ? // part way through opening: straight back into the pill
        [
          card.animate(
            [
              {
                clipPath: from.clip ?? FULL_CLIP,
                transform: from.transform,
                opacity: 1,
                visibility: "visible",
              },
              {
                clipPath: pillClip,
                transform: "translateY(0px)",
                opacity: 1,
                visibility: "visible",
              },
            ],
            { ...motion, fill: "forwards" },
          ),
          card.animate(
            [
              { backgroundColor: from.colour ?? cardColour },
              { backgroundColor: asPill },
            ],
            motion,
          ),
          content.animate(
            [{ transform: from.contentTransform }, { transform: inPill }],
            motion,
          ),
          content.animate(
            [{ opacity: from.contentOpacity }, { opacity: 0 }],
            fade(0, D * 0.3),
          ),
          copy.animate([{ transform: atTop }, { transform: landed }], motion),
          copy.animate(
            [{ opacity: 0 }, { opacity: 1 }],
            fade(D * 0.18, D * 0.3),
          ),
          ...handOver(HANDOFF, END - HANDOFF),
        ]
      : collapse();

  /**
   * Closing from the open player: one movement, shrinking and falling into the pill,
   * landing in its place still moving, a little past it and back (the bounce).
   *
   * - the top edge falls the whole way, arriving with some speed left (LAND)
   * - the bottom edge rises from the screen's bottom to the pill's quickly, in the
   *   first part of the fall (it lingered at the bottom while the card shrank)
   * - the sides narrow to the pill's width by LAND, with a gentle start (the artwork
   *   shrinking at once read as a jump)
   * - from LAND the card is exactly the pill: the real pill appears under it, riding
   *   the bounce with it, and the card fades through to it (handOver)
   *
   * Everything in the card (the player, the copy of the pill's contents, the artwork)
   * rides its box, frame by frame.
   */
  function collapse(): Animation[] {
    const LAND = D * 0.8;
    const BOUNCE_MS = 260;
    const BOUNCE_PX = 4;
    // where in the bounce it is lowest: still falling, it slows to a stop quickly
    const BOUNCE_LOW = 0.23;
    const TOTAL = LAND + BOUNCE_MS;

    const sizeCurve = cubicBezier(0.4, 0.1, 0.2, 1);
    // starts at once, and arrives still moving (not slowed to a stop): the bounce
    // carries that on
    const fallCurve = cubicBezier(0.3, 0.5, 0.6, 0.97);
    const easeOut = (x: number) => 1 - (1 - x) ** 2;
    const easeInOut = (x: number) =>
      x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
    const bounceAt = (t: number) => {
      if (t <= LAND) return 0;
      const u = Math.min((t - LAND) / BOUNCE_MS, 1);
      return u < BOUNCE_LOW
        ? BOUNCE_PX * easeOut(u / BOUNCE_LOW)
        : BOUNCE_PX * (1 - easeInOut((u - BOUNCE_LOW) / (1 - BOUNCE_LOW)));
    };
    // dragged down, the card starts that much lower
    const dragged = new DOMMatrixReadOnly(from.transform).m42;
    // one every 10ms, LAND (400ms) among them: the real pill's frames start there
    const STEPS = Math.round(TOTAL / 10);

    const cardFrames: Keyframe[] = [];
    const contentFrames: Keyframe[] = [];
    const copyFrames: Keyframe[] = [];
    const artFrames: Keyframe[] = [];
    // the real pill, once the card has its shape (see handOver)
    const pillFrames: Keyframe[] = [];
    for (let i = 0; i <= STEPS; i++) {
      const t = (i / STEPS) * TOTAL;
      const a = Math.min(t / LAND, 1);
      const size = sizeCurve(a);
      const fall = fallCurve(a);
      const rise = sheetCurve(Math.min(t / (LAND * 0.6), 1));
      const off = bounceAt(t);

      // the box, in the card: its edges moving to the pill's
      const w = lerp(W, p.width, size);
      const left = lerp(0, p.left, size);
      const top = lerp(0, p.top, fall) + off;
      const bottomEdge = Math.max(
        lerp(H, p.bottom, rise) + off,
        top + p.height,
      );
      const topR = lerp(24, r, size);
      const bottomR = lerp(0, r, size);
      const drag = dragged * (1 - fall);

      cardFrames.push({
        clipPath: `inset(${top}px ${W - left - w}px ${Math.max(H - bottomEdge, 0)}px ${left}px round ${topR}px ${topR}px ${bottomR}px ${bottomR}px)`,
        transform: `translateY(${drag}px)`,
        opacity: 1,
        visibility: "visible",
      });
      contentFrames.push({
        transform: `translate(${left}px, ${top}px) scale(${w / W})`,
      });
      copyFrames.push({ transform: `translateY(${top - p.top}px)` });
      if (t >= LAND - 1e-6)
        pillFrames.push({
          offset: (t - LAND) / BOUNCE_MS,
          transform: `translateY(${top - p.top + drag}px)`,
        });

      if (flight) {
        // from its place in the player to the cover's in the pill, in the box
        const { here, width, radius, cover } = flight;
        const scale = lerp(1, cover.width / width, size);
        const x = left + lerp(here.left, cover.left - p.left, size);
        const y = top + lerp(here.top, cover.top - p.top, size);
        artFrames.push({
          transform: `translate(${x - here.left}px, ${y - here.top}px) scale(${scale})`,
          // corners from its own to the cover's 8px, as seen (despite the scaling)
          borderRadius: `${lerp(radius, 8, size) / scale}px`,
        });
      }
    }

    const sampled = { duration: TOTAL, easing: "linear" };
    return [
      // held there (shown) until the bounce and the handover are over
      card.animate(cardFrames, { ...sampled, fill: "forwards" }),
      card.animate(
        [{ backgroundColor: cardColour }, { backgroundColor: asPill }],
        { duration: LAND * 0.8, easing: SHEET_EASING, fill: "forwards" },
      ),
      content.animate(contentFrames, sampled),
      // The player (and the track's gradient under it) shrinks with the card and fades
      // on the way, not at once: gone at the start, it left a flat grey card
      // shrinking for most of the movement.
      content.animate(
        [{ opacity: 1 }, { opacity: 0 }],
        fade(LAND * 0.1, LAND * 0.5),
      ),
      copy.animate(copyFrames, sampled),
      // the pill's title and controls only once the card is nearly its size, and the
      // artwork nearly at its cover
      copy.animate(
        [{ opacity: 0 }, { opacity: 1 }],
        fade(LAND * 0.55, LAND * 0.35),
      ),
      ...(flight
        ? [
            flight.el.animate(artFrames, { ...sampled, fill: "forwards" }),
            ...flight.swap(TOTAL),
          ]
        : []),
      ...handOver(LAND, D * 0.2),
      // ...under which the real pill rides from landing, exactly in its place
      pill!.animate(pillFrames, {
        delay: LAND,
        duration: BOUNCE_MS,
        easing: "linear",
      }),
    ];
  }

  /**
   * The card fades through to the real pill below it, glass and all (from `at`),
   * instead of the blur appearing at once when the card is gone. Closing from the open
   * player this is during the bounce, which hides what difference is left between
   * the card's colour and the real glass. Only
   * the card's background fades: what is drawn on it (the copy of the pill's contents,
   * the artwork) lies exactly over the real pill's own, and stays, so nothing dims.
   */
  function handOver(
    at: number,
    fadeMs: number,
    colour: string = asPill,
  ): Animation[] {
    return [
      card.animate([{ backgroundColor: colour }, { backgroundColor: clear }], {
        delay: at,
        duration: fadeMs,
        easing: "ease-in-out",
        fill: "forwards",
      }),
      // The real pill is not there before (the card is the pill, on its way): it
      // appears under the card only once the card has exactly its shape, over it.
      pill!.animate([{ visibility: "hidden" }, { visibility: "hidden" }], {
        duration: at,
      }),
    ];
  }

  // Opening, the big artwork flies out of the pill's cover (bottom left) to its place,
  // as a stand-in over everything else: the player around it fades in, the artwork
  // must not. The real one stays hidden meanwhile, and takes over where it lands.
  if (open && flight) {
    // Not with the card's curve (fast from the start: the artwork leapt out of the
    // pill) but with springs, which start gently: its path with no overshoot, its size
    // a little past its own and back as it settles. Scaled about its centre, so the
    // overshoot grows it evenly rather than towards the bottom right.
    const { el, here, width, radius, cover } = flight;
    const height = el.offsetHeight || width;
    const from = cover.width / width;
    const ART_MS = 540;
    const spring = (damping: number, omega: number) => (t: number) => {
      if (damping >= 1) return 1 - (1 + omega * t) * Math.exp(-omega * t);
      const wd = omega * Math.sqrt(1 - damping * damping);
      return (
        1 -
        Math.exp(-damping * omega * t) *
          (Math.cos(wd * t) + ((damping * omega) / wd) * Math.sin(wd * t))
      );
    };
    const path = spring(1, 0.017);
    const grow = spring(0.7, 0.016);
    // centres: the pill's cover (where the card's box starts) and its place
    const start = {
      x: cover.left + cover.width / 2,
      y: cover.top + cover.height / 2,
    };
    const end = { x: here.left + width / 2, y: here.top + height / 2 };
    const frames: Keyframe[] = [];
    const STEPS = ART_MS / 10;
    for (let i = 0; i <= STEPS; i++) {
      const t = (i / STEPS) * ART_MS;
      const last = i === STEPS;
      const k = last ? 1 : path(t);
      const scale = last ? 1 : lerp(from, 1, grow(t));
      const x = lerp(start.x, end.x, k) - (width * scale) / 2;
      const y = lerp(start.y, end.y, k) - (height * scale) / 2;
      frames.push({
        transform: `translate(${x - here.left}px, ${y - here.top}px) scale(${scale})`,
        // corners from the cover's 8px to its own, as seen (despite the scaling)
        borderRadius: `${lerp(8, radius, Math.min(k, 1)) / scale}px`,
      });
    }
    animations.push(
      el.animate(frames, { duration: ART_MS, easing: "linear", fill: "forwards" }),
      ...flight.swap(ART_MS),
    );
  }

  // all done, the card's own styles (open, or hidden over the real pill) take over
  Promise.all(animations.map((a) => a.finished)).then(
    () => {
      animations.forEach((a) => a.cancel());
      copy.remove();
      flight?.el.remove();
    },
    // interrupted: the next morph has taken over (and removed the copy)
    () => {},
  );
  return animations;
};

export const BottomBar = (): JSX.Element => {
  const [expanded, setExpanded] = useState(false);

  // the closed bar (the mini player and the tabs) and the open player's card over it
  const barRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // the card's animations under way (see morphCard)
  const animations = useRef<Animation[]>([]);

  // Toasts sit just above this bar, or above the home indicator while the player is
  // open (its card is then the whole screen). The bar's height changes with the safe
  // area and whether a track is loaded, so it is measured.
  useEffect(() => {
    const bar = barRef.current as HTMLElement | undefined;
    const root = document.documentElement.style;
    if (!bar) return;
    if (expanded) {
      root.setProperty(
        TOAST_OFFSET_VAR,
        "calc(env(safe-area-inset-bottom) + 8px)",
      );
      return;
    }
    const update = () =>
      root.setProperty(TOAST_OFFSET_VAR, `${bar.offsetHeight + 8}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [expanded]);
  useEffect(
    () => () => {
      document.documentElement.style.removeProperty(TOAST_OFFSET_VAR);
    },
    [],
  );

  // a shared track opens on the player, ready to play
  useEffect(() => onOpenPlayer(() => setExpanded(true)), []);
  // and closes to show a page (a toast's link)
  useEffect(() => onClosePlayer(() => setExpanded(false)), []);

  // opening and closing: before the first frame is drawn, so it never shows a jump
  const firstRender = useRef(true);
  useLayoutEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const card = cardRef.current;
    const content = contentRef.current;
    if (card && content)
      animations.current = morphCard(
        card,
        content,
        expanded,
        animations.current,
      );
  }, [expanded]);

  // Dragging the open card moves it with a transform only (no re-layout). Let go far
  // enough, it shrinks into the pill from there; otherwise it springs back.
  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;

    var initialTouchX = 0;
    var initialTouchY = 0;
    var lastTouchY = 0;
    var direction = "down";
    // a gesture is decided once it has moved 10px: mostly sideways ones (such as
    // swiping the album art to change tracks) never move the card
    var axis: "x" | "y" | null = null;
    // this gesture is not the card's: an area that scrolls itself has it
    var ignore = false;
    // the gesture started on the lyrics, which share vertical drags with the card
    // (see lyricsGesture); null once decided, or when it started elsewhere
    var lyricsScroller: HTMLElement | null = null;
    var fromLyrics = false;

    const handleTouchStart = (e: TouchEvent) => {
      const target = e.target as Element;

      lyricsGesture.pullingCard = false;
      lyricsScroller = target.closest<HTMLElement>("[data-lyrics-scroller]");
      fromLyrics = !!lyricsScroller;
      ignore =
        !lyricsScroller &&
        ((!!target.closest("#queueScroller") &&
          (document.querySelector("#queueScroller")?.scrollTop || 0) > 0) ||
          // areas that scroll themselves, such as the queue
          !!target.closest("[data-no-drag]"));
      if (ignore) return;

      const touchY = e.touches[0].clientY;
      initialTouchX = e.touches[0].clientX;
      initialTouchY = touchY;
      lastTouchY = touchY;
      axis = null;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (ignore) return;

      const touchY = e.touches[0].clientY;
      const dx = e.touches[0].clientX - initialTouchX;
      const dy = touchY - initialTouchY;

      // On the lyrics the very first move decides, before the browser starts
      // scrolling them: once it has, the scroll can no longer be stopped.
      if (lyricsScroller) {
        if (!dx && !dy) return;
        const down = dy > 0 && dy >= Math.abs(dx);
        if (!down || lyricsGesture.ownsDownwardDrag(lyricsScroller)) {
          // up, sideways, or the user is reading: the lyrics scroll
          ignore = true;
          lyricsScroller = null;
          return;
        }
        lyricsScroller = null;
        lyricsGesture.pullingCard = true;
        axis = "y";
      }
      if (lyricsGesture.pullingCard && e.cancelable) e.preventDefault();

      if (!axis) {
        if (Math.hypot(dx, dy) < 10) return;
        axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      }
      if (axis == "x") return;

      const isSlider = Boolean(
        (e.target as HTMLElement).closest("#timeSlider"),
      );

      if (!isSlider) {
        if (lastTouchY < touchY) direction = "down";
        else if (lastTouchY > touchY) direction = "up";

        lastTouchY = touchY;

        // the open card only goes down (to close it), never above its place
        const offset = Math.max(dy, 0);
        card.style.transform = `translateY(${offset}px)`;
      }
    };

    const handleTouchEnd = () => {
      if (ignore) {
        // the user scrolled the lyrics: the next drag down scrolls them too
        if (fromLyrics) lyricsGesture.claim();
        ignore = false;
        fromLyrics = false;
        return;
      }

      const pulled = lastTouchY - initialTouchY;
      const closing = axis == "y" && direction == "down" && pulled > 100;
      // (the card is left where it was let go: morphCard starts from there)
      if (closing) setExpanded(false);
      else {
        // The card was pulled from the lyrics and let go to bounce back: the user
        // probably meant the lyrics, so the next drag down scrolls them.
        if (lyricsGesture.pullingCard && pulled > 10) lyricsGesture.claim();

        const from = card.style.transform;
        card.style.transform = "";
        if (from && from !== "translateY(0px)")
          animations.current = [
            card.animate(
              [{ transform: from }, { transform: "translateY(0px)" }],
              {
                duration: 350,
                easing: SHEET_EASING,
              },
            ),
          ];
      }

      initialTouchY = 0;
      lastTouchY = 0;
      axis = null;
      lyricsScroller = null;
      fromLyrics = false;
      lyricsGesture.pullingCard = false;
    };

    card.addEventListener("touchstart", handleTouchStart);
    // not passive: a drag on the lyrics that pulls the card must not scroll them
    card.addEventListener("touchmove", handleTouchMove, { passive: false });
    card.addEventListener("touchend", handleTouchEnd);
    card.addEventListener("touchcancel", handleTouchEnd);

    return () => {
      card.removeEventListener("touchstart", handleTouchStart);
      card.removeEventListener("touchmove", handleTouchMove);
      card.removeEventListener("touchend", handleTouchEnd);
      card.removeEventListener("touchcancel", handleTouchEnd);
    };
  }, []);

  return (
    <>
      <Stack
        ref={barRef}
        justifyContent="space-between"
        sx={{
          position: "fixed",
          bottom: 0,
          width: "100%",
          pb: "calc(env(safe-area-inset-bottom, 24px) - 10px)",
          zIndex: 3,

          // the mini player (a pill with its own blur) and the tabs float over the
          // page, which fades out under them
          "&::before": {
            content: '""',
            position: "absolute",
            inset: 0,
            zIndex: -1,
            pointerEvents: "none",
            background: `linear-gradient(to bottom, ${alpha(colors.bg, 0)} 0%, ${alpha(
              colors.bg,
              0.85,
            )} 35%, ${colors.bg} 60%)`,
          },
        }}
      >
        <PlayerBar expanded={expanded} setExpanded={setExpanded} />
        <NavBar hidden={false} />
      </Stack>
      {/* The open player: always the full screen, hidden while closed. It grows out
          of the pill and back into it (morphCard), without being laid out again. (It
          used to grow from the bar by animating its height, laying out the whole
          player every frame.) */}
      <Box
        ref={cardRef}
        aria-hidden={!expanded}
        sx={{
          position: "fixed",
          inset: 0,
          zIndex: 3,
          bgcolor: lighten(colors.bg, 0.025),
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          overflow: "hidden",
          touchAction: "none",

          willChange: "transform, opacity",
          // closed, nothing in it is drawn (morphCard shows it while it shrinks away)
          // (and see-through: iOS goes on drawing some parts of a hidden card, such
          // as the queue, which an opacity of 0 leaves no way to show)
          visibility: expanded ? "visible" : "hidden",
          opacity: expanded ? 1 : 0,
        }}
      >
        <Box
          ref={contentRef}
          sx={{
            height: "100%",
            boxSizing: "border-box",
            // the room for the home indicator is padded in here, not on the card:
            // this box is what the track's gradient fills (its will-change makes it
            // the gradient's containing block), so it must reach the screen's bottom
            pb: "calc(env(safe-area-inset-bottom, 24px) - 10px)",
            transformOrigin: "0 0",
            willChange: "transform, opacity",
          }}
        >
          <PlayerCard expanded={expanded} setExpanded={setExpanded} />
        </Box>
      </Box>
    </>
  );
};
