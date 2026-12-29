import {
  Stack,
  SxProps,
  Typography,
  alpha,
  useMediaQuery,
} from "@mui/material";
import { useColorSort, useScroll } from "@/hooks";

import { BlurBackground } from "./BlurBackground";
import { CoverBanner } from "./CoverBanner";
import { Palette } from "@/types";
import { ProgressiveImage } from "../elements/ProgressiveImage";
import React from "react";
import { theme } from "@/styles";

/**
 * The head of an album, playlist or artist page. On phones: the cover spans the top
 * of the page, with the title, its subtext and the pills on its faded bottom edge.
 * Elsewhere: the cover beside the title, over a blur of the cover's colours.
 */
export const CollectionHead = ({
  cover,
  banner,
  title,
  titleSize,
  palette,
  sub,
  details,
  coverSx,
  children,
}: {
  /** the cover, largest available */
  cover: string;
  /** on phones, the art across the top instead of the cover, when there is one */
  banner?: string;
  title: string;
  /** phones: the title's font size, in pixels (larger for artists) */
  titleSize?: number;
  palette?: Palette;
  /** the line under the title */
  sub?: React.ReactNode;
  /** a further line under it (counts, durations), wider screens only */
  details?: React.ReactNode;
  coverSx?: SxProps;
  /** under the text: the pills, and anything after them */
  children?: React.ReactNode;
}) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const { y } = useScroll();

  const { sortColors } = useColorSort(palette);

  if (xs)
    return (
      <CoverBanner src={banner || cover} title={title} titleSize={titleSize}>
        {sub && (
          <Typography
            component="div"
            sx={{ color: alpha("#fff", 0.7), mt: -0.5 }}
          >
            {sub}
          </Typography>
        )}
        {children}
      </CoverBanner>
    );

  return (
    <Stack
      direction="row"
      alignItems="center"
      gap={5}
      sx={{
        pt: "calc(env(safe-area-inset-top))",
      }}
    >
      <BlurBackground
        colors={sortColors(["area"]).map((color) => color.hex)}
        sx={{
          position: "absolute",
          top: 0,
          left: 0,
          width: "100%",

          mask: "linear-gradient(#fff, transparent)",
          opacity: 0.25,
        }}
        style={{ height: `calc(60vh - ${y}px)` }}
      />
      <ProgressiveImage
        src={cover}
        sx={{
          position: "relative",
          width: { sm: 192, md: 224, lg: 256 },
          height: { sm: 192, md: 224, lg: 256 },
          borderRadius: 1 / 2,
          aspectRatio: "1 / 1",
          ...coverSx,
        }}
      />
      <Stack position="relative" maxWidth="50%" width="100%" gap={2}>
        <Typography
          variant="h4"
          fontSize={{ xs: 24, sm: 32, md: 40, xl: 48 }}
          fontWeight={500}
          sx={{
            whiteSpace: "nowrap",
            textOverflow: "ellipsis",
            overflow: "hidden",

            "@supports(-webkit-line-clamp: 2)": {
              whiteSpace: "initial",
              display: "-webkit-box",
              WebkitLineClamp: "2",
              WebkitBoxOrient: "vertical",
            },
          }}
        >
          {title}
        </Typography>
        {sub && (
          <Typography component="div" color="text.secondary">
            {sub}
          </Typography>
        )}
        {details && (
          <Typography color="text.secondary" mt={-2}>
            {details}
          </Typography>
        )}
        {children}
      </Stack>
    </Stack>
  );
};
