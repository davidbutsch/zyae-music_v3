import { Stack, Typography } from "@mui/material";

import { BannerImage } from "../elements/BannerImage";
import React from "react";
import { hiResThumbnail } from "@/utils";

/**
 * The head of an album or playlist on phones, laid out like an artist's: the cover
 * spans the top of the page, and the title, its details and the pills sit on its
 * faded bottom edge, aligned to the left.
 */
export const CoverBanner = ({
  src,
  title,
  titleSize = 32,
  children,
}: {
  src: string;
  title: string;
  /** the title's font size, in pixels */
  titleSize?: number;
  /** under the title: its subtitle, the pills */
  children?: React.ReactNode;
}) => (
  // one block: the page lays its parts out with gaps between them
  <Stack sx={{ mb: 4 }}>
    <BannerImage
      src={hiResThumbnail(src)}
      height={47.5}
      soft
      sx={{
        height: "47.5vh",
        // the page's top padding (room for the header) is the banner's
        mt: "-48px",
      }}
    />
    <Stack
      gap={1}
      sx={{
        position: "relative",
        mt: -10,
      }}
    >
      <Typography
        variant="h4"
        fontSize={titleSize}
        fontWeight={500}
        sx={{
          color: "#fff",
          // readable over a bright picture
          textShadow: "0 1px 12px rgba(0,0,0,.45)",
          lineHeight: 1.15,
          display: "-webkit-box",
          WebkitLineClamp: "2",
          WebkitBoxOrient: "vertical",
          overflow: "hidden",
        }}
      >
        {title}
      </Typography>
      {children}
    </Stack>
  </Stack>
);
