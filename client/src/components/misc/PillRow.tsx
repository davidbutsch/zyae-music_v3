import { Box, SxProps, useMediaQuery } from "@mui/material";

import React from "react";
import { theme } from "@/styles";

/**
 * A row of pill buttons that scrolls sideways when they do not fit. On phones it runs
 * to the screen's edges (out through the page's padding) and is centred while it fits,
 * unless `align` is "start".
 */
export const PillRow = ({
  children,
  align = "center",
  sx,
  rowRef,
}: {
  children: React.ReactNode;
  align?: "center" | "start";
  sx?: SxProps;
  /** the row of pills (inside the scroll box: its parent) */
  rowRef?: React.Ref<HTMLDivElement>;
}) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  return (
    <Box
      sx={{
        overflowX: "auto",
        scrollbarWidth: "none",
        "::-webkit-scrollbar": { display: "none" },
        overscrollBehaviorX: "contain",
        // the page's padding on phones (see Content)
        mx: { xs: -2, sm: 0 },
        // room for the pills' shadows, which would be cut off by the scroll box
        my: -1,
        ...sx,
      }}
    >
      <Box
        ref={rowRef}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1.5,
          width: "max-content",
          // centred while it fits; once it scrolls, it starts at the left edge
          mx: xs && align == "center" ? "auto" : 0,
          px: { xs: 2, sm: 0 },
          py: 1,
          "& > *": { flexShrink: 0 },
        }}
      >
        {children}
      </Box>
    </Box>
  );
};
