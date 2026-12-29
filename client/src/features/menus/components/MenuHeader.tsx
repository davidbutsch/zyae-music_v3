import { Box, Typography, useMediaQuery } from "@mui/material";
import { FontIcon, IconButton, ProgressiveImage } from "@/components";

import { theme } from "@/styles";

export type MenuHeaderOptions = {
  type?: "artist" | "album" | "playlist";
  thumbnail?: string;
  head?: string;
  sub?: string;
  onClose?: () => any;
};

export const MenuHeader = ({
  type,
  thumbnail,
  head,
  sub,
  onClose,
}: MenuHeaderOptions) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  return (
    <Box
      sx={{
        mx: -2,
        px: 2,
        pb: xs ? 0 : 1.5,

        display: "flex",
        alignItems: "center",

        borderBottom: xs ? "none" : "1px solid rgba(255,255,255,.05)",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1.5,
          // the text takes what is left, so the close button always fits
          flex: 1,
          minWidth: 0,
        }}
      >
        {Boolean(thumbnail) && (
          <ProgressiveImage
            src={thumbnail!}
            height={48}
            sx={{
              // a square box: a video's wide picture is shrunk to fit inside it
              width: 48,
              minWidth: 48,
              objectFit: "contain",
              borderRadius: type == "artist" ? "100%" : "4px",
            }}
          />
        )}
        <Box
          textAlign="left"
          sx={{
            flex: 1,
            minWidth: 0,

            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          <Typography
            fontSize={xs ? 16 : 22}
            fontWeight={500}
            sx={{
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {head}
          </Typography>
          <Typography
            fontSize={14}
            noWrap
            color="rgba(255, 255, 255, .64)"
            sx={{
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {sub}
          </Typography>
        </Box>
      </Box>
      <IconButton
        // closes the surrounding sheet/dialog through its closeOnClickOption handler
        id="closeOnClickOption"
        onClick={onClose}
        variant="translucent"
        sx={{
          ml: 1.5,
          flexShrink: 0,
          height: "32px",
          width: "32px",
        }}
      >
        <FontIcon icon="fi-sr-cross-small" size={22} />
      </IconButton>
    </Box>
  );
};
