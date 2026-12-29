import { Box, Typography, useMediaQuery } from "@mui/material";
import { GenreCard, useGenres } from "@/features/genres";

import { ProgressiveImage, RowHeader } from "@/components";
import { theme } from "@/styles";
import { useAppNavigate } from "@/hooks";

/**
 * The genre pictures are the app's own files: a path without its leading slash would be
 * looked up under the page's path (/explore/images/...) and miss.
 */
const imageUrl = (url = "") =>
  /^(https?:|data:|\/)/.test(url) ? url : `/${url}`;

type GenresProps = {
  title?: string;
  moreUrl?: string;
  genres?: GenreCard[];
};

export const GenreCards = ({ title, moreUrl, genres }: GenresProps) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const navigate = useAppNavigate();

  const { data } = useGenres({ enabled: !genres });

  return (
    <RowHeader
      title={title}
      buttons={
        moreUrl
          ? [
              {
                title: "More",
                onClick: () => navigate(moreUrl),
              },
            ]
          : []
      }
    >
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: `repeat(${xs ? 2 : 3}, 1fr)`,
          gridTemplateRows: "repeat(2, 1fr)",
          gap: 1.5,
        }}
      >
        {(genres || data || []).map((genre) => (
          <Box
            key={genre.params}
            onClick={() => navigate(`/genres/${genre.params}`)}
            sx={{
              position: "relative",

              height: { xs: 100, md: 150 },

              display: "flex",
              justifyContent: "center",
              alignItems: "center",

              borderRadius: 1 / 2,

              overflow: "hidden",

              zIndex: 1,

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
            {/* an <img>, not a CSS background: it starts loading as soon as the
                tile is drawn, and shows a skeleton then fades in rather than popping */}
            <Box
              sx={{ position: "absolute", inset: 0, opacity: 0.6, zIndex: -1 }}
            >
              <ProgressiveImage
                src={imageUrl(genre.thumbnails[0]?.url)}
                alt=""
                decoding="async"
                draggable={false}
                sx={{
                  display: "block",
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                }}
              />
            </Box>
            <Typography fontSize={{ xs: 16, sm: 18 }} fontWeight={500}>
              {genre.title}
            </Typography>
            {genre.sub && (
              <Typography
                fontSize={{ xs: 12, sm: 13 }}
                color="text.secondary"
                sx={{ position: "absolute", bottom: 8 }}
              >
                {genre.sub}
              </Typography>
            )}
          </Box>
        ))}
      </Box>
    </RowHeader>
  );
};
