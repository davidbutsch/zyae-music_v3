import { Box, SxProps, useMediaQuery } from "@mui/material";
import { colors, theme } from "@/styles";
import { useEffect, useState } from "react";

import { useScroll } from "@/hooks";

type BannerImageProps = {
  src: string;
  height?: number;
  sx?: SxProps;
  /** a little darker towards the top (behind the header's buttons), and fading out
   * over a longer stretch at the bottom (albums' and playlists' covers) */
  soft?: boolean;
};

// full brightness over the top half, fading out only behind the title at the bottom
// (eased, so it has no visible edge)
const FADE = `linear-gradient(to bottom, #fff 0%, #fff 50%, rgba(0, 0, 0, .85) 62%, rgba(0, 0, 0, .55) 76%, rgba(0, 0, 0, .25) 88%, rgba(0, 0, 0, 0) 100%)`;
// soft: from a third of the way down, eased out over the rest
const SOFT_FADE = `linear-gradient(to bottom, #fff 0%, #fff 32%, rgba(0, 0, 0, .94) 44%, rgba(0, 0, 0, .82) 56%, rgba(0, 0, 0, .64) 67%, rgba(0, 0, 0, .43) 78%, rgba(0, 0, 0, .22) 88%, rgba(0, 0, 0, .07) 95%, rgba(0, 0, 0, 0) 100%)`;
const TOP_SHADE = `linear-gradient(to bottom, rgba(0, 0, 0, .32) 0%, rgba(0, 0, 0, .12) 22%, rgba(0, 0, 0, 0) 40%)`;

export const BannerImage = ({ src, height, sx, soft }: BannerImageProps) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  // hidden until loaded, then faded in (at once when the browser has it already)
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const img = new Image();
    img.onload = () => setLoaded(true);
    img.src = src;
    setLoaded(img.complete && img.naturalWidth > 0);
    return () => {
      img.onload = null;
    };
  }, [src]);

  const { y } = useScroll();

  return (
    <Box
      sx={{
        position: "relative",
        px: { xs: 2, sm: 4, md: 4, lg: 8 },

        height: height ? `${height}vh` : { xs: "45vh", sm: "55vh" },

        display: "flex",
        flexDirection: "column",
        justifyContent: "end",

        ...(!xs && {
          "&:after": {
            content: "''",
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,

            height: "70vh",

            bgcolor: colors.bg,

            mask: `linear-gradient(to top, #fff, rgba(0, 0, 0, 0))`,
          },
        }),

        ...sx,
      }}
    >
      <div
        style={{
          position: xs ? "fixed" : "absolute",
          top: 0,
          left: 0,
          height: xs ? `calc(${height || 55}vh - ${y}px)` : "70vh",
          width: "100%",

          backgroundSize: `cover`,
          backgroundPosition: "center center",
          backgroundImage: soft ? `${TOP_SHADE}, url(${src})` : `url(${src})`,

          mask: soft ? SOFT_FADE : FADE,

          opacity: loaded ? 1 : 0,
          transition: "opacity .4s",
        }}
      />
    </Box>
  );
};
