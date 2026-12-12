import { CardView } from "./CardView";
import { GenericCard } from "@/types";
import { ListView } from "./ListView";
import { MouseEventHandler, ReactNode } from "react";
import { StackProps } from "@mui/material";
import { useNavigate } from "react-router-dom";
import { useQueue } from "@/features/player";
import { Track, TrackOptionsButton } from "@/features/tracks";

export type ItemOptions = {
  buttons?: {
    icon: string;
    size?: number;
    onClick?: MouseEventHandler<HTMLButtonElement>;
  }[];
  /** shown in place of the buttons, such as a track's options menu */
  menu?: ReactNode;
};

/** A track result as a track (for playing it and for its options menu). */
export const cardToTrack = (item: GenericCard): Track => ({
  id: item.id,
  title: item.title,
  thumbnails: item.thumbnails,
  artists: item.artists?.length
    ? item.artists
    : [
        {
          id: null,
          name: item.sub.slice(8),
        },
      ],
  album: item.album,
  isAvailable: true,
  isExplicit: item.isExplicit,
});

type ListOptions = {
  items?: GenericCard[];
  view?: "cards" | "list";
  elementProps?: (item: GenericCard) => StackProps;
  itemOptions?: (item: GenericCard) => ItemOptions;
};

export const List = ({
  items = [],
  view = "list",
  elementProps,
  itemOptions,
}: ListOptions) => {
  const navigate = useNavigate();

  const { playQueue } = useQueue();

  const defaultElementProps = (item: GenericCard): StackProps => {
    return {
      onClick: () =>
        item.type == "track"
          ? playQueue(cardToTrack(item))
          : navigate(`../../${item.type}/${item.id}`),

      ...(item.type == "artist" && {
        sx: {
          textAlign: view == "cards" ? "center" : "inherit",
          "> img": {
            borderRadius: "100% !important",
          },
        },
      }),

      ...(elementProps && elementProps(item)),
    };
  };

  const defaultItemOptions = (item: GenericCard): ItemOptions => {
    return {
      ...(item.type == "track" && {
        menu: <TrackOptionsButton track={cardToTrack(item)} />,
      }),
    };
  };

  if (view == "list")
    return (
      <ListView
        items={items}
        elementProps={defaultElementProps}
        itemOptions={itemOptions || defaultItemOptions}
      />
    );
  else
    return (
      <CardView
        items={items}
        elementProps={defaultElementProps}
        itemOptions={itemOptions || defaultItemOptions}
      />
    );
};
