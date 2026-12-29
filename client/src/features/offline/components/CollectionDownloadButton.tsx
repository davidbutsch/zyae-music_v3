import { Box, Button, CircularProgress } from "@mui/material";

import type { Album } from "@/features/albums";
import type { Playlist } from "@/features/playlists";
import { FontIcon } from "@/components";
import { MenuHeader, OptionItem, OptionsList } from "@/features/menus";
import { useMenu } from "@/features/menus/hooks/useMenu";
import { useNotification } from "@/providers";
import { useRequireAuth } from "@/features/auth/hooks";
import { colors } from "@/styles";
import {
  downloadCollection,
  removeCollectionDownload,
} from "../downloads";
import { useCollectionDownload, useOffline } from "../hooks";

type Item = Album | Playlist;
type ItemType = "album" | "playlist";

/** Downloading an album or playlist, and taking the download off: for its options menu. */
export const useCollectionDownloadOption = (
  item: Item | undefined,
  type: ItemType
): OptionItem => {
  const progress = useCollectionDownload(item?.id);
  const offline = useOffline();
  const { setNotification } = useNotification();
  const { requireAuth } = useRequireAuth();

  if (progress)
    return {
      icon: "fi-rr-trash",
      title: "Remove download",
      onClick: () => {
        if (!item) return;
        removeCollectionDownload(item.id);
        setNotification({ message: "Download removed", icon: "fi-rr-trash" });
      },
    };
  return {
    icon: "fi-rr-download",
    title: "Download",
    disabled: !item || offline,
    // downloads are for signed-in users
    onClick: requireAuth(() => {
      if (!item) return;
      downloadCollection(item, type);
      setNotification({
        message: `Downloading ${item.title}`,
        icon: "fi-rr-download",
      });
    }),
  };
};

/**
 * The album's or playlist's download pill, beside Shuffle: "Download", then a ring
 * filling as its tracks arrive ("Downloading"), then a solid arrow ("Downloaded"). Once
 * downloaded it opens a menu to take the download off.
 */
export const CollectionDownloadButton = ({
  item,
  type,
}: {
  item: Item;
  type: ItemType;
}) => {
  const progress = useCollectionDownload(item.id);
  const option = useCollectionDownloadOption(item, type);
  const menu = useMenu();

  const complete = !!progress && progress.done >= progress.total;
  const downloading = !!progress && !complete;

  return (
    <>
      <menu.Element
        {...menu.elementProps}
        header={
          <MenuHeader
            head={item.title}
            sub={
              progress
                ? `${progress.done} of ${progress.total} tracks downloaded${
                    progress.failed ? ` • ${progress.failed} couldn't be` : ""
                  }`
                : undefined
            }
            thumbnail={item.thumbnails[0]?.url}
          />
        }
      >
        <OptionsList variant="sheet" items={[option]} />
      </menu.Element>
      <Button
        variant="translucent"
        disabled={option.disabled}
        onClick={(e) => (progress ? menu.open(e) : option.onClick(e))}
        sx={{ px: 2, gap: 1.5, flexShrink: 0 }}
      >
        {/* the icon, or a ring filling as the tracks arrive */}
        <Box
          sx={{
            position: "relative",
            width: 16,
            height: 16,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {downloading ? (
            <CircularProgress
              variant="determinate"
              value={Math.max(4, (progress.done / (progress.total || 1)) * 100)}
              size={16}
              thickness={5}
              sx={{ color: colors.primary }}
            />
          ) : (
            <FontIcon
              icon={complete ? "fi-sr-arrow-circle-down" : "fi-rr-download"}
              color={complete ? colors.primary : undefined}
              size={16}
            />
          )}
        </Box>
        {complete ? "Downloaded" : downloading ? "Downloading" : "Download"}
      </Button>
    </>
  );
};
