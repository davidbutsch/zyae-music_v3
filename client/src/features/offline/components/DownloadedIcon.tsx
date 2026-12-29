import { CircularProgress, SxProps } from "@mui/material";

import { FontIcon } from "@/components";
import { colors } from "@/styles";
import { useTrackDownload } from "../hooks";

/**
 * Next to a track's artists: downloaded (a solid arrow), downloading (a small spinner),
 * or waiting its turn (a faint arrow).
 */
export const DownloadedIcon = ({
  trackId,
  sx,
}: {
  trackId: string;
  sx?: SxProps;
}) => {
  const { status } = useTrackDownload(trackId);

  if (status == "downloaded")
    return (
      <FontIcon
        icon="fi-sr-arrow-circle-down"
        size={12}
        color={colors.primary}
        sx={{ display: "inline-block", mr: 0.75, verticalAlign: "-1px", ...sx }}
      />
    );
  if (status == "downloading")
    return (
      <CircularProgress
        size={10}
        thickness={6}
        sx={{ color: "text.secondary", mr: 0.75, verticalAlign: "-1px", ...sx }}
      />
    );
  // waiting its turn
  if (status == "queued")
    return (
      <FontIcon
        icon="fi-rr-download"
        size={11}
        sx={{ display: "inline-block", mr: 0.75, opacity: 0.5, ...sx }}
      />
    );
  return null;
};
