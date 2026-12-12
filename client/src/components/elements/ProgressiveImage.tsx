import { JSX, useEffect, useState } from "react";

import { keyframes, styled } from "@mui/material";

/** an image still loading after this long shows a skeleton in its place */
const SKELETON_DELAY_MS = 400;
/** a failed image is tried again after these waits; until then the skeleton stays */
const RETRY_MS = [2000, 5000, 15000];
/** a transparent pixel: keeps the image's box (and its skeleton) while it loads */
const BLANK =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

const fadeIn = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`;
// a subtle flash, as the skeleton waits
const pulse = keyframes`
  0%, 100% { background-color: rgba(255, 255, 255, 0.05); }
  50% { background-color: rgba(255, 255, 255, 0.11); }
`;

type StyledImageProps = {
  status: "loading" | "slow" | "loaded" | "failed";
};

const StyledImage = styled("img", {
  shouldForwardProp: (prop) => prop !== "status" && prop !== "sx",
})<StyledImageProps>(({ status }) => ({
  ...(status == "loaded" && { animation: `${fadeIn} .3s` }),
  // still loading, or failed and waiting to be tried again
  ...((status == "slow" || status == "failed") && {
    borderRadius: 8,
    animation: `${pulse} 1.6s ease-in-out infinite`,
  }),
}));

interface ImageProps extends Omit<React.ComponentProps<typeof StyledImage>, "status"> {
  src: string;
}

/**
 * An image that fades in once loaded. While it loads it keeps its place, and if that
 * takes a moment a faintly flashing rounded box stands in for it. An image that fails
 * keeps the box and is tried again a few times (a cover can be briefly missing while
 * it is being replaced).
 */
export const ProgressiveImage = ({
  src,
  ...other
}: ImageProps): JSX.Element => {
  const [status, setStatus] = useState<StyledImageProps["status"]>("loading");

  const [attempt, setAttempt] = useState(0);
  useEffect(() => setAttempt(0), [src]);

  useEffect(() => {
    if (attempt == 0) setStatus("loading");
    let done = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const img = new Image();
    img.onload = () => {
      done = true;
      setStatus("loaded");
    };
    img.onerror = () => {
      done = true;
      setStatus("failed");
      if (attempt < RETRY_MS.length)
        retry = setTimeout(() => setAttempt((a) => a + 1), RETRY_MS[attempt]);
    };
    img.src = src;
    // already in the browser's cache: no skeleton, no fade
    if (img.complete && img.naturalWidth) {
      done = true;
      setStatus("loaded");
    }
    const timer = setTimeout(() => {
      if (!done) setStatus("slow");
    }, SKELETON_DELAY_MS);
    return () => {
      clearTimeout(timer);
      clearTimeout(retry);
      img.onload = img.onerror = null;
    };
  }, [src, attempt]);

  return (
    <StyledImage
      {...other}
      status={status}
      sx={{
        position: "relative",
        minWidth: other.width,
        minHeight: other.height,
        ...other.sx,
      }}
      src={status == "loaded" ? src : BLANK}
    />
  );
};
