import { Content, FontIcon, MobileNavHeader } from "@/components";
import { Stack, Typography, useMediaQuery } from "@mui/material";

import { useAppSelector } from "@/hooks";
import { theme } from "@/styles";
import { JSX } from "react";
import { GuestHome } from "./GuestHome";
import { UserHome } from "./UserHome";
import { Downloads, useOffline } from "@/features/offline";

/** Offline, the home page is what can play: the downloads. */
const OfflineHome = () => (
  <Stack gap={3}>
    <Stack direction="row" alignItems="center" gap={1.5}>
      <FontIcon icon="fi-rr-wifi-slash" size={20} />
      <Typography fontSize={20} fontWeight={500}>
        You're offline
      </Typography>
    </Stack>
    <Downloads />
  </Stack>
);

export const HomeContent = ({ loggedIn }: { loggedIn: boolean }) => {
  const offline = useOffline();
  if (offline) return <OfflineHome />;
  if (!loggedIn) return <GuestHome />;
  return <UserHome />;
};

export const HomePage = (): JSX.Element => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const user = useAppSelector((state) => state.user);
  const offline = useOffline();

  return (
    <Content
      sx={{
        pt: {
          xs: "calc(48px + 40px + 40px + env(safe-area-inset-top))",
          sm: 4,
        },
        height: "100%",

        overflow: !Boolean(user) && !offline ? "hidden" : "inherit",
      }}
    >
      {xs ? (
        <MobileNavHeader head="Home" fadeTrigger={{ y: 48 }} />
      ) : (
        <Typography
          fontSize={{ xs: 24, sm: 32 }}
          fontWeight={500}
          sx={{
            mb: 5,

            whiteSpace: "nowrap",
            textOverflow: "ellipsis",
            overflow: "hidden",

            "@supports(-webkit-line-clamp: 2)": {
              whiteSpace: "initial",
              display: "-webkit-box",
              WebkitLineClamp: "2",
              WebkitBoxOrient: "vertical",
            },
          }}
        ></Typography>
      )}
      <HomeContent loggedIn={Boolean(user)} />
    </Content>
  );
};
