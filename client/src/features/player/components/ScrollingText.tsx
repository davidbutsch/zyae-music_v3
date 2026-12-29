import { Box, keyframes } from "@mui/material";
import { ReactNode, useLayoutEffect, useRef, useState } from "react";

// rests at the start, slides to the end, rests there, slides back; the distance is
// the element's own (--scroll-distance), so one animation serves every text
const slide = keyframes`
  0%, 12% { transform: translateX(0); }
  48%, 60% { transform: translateX(var(--scroll-distance)); }
  96%, 100% { transform: translateX(0); }
`;

/** seconds per pixel of overflow, for the whole round trip (and a minimum) */
const SECONDS_PER_PX = 0.07;
const MIN_SECONDS = 6;

/**
 * One line of text that slides back and forth when it is too long for its space
 * (a track's title or artists), and sits still with nothing cut when it fits. The
 * overflow is measured (and again whenever either size changes), and the slide is a
 * transform, so it costs nothing to keep running.
 */
export const ScrollingText = ({
  children,
  fade = true,
}: {
  children: ReactNode;
  /** soften the edges the text slides under (off where the parent already fades them) */
  fade?: boolean;
}) => {
  const outerRef = useRef<HTMLSpanElement>(null);
  const innerRef = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(0);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const measure = () => {
      // the room for the text: the box without the soft edges' padding
      const room = outer.clientWidth - (fade ? 16 : 0);
      const by = Math.ceil(inner.scrollWidth - room);
      setOverflow(by > 1 ? by : 0);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(outer);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  const edge = "linear-gradient(90deg, transparent, #000 8px, #000 calc(100% - 16px), transparent)";

  return (
    <Box
      component="span"
      ref={outerRef}
      sx={{
        display: "block",
        // without its own fade, the parent clips and fades it (so it can slide
        // into the parent's soft edges)
        overflow: fade ? "hidden" : "visible",
        whiteSpace: "nowrap",
        // room for the soft edges, so the text at rest is not faded (always: were
        // it only while scrolling, the width it is measured by would change with it)
        ...(fade && { mx: "-8px", px: "8px" }),
        ...(overflow > 0 && fade && { maskImage: edge, WebkitMaskImage: edge }),
      }}
    >
      <Box
        component="span"
        ref={innerRef}
        sx={{
          display: "inline-block",
          width: "max-content",
          "--scroll-distance": `-${overflow}px`,
          animation:
            overflow > 0
              ? `${slide} ${Math.max(MIN_SECONDS, overflow * SECONDS_PER_PX * 2)}s ease-in-out infinite`
              : "none",
        }}
      >
        {children}
      </Box>
    </Box>
  );
};
