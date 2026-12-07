import { Box, Stack, Typography, useMediaQuery } from "@mui/material";
import { FontIcon, ProgressiveImage, ShyParent } from "@/components";
import { colors, theme } from "@/styles";

import { AlbumRowProps } from "./ExplorePage";
import { useAppNavigate } from "@/hooks";

export const RankedAlbumRow = ({ album }: AlbumRowProps) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const navigate = useAppNavigate();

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
        <ProgressiveImage
          src={album.thumbnails[0].url}
          sx={{
            height: { xs: 56, sm: 64 },
            borderRadius: 1 / 2,
          }}
        />
        <Box
          ml={1.5}
          sx={{
            cursor: "pointer",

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

        <Typography
          fontSize={12}
          sx={{
            ml: "auto",
            mr: 1,
            color: album.trend == "up" ? colors.primary : colors.error,
          }}
        >
          {album.trend == "up" ? "+1" : "-1"}
        </Typography>
        <FontIcon
          icon={
            album.trend == "up"
              ? "fi fi-rr-angle-small-up"
              : "fi fi-rr-angle-small-down"
          }
          size={24}
          color={album.trend == "up" ? colors.primary : colors.error}
        />
      </Stack>
    </ShyParent>
  );
};
