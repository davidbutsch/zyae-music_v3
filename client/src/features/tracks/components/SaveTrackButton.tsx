import { SxProps } from "@mui/material";
import { useRef } from "react";

import { FontIcon, IconButton } from "@/components";
import { useMenu } from "@/features/menus/hooks/useMenu";
import { useAddToPlaylist } from "@/features/playlists/api";
import { PlaylistPicker } from "@/features/playlists/components/PlaylistPicker";
import { useAppSelector } from "@/hooks";
import { useRequireAuth } from "@/features/auth/hooks";

import { Track } from "..";
import { useTrackInPlaylists } from "../hooks";

/**
 * Saves a track to Saved Tracks; once saved, it opens the drawer for choosing
 * which playlists the track is in.
 */
export const SaveTrackButton = ({
  track,
  iconSize,
  className,
  sx,
  iconSx,
}: {
  track: Track;
  iconSize?: number;
  className?: string;
  sx?: SxProps;
  iconSx?: SxProps;
}) => {
  const user = useAppSelector((state) => state.user);
  const { promptSignIn } = useRequireAuth();
  const playlistMenu = useMenu();
  const buttonRef = useRef<HTMLButtonElement>(null);
  // "Change" on the notification picks other playlists for the track just saved
  const saveMutation = useAddToPlaylist(user?.tracksId ?? "", {
    label: "Change",
    onClick: () => {
      if (buttonRef.current) playlistMenu.openAt(buttonRef.current);
    },
  });
  // filled when the track is in Saved Tracks or any of the user's playlists
  const saved = useTrackInPlaylists(track.id);

  return (
    <>
      <PlaylistPicker track={track} menu={playlistMenu} />
      <IconButton
        ref={buttonRef}
        className={className}
        sx={sx}
        onClick={(e) => {
          e.stopPropagation();
          if (!user?.tracksId) promptSignIn();
          else if (!saved) saveMutation.mutate(track);
          else playlistMenu.open(e);
        }}
      >
        <FontIcon
          icon={saved ? "zi-saved-solid" : "zi-save"}
          size={iconSize}
          sx={iconSx}
        />
      </IconButton>
    </>
  );
};
