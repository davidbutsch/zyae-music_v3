import { Button } from "@mui/material";
import { FontIcon } from "@/components";
import { useShare } from "@/hooks";

/** Shares the page's link (see useShare). */
export const ShareButton = ({
  title,
  thumbnail,
}: {
  title: string;
  thumbnail?: string;
}) => {
  const share = useShare();

  return (
    <Button
      sx={{ px: 2, gap: 1.5 }}
      variant="translucent"
      onClick={() => share({ title, thumbnail })}
    >
      <FontIcon icon="zi-share" />
      Share
    </Button>
  );
};
