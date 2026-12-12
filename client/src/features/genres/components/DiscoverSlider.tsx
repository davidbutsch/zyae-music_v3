import { CardSlider } from "@/components";
import { Card } from "@/components/misc/List/CardView";
import { GenericCard } from "@/types";
import { useAppNavigate } from "@/hooks";

/**
 * A genre's Discover section: playlists tuned to the user from the genre's featured
 * playlists.
 */
export const DiscoverSlider = ({
  title,
  items,
  moreUrl,
}: {
  title: string;
  items: GenericCard[];
  /** the genre's page, from the home page */
  moreUrl?: string;
}) => {
  const navigate = useAppNavigate();

  return (
    <CardSlider title={title} moreUrl={moreUrl}>
      {items.map((item) => (
        <Card
          key={item.id}
          item={item}
          elementProps={{
            onClick: () => navigate(`/${item.type}/${item.id}`),
            sx: {
              // as wide as the other rows' cards
              width: {
                xs: "calc(calc(100% - 16px) / 2.075)",
                sm: "calc(calc(100% - 32px) / 3)",
                md: "calc(calc(100% - 48px) / 4)",
                lg: "calc(calc(100% - 64px) / 5)",
                xl: "calc(calc(100% - 80px) / 6)",
              },
              maxWidth: "none",
            },
          }}
        />
      ))}
    </CardSlider>
  );
};
