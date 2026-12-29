import {
  BlurBackground,
  DelayFade,
  FontIcon,
  ImageIcon,
  LinkButton,
  ProgressiveImage,
  Spinner,
} from "@/components";
import { useAppNavigate, useAppSelector, useColorSort } from "@/hooks";
import {
  Box,
  Stack,
  Typography,
  alpha,
  styled,
} from "@mui/material";

import { SVG_LOGO_URL } from "@/config";
import { colors } from "@/styles";

const navRoutes = [
  {
    title: "Home",
    icon: "zi-home",
    activeIcon: "zi-home-solid",
    to: "/",
  },
  {
    title: "Charts",
    icon: "fi-rr-chart-simple",
    activeIcon: "fi-sr-chart-simple",
    to: "/charts",
  },
  {
    title: "Saved",
    icon: "zi-saved",
    activeIcon: "zi-saved-solid",
    to: "/saved",
  },
];

const StyledLinkButton = styled(LinkButton)(({ theme }) =>
  theme.unstable_sx({
    px: 2.5,

    justifyContent: "left",
    gap: 2.5,
  })
);

export const NavBar = (): JSX.Element => {
  const navigate = useAppNavigate();

  const { queue, activeQueueIndex, loadingAudio } = useAppSelector(
    (state) => state.player
  );
  const playing = queue[activeQueueIndex];

  const { sortColors } = useColorSort(playing?.palette);

  return (
    <Stack px={1.5} height="100%">
      <Stack
        height={64}
        direction="row"
        alignItems="center"
        spacing={1.5}
        ml={1.25}
        onClick={() => navigate("/")}
        sx={{
          cursor: "pointer",
          ":hover": {
            "> h5": { textDecoration: "underline" },
          },
          zIndex: 2,
        }}
      >
        <ImageIcon src={SVG_LOGO_URL} size={32} />
        <Typography variant="h5" fontSize={28}>
          Music
        </Typography>
      </Stack>
      <Stack spacing={0.5}>
        {navRoutes.map((route) => {
          return (
            <StyledLinkButton
              key={route.title}
              to={route.to}
              sx={{}}
              activeProps={{
                variant: "translucent",
                sx: {
                  background: `linear-gradient(45deg, ${alpha(
                    colors.primary,
                    0.1
                  )} 40%, ${alpha("#35ade0", 0.1)})`,
                },
                children: (
                  <Box
                    display="flex"
                    flexDirection="row"
                    gap={2.5}
                    alignItems="center"
                    sx={{
                      background: `linear-gradient(45deg, ${colors.primary} 40%, #35ade0)`,
                      backgroundClip: "text",
                      WebkitTextFillColor: "transparent",
                      filter: "brightness(120%)",
                    }}
                  >
                    <FontIcon icon={route.activeIcon} />
                    <Typography variant="button">{route.title}</Typography>
                  </Box>
                ),
              }}
            >
              <FontIcon icon={route.icon} />
              {route.title}
            </StyledLinkButton>
          );
        })}
      </Stack>
      {playing && (
        <Box
          sx={{
            position: "relative",
            mt: "auto",
          }}
        >
          {!!playing.palette?.length && (
            <DelayFade in>
              <BlurBackground
                colors={sortColors(["area"]).map((color) => color.hex) || []}
                sx={{
                  position: "absolute",
                  zIndex: 0,
                }}
              />
            </DelayFade>
          )}

          <Box
            sx={{
              position: "relative",
              mb: "12px",
              borderRadius: 1 / 2,
              overflow: "hidden",
            }}
          >
            {/* the track is still loading: shown only if it takes a moment */}
            {loadingAudio && (
              <DelayFade
                in={!!loadingAudio}
                delay={1000}
                sx={{
                  position: "absolute",
                  inset: 0,

                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",

                  backdropFilter: "brightness(25%)",

                  zIndex: 2,
                }}
              >
                <Spinner size={40} />
              </DelayFade>
            )}
            <ProgressiveImage
              src={playing.thumbnails[playing.thumbnails.length - 1].url}
              sx={{
                display: "block",
                width: "100%",
                // keeps its space while the artwork loads (videos are wider)
                aspectRatio: `${playing.thumbnails[playing.thumbnails.length - 1].width} / ${playing.thumbnails[playing.thumbnails.length - 1].height}`,
                objectFit: "cover",
              }}
            />
          </Box>
        </Box>
      )}
    </Stack>
  );
};
