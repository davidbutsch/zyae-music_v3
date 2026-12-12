import { MenuHeader, OptionItem, OptionsList } from "@/features/menus";
import { PlaylistPicker } from "@/features/playlists/components/PlaylistPicker";
import { useAppDispatch, useAppNavigate } from "@/hooks";
import { useRef } from "react";

import { FontIcon } from "@/components";
import { downloadTrack } from "@/utils";
import { ArtistText } from "@/features/artists";
import { useMenu } from "@/features/menus/hooks/useMenu";
import { useNotification } from "@/providers";
import { addToQueue } from "@/stores";
import { useRadio } from "@/features/player";
import { IconButton } from "@mui/material";
import {
  downloadTrackOffline,
  removeTrackDownload,
  useOffline,
  useTrackDownload,
} from "@/features/offline";
import { Track } from "..";

export const TrackOptionsButton = ({ track }: { track?: Track }) => {
  const navigate = useAppNavigate();
  const dispatch = useAppDispatch();

  const trackOptionsMenu = useMenu();
  const artistsMenu = useMenu();
  const playlistMenu = useMenu();
  // the playlist drawer opens next to this button once this menu has closed
  const buttonRef = useRef<HTMLButtonElement>(null);

  const { setNotification } = useNotification();
  const { startRadio } = useRadio();
  const download = useTrackDownload(track?.id);
  const offline = useOffline();

  const artistsOptions =
    track?.artists.map((artist) => ({
      icon: "fi-rs-user-music",
      title: artist.name,
      onClick: () => {
        navigate(`../../artist/${artist.id}`);
      },
    })) || [];

  const trackOptions: OptionItem[] = [
    {
      icon: "zi-save",
      title: "Add to playlist",
      onClick: () => {
        if (buttonRef.current) playlistMenu.openAt(buttonRef.current);
      },
      disabled: !track,
    },
    {
      icon: "fi-rr-plus",
      title: "Add to queue",
      onClick: () => {
        if (track) {
          setNotification({
            message: "Added to queue",
            thumbnail: track.thumbnails[0].url,
          });
          dispatch(addToQueue([track]));
        }
      },
    },
    {
      icon: "fi-rr-broadcast-tower",
      title: "Start radio",
      onClick: () => {
        if (!track) return;
        // it takes a few seconds to make: say it is coming
        setNotification({
          message: `Starting ${track.title} Radio`,
          icon: "fi-rr-broadcast-tower",
        });
        startRadio(track);
      },
      disabled: !track,
    },
    {
      icon: "fi-rs-record-vinyl",
      title: "Go to album",
      onClick: () => {
        navigate(`../../album/${track?.album?.id}`);
      },
      disabled: Boolean(!track?.album),
    },
    {
      icon: "fi-rs-user-music",
      title: "Go to artist",
      onClick: (e) => {
        if (track?.artists.length == 1) artistsOptions[0]?.onClick();
        else artistsMenu.open(e);
      },
    },
    // for offline use; with an album or playlist it goes with them
    download.own
      ? {
          icon: "fi-rr-trash",
          title: "Remove download",
          onClick: () => {
            if (!track) return;
            removeTrackDownload(track.id);
            setNotification({
              message: "Download removed",
              thumbnail: track.thumbnails[0].url,
            });
          },
        }
      : {
          icon: "fi-rr-download",
          title: download.status == "downloaded" ? "Downloaded" : "Download",
          disabled: !track || offline || download.status == "downloaded",
          onClick: () => {
            if (!track) return;
            downloadTrackOffline(track);
            setNotification({
              message: "Downloading",
              thumbnail: track.thumbnails[0].url,
            });
          },
        },
    // the audio file itself, to keep outside the app
    {
      icon: "fi-rr-file-download",
      title: "Save as file",
      disabled: offline,
      onClick: () => {
        downloadTrack(track);
      },
    },
    {
      icon: "zi-share",
      title: "Share",
      onClick: () => {
        setNotification({
          message: "Not implemented",
          icon: "fi-rr-exclamation",
        });
      },
    },
  ];

  return (
    <>
      <artistsMenu.Element {...artistsMenu.elementProps}>
        <OptionsList variant="sheet" items={artistsOptions || []} />
      </artistsMenu.Element>
      <trackOptionsMenu.Element
        {...trackOptionsMenu.elementProps}
        header={
          <MenuHeader
            head={track?.title}
            sub={`Track • ${ArtistText({ artists: track?.artists })}`}
            thumbnail={track?.thumbnails[0].url}
          />
        }
      >
        <OptionsList variant="sheet" items={trackOptions} />
      </trackOptionsMenu.Element>
      <PlaylistPicker track={track} menu={playlistMenu} />
      <IconButton
        ref={buttonRef}
        onClick={(e) => {
          e.stopPropagation();
          trackOptionsMenu.open(e);
        }}
      >
        <FontIcon icon="fi-rr-menu-dots-vertical" />
      </IconButton>
    </>
  );
};
