import { Box, Typography, alpha, lighten } from "@mui/material";
import { useEffect, useRef, useState } from "react";

import { BasicSearchBar } from "@/components";
import { colors } from "@/styles";
import { matching } from "./TrackSearchDrawer";
import { Track } from "../types";

// how far the finger pulls down, once the page is at its top, to show the bar
const PULL_PX = 24;
// scrolled down this far the bar is off the screen: it hides until pulled for again
const HIDE_AT_PX = 100;

type PullSearch = {
  query: string;
  setQuery: React.Dispatch<React.SetStateAction<string>>;
  expanded: boolean;
  setExpanded: React.Dispatch<React.SetStateAction<boolean>>;
};

/** What is searched for on a playlist's or album's page (by its id): see PullSearchBar. */
export const usePullSearch = (id?: string): PullSearch => {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);

  // another playlist or album on the same page starts afresh
  useEffect(() => {
    setQuery("");
    setExpanded(false);
  }, [id]);

  return { query, setQuery, expanded, setExpanded };
};

/** The tracks to list for a query, or undefined while there is none. */
export const searchedTracks = (tracks: Track[], query?: string) =>
  query?.trim() ? matching(tracks, query) : undefined;

/** The room the fixed bar needs above the results on a page without a cover. */
export const PULL_SEARCH_PT = "calc(56px + env(safe-area-inset-top))";

export const NoTracksMatch = ({ query }: { query: string }) => (
  <Typography color="text.secondary" textAlign="center">
    No tracks match "{query.trim()}"
  </Typography>
);

/**
 * The search bar of a playlist's or album's page on phones. It lies over the top of
 * the page, taking no room, and stays hidden until the page is pulled down while
 * already at its top (momentum arriving there is not enough). It scrolls away with
 * the page, except while searching: then it stays under the header.
 *
 * Render it directly inside the page's Content: it listens for the pull on its parent
 * (so not on sheets or the player, which are elsewhere in the document).
 */
export const PullSearchBar = ({
  search: { query, setQuery, expanded, setExpanded },
  headerFadeY,
}: {
  search: PullSearch;
  /** scrolled this far, the page's header turns opaque (its fadeTrigger's y) */
  headerFadeY: number;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [pulled, setPulled] = useState(false);
  const [headerOpaque, setHeaderOpaque] = useState(false);

  const active = expanded || query.length > 0;
  const shown = pulled || active;

  useEffect(() => {
    const page = ref.current?.parentElement;
    if (!page) return;

    let start: { x: number; y: number } | null = null;
    // where the finger was when the page reached its top
    let topY: number | null = null;

    const onStart = (e: TouchEvent) => {
      const touch = e.touches[0];
      topY = null;
      // a track being reordered is not a pull
      const dragging =
        e.target instanceof Element && e.target.closest("[data-drag-handle]");
      start =
        e.touches.length == 1 && !dragging
          ? { x: touch.clientX, y: touch.clientY }
          : null;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      // negative while iOS stretches the page past its top
      if (window.scrollY > 0) {
        topY = null;
        return;
      }
      const { clientX, clientY } = e.touches[0];
      topY = Math.min(topY ?? clientY, clientY);
      const sideways =
        Math.abs(clientX - start.x) > Math.abs(clientY - start.y);
      if (!sideways && clientY - topY >= PULL_PX) setPulled(true);
    };
    const onEnd = () => {
      start = null;
    };
    const onScroll = () => {
      if (window.scrollY > HIDE_AT_PX) setPulled(false);
    };

    // passive: iOS never waits on these before scrolling
    const passive = { passive: true };
    page.addEventListener("touchstart", onStart, passive);
    page.addEventListener("touchmove", onMove, passive);
    page.addEventListener("touchend", onEnd, passive);
    page.addEventListener("touchcancel", onEnd, passive);
    window.addEventListener("scroll", onScroll, passive);
    return () => {
      page.removeEventListener("touchstart", onStart);
      page.removeEventListener("touchmove", onMove);
      page.removeEventListener("touchend", onEnd);
      page.removeEventListener("touchcancel", onEnd);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  useEffect(() => {
    const onScroll = () => setHeaderOpaque(window.scrollY >= headerFadeY);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [headerFadeY]);

  return (
    <Box
      ref={ref}
      sx={{
        position: active ? "fixed" : "absolute",
        top: 0,
        left: 0,
        right: 0,
        // under the header (3), whose buttons stay usable above the bar
        zIndex: 2,

        // opaque, the header has a divider along its bottom edge: room below it
        pt: `calc(${
          active && headerOpaque ? 60 : 48
        }px + env(safe-area-inset-top))`,
        px: 2,
        pb: 1,

        // the empty part lets taps through to the page
        pointerEvents: "none",
        "& > *": { pointerEvents: shown ? "auto" : "none" },

        visibility: shown ? "visible" : "hidden",
        opacity: shown ? 1 : 0,
        transform: shown ? "none" : "translateY(-12px)",
        transition:
          "opacity .25s, transform .25s, visibility .25s, background-color .25s, padding-top .25s",

        ...(active && {
          pointerEvents: "auto",
          bgcolor: alpha(lighten(colors.bg, 0.025), 0.9),
          backdropFilter: "blur(20px)",
        }),
      }}
    >
      <BasicSearchBar
        placeholder="Search tracks"
        query={query}
        setQuery={setQuery}
        expanded={expanded}
        setExpanded={setExpanded}
        sx={{
          mb: 0,
          // the field, readable over the cover
          "& > div:first-of-type": {
            transition: "background-color .25s",
            ...(!active && {
              bgcolor: alpha(colors.bg, 0.72),
              backdropFilter: "blur(20px)",
            }),
          },
          ...(!active && {
            "& input::placeholder, & i": { color: alpha("#fff", 0.75) },
          }),
        }}
      />
    </Box>
  );
};
