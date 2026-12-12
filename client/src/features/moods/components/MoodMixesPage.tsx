import {
  Content,
  DelayFade,
  FontIcon,
  LoadingBubbles,
  LoadingBubblesPage,
  MobileHeader,
} from "@/components";
import { Button, Stack, Typography, useMediaQuery } from "@mui/material";
import { useMoodMixes, usePickMood } from "../api";

import { PlaylistCards } from "@/features/playlists";
import { theme } from "@/styles";
import { useParams } from "react-router-dom";

const MoodMixesContent = ({ params }: { params: string }) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));
  const { data: mood } = useMoodMixes(params);
  const pickMutation = usePickMood();

  if (!mood) return <LoadingBubblesPage />;

  return (
    <DelayFade in sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <Stack direction="row">
        <Button
          fullWidth={xs}
          sx={{ px: 2, gap: 1.5 }}
          variant="translucent"
          disabled={pickMutation.isLoading}
          onClick={() =>
            pickMutation.mutate({ params, picked: !mood.followed })
          }
        >
          <FontIcon icon={mood.followed ? "fi fi-rr-check" : "fi fi-rr-plus"} />
          {mood.followed ? "Following" : "Follow"}
        </Button>
      </Stack>
      {mood.mixes.length > 0 && (
        // their names are on their covers
        <PlaylistCards playlists={mood.mixes} carousel={false} hideTitles />
      )}
      {mood.building ? (
        <Stack alignItems="center" gap={2} pt={mood.mixes.length ? 0 : "10vh"}>
          <LoadingBubbles />
          <Typography color="text.secondary">
            Making your {mood.title} mixes…
          </Typography>
        </Stack>
      ) : (
        !mood.mixes.length && (
          <Typography color="text.secondary">
            Follow {mood.title} to get mixes of it made for you.
          </Typography>
        )
      )}
    </DelayFade>
  );
};

/** A mood's mixes, made for the user from the rows of its YouTube Music page. */
export const MoodMixesPage = () => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));
  const { params } = useParams();
  const { data: mood } = useMoodMixes(params || "");

  if (!params) return null;
  const title = mood?.title || "";

  return (
    <Content
      sx={{
        position: "relative",
        pt: xs
          ? "calc(48px + 8px + env(safe-area-inset-top)) !important"
          : undefined,
      }}
    >
      {xs ? (
        <MobileHeader head={title} fadeTrigger={{ y: 1 }} />
      ) : (
        <Typography fontSize={{ xs: 24, sm: 32 }} fontWeight={500} sx={{ mb: 3 }}>
          {title}
        </Typography>
      )}
      <MoodMixesContent params={params} />
    </Content>
  );
};
