import { FontIcon, LinkButton } from "@/components";
import { Avatar, Button, Stack } from "@mui/material";

import { deleteSession } from "../api";
import { signInWithGoogle } from "../helpers";
import { OptionsList } from "@/features/menus";
import { useMenu } from "@/features/menus/hooks/useMenu";
import { useAppNavigate, useAppSelector } from "@/hooks";

export const AccountControls = (): JSX.Element => {
  const user = useAppSelector((state) => state.user);

  const navigate = useAppNavigate();

  const profilePopover = useMenu({ variant: "popover" });

  const handleLogOut = async () => {
    // the user kept for opening offline (see useTokenService)
    localStorage.removeItem("user");
    try {
      await deleteSession();
    } finally {
      document.location.reload();
    }
  };

  if (user)
    return (
      <Stack direction="row" justifyContent={"right"} spacing={1}>
        <Button
          variant={profilePopover.isOpen ? "translucent" : "text"}
          sx={{ pl: 0.5, pr: 1.25 }}
          onClick={profilePopover.open}
        >
          <Avatar
            sx={{ height: 30, width: 30 }}
            alt={`${user.profile.displayName}'s profile`}
            src={user.profile.thumbnails[0].url}
          />
          <FontIcon
            icon={`fi fi-rr-angle-small-${
              profilePopover.isOpen ? "up" : "down"
            }`}
            size={16}
          />
        </Button>
        <profilePopover.Element {...profilePopover.elementProps}>
          <OptionsList
            variant="popover"
            items={[
              {
                title: "History",
                onClick: () => navigate("/history"),
                icon: "fi-rr-time-past",
              },
              { title: "Log out", onClick: handleLogOut, icon: "fi-rr-exit" },
            ]}
          />
        </profilePopover.Element>
      </Stack>
    );
  else
    return (
      <Stack direction="row" justifyContent={"right"} spacing={1}>
        <LinkButton
          variant="outlined"
          color="secondary"
          to={""}
          onClick={signInWithGoogle}
        >
          Log in
        </LinkButton>
      </Stack>
    );
};
