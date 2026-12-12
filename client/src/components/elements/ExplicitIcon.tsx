import { Box, SxProps } from "@mui/material";

/** The "explicit" mark: a filled rounded block with the E cut out of it. */
export const ExplicitIcon = ({
  size = 11,
  sx,
}: {
  size?: number;
  sx?: SxProps;
}) => (
  <Box
    component="span"
    role="img"
    aria-label="Explicit"
    sx={{
      display: "inline-flex",
      verticalAlign: "-0.1em",
      flexShrink: 0,
      opacity: 0.6,
      ...sx,
    }}
  >
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M3 0h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3V3a3 3 0 0 1 3-3z M5.5 4h5v1.75h-3.25v1.375h3v1.75h-3v1.375h3.25V12h-5z"
      />
    </svg>
  </Box>
);
