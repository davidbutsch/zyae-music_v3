import { LinkButton, ProgressiveImage } from "@/components";
import {
  Box,
  Stack,
  Typography,
  alpha,
  darken,
  useMediaQuery,
} from "@mui/material";

import { theme } from "@/styles";
import { useState } from "react";
import { chooseGuestHomeAccent } from "../helpers";
import { signInWithGoogle } from "@/features/auth";

export const GuestHome = () => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const [accent] = useState(chooseGuestHomeAccent());

  return (
    <Stack direction={xs ? "column" : "row"} gap={5}>
      {!xs && (
        <Box
          sx={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,

            background: `linear-gradient(135deg, ${accent.color}15, transparent 75%)`,
          }}
        />
      )}

      <Stack pt={{ xs: 0, sm: "10vh" }} width={{ sm: "60%" }}>
        <Typography
          variant={"h2"}
          fontSize={xs ? 34 : 56}
          fontWeight={400}
          height="fit-content"
          color={accent.color}
          letterSpacing={"-1px"}
          zIndex={1}
        >
          Free and Unlimited Music Streaming
        </Typography>
        <Typography
          variant={"subtitle1"}
          height="fit-content"
          mt={2}
          color={accent.color}
          sx={{
            opacity: 0.7,
          }}
          zIndex={1}
        >
          Developed by David Butsch. Archived in 2023. Revived in 2026!
        </Typography>

        <Stack direction="row" gap={1.5} mt={2.5}>
          <LinkButton
            variant="contained"
            sx={{
              px: 2,
              width: "fit-content",

              bgcolor: accent.color,

              "&:hover": {
                bgcolor: darken(accent.color, 0.32),
              },
            }}
            to={""}
            onClick={signInWithGoogle}
          >
            Get started
          </LinkButton>

          <LinkButton
            variant="outlined"
            sx={{
              px: 2,
              width: "fit-content",

              bgcolor: alpha(accent.color, 0.08),
              color: accent.color,

              borderColor: alpha(accent.color, 0.24),
              backdropFilter: "blur(24px)",

              "&:hover": {
                bgcolor: alpha(accent.color, 0.24),
              },
            }}
            to={`https://github.com/davidbzyae/zyae-music_v3`}
          >
            Github
          </LinkButton>
        </Stack>
      </Stack>
      {xs ? (
        // A pinned backdrop, positioned by CSS alone: the browser composites it,
        // so scrolling and iOS overscroll bounce never make it lag or jump.
        <Box
          aria-hidden
          sx={{
            position: "fixed",
            inset: 0,
            overflow: "hidden",
            pointerEvents: "none",
            zIndex: -1,
          }}
        >
          <ProgressiveImage
            src={accent.gridImageUrl}
            sx={{
              position: "absolute",
              top: 0,
              left: "50%",
              width: "125vw",
              transform: "translateX(-50%) rotate(15deg)",
              mask: "linear-gradient(135deg, transparent 10%, rgba(0, 0, 0, 1))",
            }}
          />
        </Box>
      ) : (
        <Box position="relative" width="40%" height="60vh">
          <ProgressiveImage
            src={accent.gridImageUrl}
            sx={{
              position: "absolute",
              top: "50%",
              left: "50%",
              height: "250%",
              transform: "translate(-15vw, -50%) rotate(15deg)",
            }}
          />
        </Box>
      )}
    </Stack>
  );
};
