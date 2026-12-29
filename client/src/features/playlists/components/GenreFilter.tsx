import {
  Box,
  Button,
  ButtonBase,
  Skeleton,
  Typography,
  keyframes,
} from "@mui/material";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FontIcon, PillRow } from "@/components";
import { Track, TrackGenres } from "@/features/tracks";

import { colors } from "@/styles/theme/colors";

/**
 * A generic genre ("Hip Hop"), and any number of moods ("dark"), each chip a group of
 * moods that mark the same tracksByMood (see moodGroups). Genres exclude each other, moods
 * don't: a track is kept when it is of the genre and has a mood of every group chosen.
 */
export type GenreSelection = { genre?: string; moods?: string[][] };

const matches = (
  heard: TrackGenres | undefined,
  { genre, moods = [] }: GenreSelection,
) => {
  if (!heard) return false;
  if (genre && heard.genre != genre) return false;
  return moods.every((group) =>
    group.some((mood) => heard.moods?.includes(mood)),
  );
};

export const isFiltering = (selection: GenreSelection) =>
  !!selection.genre || !!selection.moods?.length;

/** The tracks the selection keeps. Tracks not analyzed yet have nothing to match. */
export const filterByGenre = (
  tracks: Track[],
  genres: Record<string, TrackGenres> | undefined,
  selection: GenreSelection,
) =>
  !isFiltering(selection) || !genres
    ? tracks
    : tracks.filter((track) => matches(genres[track.id], selection));

// each name with how many tracks have it
const countOf = (names: string[]) => {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) || 0) + 1);
  return [...counts];
};

/** a chip shows only once it keeps this many tracksByMood: none for a track or two */
const MIN_CHIP_TRACKS = 3;
/** a mood chip keeping more than this share of the tracksByMood left narrows nothing: not shown */
const MAX_MOOD_SHARE = 0.9;
/**
 * Two moods are one chip when this share of the smaller one's tracksByMood have the other too
 * (relaxing, meditative and soundscape mark much the same tracksByMood)
 */
const SAME_MOOD_OVERLAP = 0.7;

/**
 * The moods of these tracksByMood (but `chosen`), as chips: those on few tracksByMood left out, and
 * those that mark much the same tracksByMood joined (linked by overlap, each to one of the
 * group). Each with the tracksByMood it keeps (those with any of its moods).
 */
const moodGroups = (heard: TrackGenres[], chosen: Set<string>) => {
  const tracksByMood = new Map<string, Set<number>>();
  heard.forEach((g, i) =>
    (g.moods || []).forEach((mood) => {
      if (chosen.has(mood)) return;
      if (!tracksByMood.has(mood)) tracksByMood.set(mood, new Set());
      tracksByMood.get(mood)!.add(i);
    }),
  );
  const moods = [...tracksByMood.keys()]
    .filter((mood) => tracksByMood.get(mood)!.size >= MIN_CHIP_TRACKS)
    .sort((a, b) => tracksByMood.get(b)!.size - tracksByMood.get(a)!.size);

  const overlap = (a: Set<number>, b: Set<number>) => {
    let both = 0;
    a.forEach((i) => b.has(i) && both++);
    return both / Math.min(a.size, b.size);
  };
  // joined by union-find, so the groups don't depend on the order moods are looked at
  const parent = new Map(moods.map((mood) => [mood, mood]));
  const root = (mood: string): string =>
    parent.get(mood) == mood ? mood : root(parent.get(mood)!);
  for (let i = 0; i < moods.length; i++)
    for (let j = i + 1; j < moods.length; j++)
      if (
        overlap(tracksByMood.get(moods[i])!, tracksByMood.get(moods[j])!) >= SAME_MOOD_OVERLAP
      )
        parent.set(root(moods[j]), root(moods[i]));

  const groups = new Map<string, string[]>();
  // the most common first, in each group and so its name
  for (const mood of moods)
    groups.set(root(mood), [...(groups.get(root(mood)) || []), mood]);
  return [...groups.values()].map((group) => ({
    moods: group,
    count: new Set(group.flatMap((mood) => [...tracksByMood.get(mood)!])).size,
  }));
};

/** A mood chip's name: its group's two most common moods. */
const moodLabel = (group: string[]) => group.slice(0, 2).join(" & ");

const chipIn = keyframes`
  from { opacity: 0; transform: scale(.9); }
  to { opacity: 1; transform: scale(1); }
`;

// a chosen part settling in (it slides into place too: see useSlide)
const partIn = keyframes`
  from { opacity: .6; }
  to { opacity: 1; }
`;

const CHIP_HEIGHT = 32;
/** how long the other chips take to fade out once one is tapped, before it is applied */
const FADE_MS = 160;
const EASE = "cubic-bezier(.2, .8, .2, 1)";
const SLIDE = `.45s ${EASE}`;

// a mood chip is tinted with the Saved Tracks cover's colours (its plum, navy and
// pink heart), faintly, to tell it from the genres
const MOOD_TINT = {
  background:
    "linear-gradient(120deg, rgba(126, 47, 120, .28), rgba(30, 32, 75, .28) 60%, rgba(221, 95, 150, .22))",
  borderColor: "rgba(221, 95, 150, .35)",
};

// chosen moods are filled with the cover's colours, opaque (unless a genre is chosen too)
const MOOD_FILL = ["#9c4189", "#43307a"];

const Chip = ({
  label,
  mood,
  hidden,
  onClick,
  chipRef,
}: {
  label: string;
  mood?: boolean;
  /** faded out: another chip was tapped */
  hidden?: boolean;
  onClick: () => void;
  chipRef: (el: HTMLElement | null) => void;
}) => (
  <Button
    ref={chipRef}
    variant="outlined"
    color="accent"
    size="small"
    sx={{
      px: 2,
      animation: `${chipIn} .25s ease`,
      opacity: hidden ? 0 : 1,
      transition: `opacity ${FADE_MS}ms ease`,
      pointerEvents: hidden ? "none" : undefined,
      ...(mood && { ...MOOD_TINT, "&:hover": MOOD_TINT }),
    }}
    onClick={onClick}
  >
    {label}
  </Button>
);

type Part = {
  key: string;
  label: string;
  mood?: boolean;
  onClick: () => void;
};

/** Each part's fill: the genre green, each mood a gradient on from the one before. */
const fills = (parts: Part[]) =>
  // with a genre the whole pill is green; moods alone are one long gradient, each part
  // carrying on from the one before (plum to indigo, back to plum, ...)
  parts.some((part) => !part.mood)
    ? parts.map(() => colors.primary)
    : parts.map(
        (_, i) =>
          `linear-gradient(90deg, ${MOOD_FILL[i % 2]}, ${MOOD_FILL[(i + 1) % 2]})`,
      );

/**
 * The chosen genre and moods, joined into one pill (each part takes itself off when
 * tapped), as Spotify does with its filter chips: green for the genre, the Saved
 * Tracks cover's colours for moods.
 */
const SelectedChips = ({
  parts,
  hidden,
  partRef,
}: {
  parts: Part[];
  /** the key of a part fading out (tapped off), or "clear": all of them */
  hidden?: string;
  partRef: (key: string) => (el: HTMLElement | null) => void;
}) => {
  const backgrounds = fills(parts);
  const green = parts.some((part) => !part.mood);
  const round = CHIP_HEIGHT / 2;
  return (
    <Box sx={{ display: "flex", alignItems: "stretch", height: CHIP_HEIGHT }}>
      {parts.map((part, i) => (
        <ButtonBase
          key={part.key}
          ref={partRef(part.key)}
          onClick={part.onClick}
          sx={{
            px: 2,
            // the same lettering as the other chips (MUI buttons: caps)
            typography: "button",
            whiteSpace: "nowrap",
            color: green ? "#000" : "#fff",
            background: backgrounds[i],
            // rounded at the pill's ends (each part rounds itself, so one can slide in)
            borderRadius: `${i == 0 ? round : 0}px ${i == parts.length - 1 ? round : 0}px ${
              i == parts.length - 1 ? round : 0
            }px ${i == 0 ? round : 0}px`,
            // a hairline between the parts
            ...(i > 0 && { boxShadow: "inset 1px 0 0 rgba(0, 0, 0, .2)" }),
            animation: `${partIn} .3s ease`,
            opacity: hidden == part.key || hidden == "clear" ? 0 : 1,
            transition: `opacity ${FADE_MS}ms ease, border-radius ${SLIDE}`,
            "&:active": { filter: "brightness(.9)" },
          }}
        >
          {part.label}
        </ButtonBase>
      ))}
    </Box>
  );
};

/**
 * Slides elements to where they are laid out next (FLIP): `measure` notes where each
 * (by key) is, before a change; after it, each that moved is drawn where it was and
 * eased to its new place. `from` names elements new after the change that start where
 * another was (a chosen part from its chip).
 */
const useSlide = (row: React.RefObject<HTMLDivElement>, change: unknown) => {
  const elements = useRef(new Map<string, HTMLElement>());
  const before = useRef<{
    at: Map<string, number>;
    from: Record<string, string>;
  }>();
  const refs = useRef(new Map<string, (el: HTMLElement | null) => void>());

  const x = (el: HTMLElement) =>
    el.getBoundingClientRect().left -
    (row.current?.getBoundingClientRect().left || 0);

  const ref = (key: string) => {
    if (!refs.current.has(key))
      refs.current.set(key, (el) => {
        if (el) elements.current.set(key, el);
        else elements.current.delete(key);
      });
    return refs.current.get(key)!;
  };

  const measure = (from: Record<string, string> = {}) => {
    const at = new Map<string, number>();
    elements.current.forEach((el, key) => at.set(key, x(el)));
    before.current = { at, from };
  };

  useLayoutEffect(() => {
    const was = before.current;
    before.current = undefined;
    if (!was) return;
    elements.current.forEach((el, key) => {
      // the chips offered are new each time (they fade in): only the pill's parts slide
      if (key.startsWith("chip:")) return;
      const source = was.from[key];
      const old = was.at.get(source ?? key);
      if (old === undefined) return;
      const delta = old - x(el);
      // a part come from a chip starts as round as the chip was
      const fromChip = source !== undefined && was.at.has(source);
      if (Math.abs(delta) < 1 && !fromChip) return;
      el.style.transition = "none";
      el.style.transform = `translateX(${delta}px)`;
      if (fromChip) el.style.borderRadius = `${CHIP_HEIGHT / 2}px`;
      el.getBoundingClientRect(); // laid out where it was, before easing it home
      // (its corners ease too: they change as parts come and go)
      el.style.transition = `transform ${SLIDE}, border-radius ${SLIDE}, opacity ${FADE_MS}ms ease`;
      el.style.transform = "";
      el.style.borderRadius = "";
    });
    // the chosen pill is at the row's start: bring it into view
    row.current?.parentElement?.scrollTo({ left: 0, behavior: "smooth" });
  }, [change]);

  return { ref, measure };
};

/** how long the genres may load before placeholders show: usually they come first */
const SLOW_LOAD_MS = 2000;
const SKELETON_WIDTHS = [84, 68, 104, 76, 92];

/** True once `loading` has lasted SLOW_LOAD_MS (false again when it ends). */
const useSlowLoad = (loading: boolean) => {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!loading) return;
    const timer = setTimeout(() => setSlow(true), SLOW_LOAD_MS);
    return () => clearTimeout(timer);
  }, [loading]);
  return slow;
};

const loadingPulse = keyframes`
  0%, 100% { opacity: 1; }
  50% { opacity: .35; }
`;

/** Placeholder chips, fading in, for genres slow to load. */
const SkeletonChips = () => (
  <PillRow align="start">
    {SKELETON_WIDTHS.map((width, i) => (
      <Skeleton
        key={i}
        variant="rounded"
        width={width}
        height={CHIP_HEIGHT}
        sx={{
          borderRadius: CHIP_HEIGHT / 2,
          opacity: 0,
          // in, one after another, then fading in and out together while it loads
          animation: `${chipIn} .4s ease ${i * 60}ms forwards, ${loadingPulse} 1.6s ease-in-out ${
            400 + SKELETON_WIDTHS.length * 60
          }ms infinite`,
        }}
      />
    ))}
  </PillRow>
);

/**
 * The filter's chips, under the playlist's buttons: the genres and moods of its tracksByMood,
 * mixed, those with the most tracksByMood first (moods faintly tinted). Once a genre is chosen
 * only moods show; once a mood is, the genres and other moods. Each chip chosen joins
 * the green pill, and narrows the chips left to the tracksByMood it keeps.
 */
export const GenreFilterChips = ({
  tracks,
  genres,
  loading,
  selection,
  setSelection,
}: {
  tracks: Track[];
  genres?: Record<string, TrackGenres>;
  loading: boolean;
  selection: GenreSelection;
  setSelection: (selection: GenreSelection) => void;
}) => {
  const { genre, moods: chosenMoods = [] } = selection;

  const row = useRef<HTMLDivElement>(null);
  const slowLoad = useSlowLoad(loading);
  // the chip (or chosen part) tapped: the others fade out before it is applied
  const [tapped, setTapped] = useState<string>();
  // bumped with each change, so the chips offered then fade in
  const [generation, setGeneration] = useState(0);
  const slide = useSlide(row, generation);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const choose = (next: GenreSelection, key: string) => {
    if (timer.current) return;
    setTapped(key);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      // a chip chosen becomes a part of the pill, sliding there from where it was
      slide.measure({ [`part:${key}`]: `chip:${key}` });
      setTapped(undefined);
      setGeneration((g) => g + 1);
      setSelection(next);
    }, FADE_MS);
  };

  const heard = useMemo(
    () =>
      genres
        ? tracks
            .map((track) => genres[track.id])
            .filter((g): g is TrackGenres => !!g?.genre)
        : [],
    [tracks, genres],
  );

  // what is left to choose from, among the tracksByMood the selection keeps: the genres (until
  // one is chosen) and the moods, each only where it narrows them down
  const chips = useMemo(() => {
    const kept = heard.filter((g) => matches(g, selection));
    type Option = {
      key: string;
      label: string;
      count: number;
      mood?: boolean;
      pick: GenreSelection;
    };
    const genreChips: Option[] = genre
      ? []
      : countOf(kept.map((g) => g.genre))
          .filter(
            ([, count]) => count >= MIN_CHIP_TRACKS && count < kept.length,
          )
          .map(([name, count]) => ({
            key: `genre:${name}`,
            label: name,
            count,
            pick: { ...selection, genre: name },
          }));
    const moodChips: Option[] = moodGroups(kept, new Set(chosenMoods.flat()))
      .filter(({ count }) => count < MAX_MOOD_SHARE * kept.length)
      .map(({ moods, count }) => ({
        key: `mood:${moods.join("|")}`,
        label: moodLabel(moods),
        count,
        mood: true,
        pick: { ...selection, moods: [...chosenMoods, moods] },
      }));

    // genres and moods together, those with the most tracksByMood first (the user's favourites)
    return [...genreChips, ...moodChips].sort((a, b) => b.count - a.count);
  }, [heard, selection, genre, chosenMoods]);

  // nothing while the genres load, as they usually come quickly; placeholders if not
  if (loading) return slowLoad ? <SkeletonChips /> : null;
  if (!heard.length)
    return (
      <Typography color="text.secondary" fontSize={14} textAlign="center">
        No genres yet: tracksByMood are sorted into genres once they're played
      </Typography>
    );

  const chosen: Part[] = [
    ...(genre
      ? [
          {
            key: `genre:${genre}`,
            label: genre,
            onClick: () => choose({ moods: chosenMoods }, `genre:${genre}`),
          },
        ]
      : []),
    ...chosenMoods.map((group) => ({
      key: `mood:${group.join("|")}`,
      label: moodLabel(group),
      mood: true,
      onClick: () =>
        choose(
          { genre, moods: chosenMoods.filter((g) => g != group) },
          `mood:${group.join("|")}`,
        ),
    })),
  ];

  return (
    <PillRow align="start" rowRef={row}>
      {chosen.length > 0 && (
        <Button
          variant="outlined"
          color="accent"
          size="small"
          aria-label="Clear filter"
          sx={{ width: CHIP_HEIGHT, px: 0, animation: `${chipIn} .25s ease` }}
          onClick={() => choose({}, "clear")}
        >
          <FontIcon icon="fi-rr-cross-small" />
        </Button>
      )}
      {chosen.length > 0 && (
        <SelectedChips
          parts={chosen}
          hidden={tapped}
          partRef={(key) => slide.ref(`part:${key}`)}
        />
      )}
      {chips.map((chip) => (
        <Chip
          // new each time the selection changes, so the chips left fade in afresh
          key={`${generation}:${chip.key}`}
          label={chip.label}
          mood={chip.mood}
          hidden={!!tapped && tapped != chip.key}
          chipRef={slide.ref(`chip:${chip.key}`)}
          onClick={() => choose(chip.pick, chip.key)}
        />
      ))}
    </PillRow>
  );
};
