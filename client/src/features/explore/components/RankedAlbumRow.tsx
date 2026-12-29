import { Box, Stack, Typography, useMediaQuery } from "@mui/material";
import { FontIcon, ProgressiveImage, ShyParent } from "@/components";
import { colors, theme } from "@/styles";

import { TopAlbum } from "../types";
import { useAppNavigate } from "@/hooks";

/** how the album moved on the chart since it was last ranked */
const TREND = {
  up: { icon: "fi fi-rr-caret-up", color: colors.primary, label: "Up" },
  down: { icon: "fi fi-rr-caret-down", color: colors.error, label: "Down" },
  neutral: { icon: "fi fi-rr-minus-small", color: "text.disabled", label: "No change" },
};

export const RankedAlbumRow = ({ album }: { album: TopAlbum }) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const navigate = useAppNavigate();
  const trend = TREND[album.trend] || TREND.neutral;

  return (
    <ShyParent
      onClick={() => navigate(`/album/${album.id}`)}
      sx={{
        py: 1,

        "&:not(&:last-child)": {
          borderBottom: "1px solid rgba(255,255,255,.05)",
        },
      }}
    >
      <Stack
        direction="row"
        alignItems="center"
        sx={{
          cursor: "pointer",
          ...(xs
            ? {
                "&:active": {
                  transform: "scale(.975)",
                  opacity: 0.5,
                },
              }
            : {
                "&:hover": {
                  opacity: 0.75,
                },
              }),

          transition: ".3s",
        }}
      >
        <Typography
          align="center"
          fontWeight={500}
          fontSize={14}
          color="text.secondary"
          sx={{ width: 24, mr: 1, flexShrink: 0 }}
        >
          {album.rank}
        </Typography>
        <ProgressiveImage
          src={album.thumbnails[0].url}
          sx={{
            height: { xs: 56, sm: 64 },
            minWidth: { xs: 56, sm: 64 },
            borderRadius: 1 / 2,
          }}
        />
        <Box
          ml={1.5}
          sx={{
            overflow: "hidden",
            "& p, h6": {
              overflow: "hidden",
              whiteSpace: "nowrap",
              textOverflow: "ellipsis",
            },
          }}
        >
          <Typography fontWeight={500}>{album.title}</Typography>
          <Typography variant="subtitle2" color="text.secondary">
            {album.sub}
          </Typography>
        </Box>

        <FontIcon
          icon={trend.icon}
          size={20}
          color={trend.color}
          aria-label={trend.label}
          title={trend.label}
          sx={{ ml: "auto", pl: 1.5, mr: 1, flexShrink: 0 }}
        />
      </Stack>
    </ShyParent>
  );
};
