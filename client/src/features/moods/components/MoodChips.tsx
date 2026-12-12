import { Button, Stack, useMediaQuery } from "@mui/material";
import { FontIcon, RowHeader } from "@/components";
import { MenuHeader, OptionsList } from "@/features/menus";
import { useMoods, usePickMood } from "../api";

import { theme } from "@/styles";
import { useAppNavigate } from "@/hooks";
import { useMenu } from "@/features/menus/hooks/useMenu";

/**
 * The moods followed for the user (their favourites, and those they picked) as a row
 * of chips, each opening its mixes. The last chip picks more.
 */
export const MoodChips = () => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));
  const navigate = useAppNavigate();

  const { data: moods } = useMoods();
  const pickMutation = usePickMood();
  const pickMenu = useMenu();

  if (!moods?.length) return null;
  const followed = moods.filter((mood) => mood.followed);

  return (
    <RowHeader title="Moods">
      <pickMenu.Element
        {...pickMenu.elementProps}
        header={<MenuHeader head="Moods" sub="Pick the moods to make mixes of" />}
      >
        <OptionsList
          variant={xs ? "sheet" : "popover"}
          items={moods.map((mood) => ({
            icon: mood.followed ? "fi-sr-check" : undefined,
            title: mood.title,
            persistOnClick: true,
            onClick: () =>
              pickMutation.mutate({ params: mood.params, picked: !mood.followed }),
          }))}
        />
      </pickMenu.Element>
      <Stack
        direction="row"
        spacing={1}
        sx={{
          mx: { xs: -2, sm: 0 },
          px: { xs: 2, sm: 0 },
          overflowX: "scroll",
          "::-webkit-scrollbar": { display: "none" },
        }}
      >
        {followed.map((mood) => (
          <Button
            key={mood.params}
            variant="outlined"
            color="accent"
            sx={{ px: 2.5, py: 1, flexShrink: 0, fontSize: 15, gap: 1 }}
            onClick={() => navigate(`/explore/moods/${mood.params}`)}
          >
            {mood.title}
          </Button>
        ))}
        <Button
          variant="outlined"
          color="accent"
          sx={{ px: 2.5, py: 1, flexShrink: 0, fontSize: 15, gap: 1, opacity: 0.7 }}
          onClick={pickMenu.open}
        >
          <FontIcon icon="fi fi-rr-plus" />
          New mood
        </Button>
      </Stack>
    </RowHeader>
  );
};
