import {
  Content,
  FontIcon,
  IconButton,
  List,
  LoadingBubbles,
  MobileSearchHeader,
  MobileSearchHeaderProps,
} from "@/components";
import { MenuHeader, OptionsList } from "@/features/menus";
import {
  NewPlaylistOption,
  useSaved,
  useSavedQueryResults,
} from "@/features/saved";
import { useAppNavigate, useAppSelector, useLocalStorage } from "@/hooks";
import { Button, Stack, Typography, useMediaQuery } from "@mui/material";

import { useMenu } from "@/features/menus/hooks/useMenu";
import { GenreCards, useLikedGenres } from "@/features/genres";
import { AuthPromptPage } from "@/features/misc";
import { Filters } from "@/features/search";
import { theme } from "@/styles";
import { useMemo, useState } from "react";
import { GenericCard } from "@/types";
import { useParams } from "react-router-dom";
import { Downloads, useDownloads } from "@/features/offline";

type Sort = "recently_added" | "recently_played" | "alphabetical";

/** each sort's name, in the menu and on the button */
const SORT_NAMES: Record<Sort, string> = {
  recently_added: "Recently saved",
  recently_played: "Recently played",
  alphabetical: "Alphabetical",
};

const collator = new Intl.Collator(undefined, {
  sensitivity: "base",
  numeric: true,
});

/**
 * Saved items in the chosen order. They are stored in the order they were saved, so
 * recently saved is that order reversed; recently played puts never-played items
 * last, newest saved first. The saved tracks playlist always stays on top.
 */
const sortSaved = (
  items: GenericCard[],
  sort: Sort,
  pinnedId?: string
): GenericCard[] => {
  const newestFirst = [...items].reverse();

  const sorted =
    sort == "alphabetical"
      ? newestFirst.sort((a, b) => collator.compare(a.title, b.title))
      : sort == "recently_played"
      ? newestFirst.sort(
          (a, b) =>
            (b.lastPlayedAt ? Date.parse(b.lastPlayedAt) : 0) -
            (a.lastPlayedAt ? Date.parse(a.lastPlayedAt) : 0)
        )
      : newestFirst;

  const pinned = sorted.filter((item) => item.id == pinnedId);
  return [...pinned, ...sorted.filter((item) => item.id != pinnedId)];
};

const SortByButton = ({
  sort,
  setSort,
  disabled,
}: {
  sort: Sort;
  setSort: React.Dispatch<React.SetStateAction<Sort>>;
  disabled: boolean;
}) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const sortOptionsMenu = useMenu();

  return (
    <>
      <sortOptionsMenu.Element
        {...sortOptionsMenu.elementProps}
        header={<MenuHeader head="Sort by" />}
      >
        <OptionsList
          variant={xs ? "sheet" : "popover"}
          items={[
            {
              icon: sort == "recently_added" ? "fi-sr-check" : undefined,
              title: SORT_NAMES.recently_added,
              onClick: () => setSort("recently_added"),
            },
            {
              icon: sort == "recently_played" ? "fi-sr-check" : undefined,
              title: SORT_NAMES.recently_played,
              onClick: () => setSort("recently_played"),
            },
            {
              icon: sort == "alphabetical" ? "fi-sr-check" : undefined,
              title: SORT_NAMES.alphabetical,
              onClick: () => setSort("alphabetical"),
            },
          ]}
        />
      </sortOptionsMenu.Element>
      <Button
        onClick={sortOptionsMenu.open}
        disabled={disabled}
        sx={{
          mt: -1,
          mb: { xs: -4, sm: -2 },
          px: 0,
          textTransform: "none",
          ":active": { opacity: 0.6 },
          ":hover": {
            bgcolor: "transparent",
          },
        }}
        disableRipple
      >
        <FontIcon icon="fi-sr-sort" />
        {/* the sort in use; a search shows its matches in their own order */}
        {SORT_NAMES[sort] || "Sort by"}
      </Button>
    </>
  );
};

/** the entry that opens the genres page: not a saved item itself */
const GENRES_ENTRY = "savedGenres";
/** the entry that opens the downloads: not a saved item either */
const DOWNLOADS_ENTRY = "savedDownloads";

/** The genres the user likes: saved ones, then those they listen to. */
const SavedGenres = () => {
  const { data: genres } = useLikedGenres();

  if (!genres)
    return (
      <LoadingBubbles
        sx={{ pt: "15vh", display: "flex", justifyContent: "center" }}
      />
    );
  if (!genres.length)
    return (
      <Typography color="text.secondary">
        Save a genre from its page, or play some music: the genres you listen
        to show up here.
      </Typography>
    );

  return (
    <GenreCards
      title="Genres"
      genres={genres.map((genre) => ({
        ...genre,
        sub: genre.saved ? undefined : "From your listening",
      }))}
    />
  );
};

const SavedList = () => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));
  const navigate = useAppNavigate();

  const { filter = "all", query } = useParams();
  const [view, setView] = useLocalStorage<"cards" | "list">(
    "savedPageView",
    "cards"
  );
  const [sort, setSort] = useLocalStorage<Sort>(
    "savedPageSort",
    "recently_added"
  );

  const tracksId = useAppSelector((state) => state.user?.tracksId);
  const { data: savedUnsorted } = useSaved();
  const saved = useMemo(
    () => savedUnsorted && sortSaved(savedUnsorted, sort, tracksId),
    [savedUnsorted, sort, tracksId]
  );

  const { data: results } = useSavedQueryResults(query!, {
    enabled: Boolean(query),
  });
  const { data: likedGenres } = useLikedGenres();
  const downloads = useDownloads();

  // genres are not listed with the rest: one entry opens them all
  const listed = (Boolean(query) ? results : saved)?.filter(
    (item) => item.type != "genre"
  );
  const genresEntry: GenericCard | undefined = likedGenres?.length
    ? {
        id: GENRES_ENTRY,
        type: "playlist",
        title: "Genres",
        thumbnails: likedGenres[0].thumbnails,
        sub: `${likedGenres.length} ${likedGenres.length == 1 ? "genre" : "genres"}`,
      }
    : undefined;

  const firstDownload = downloads.collections[0] || downloads.tracks[0];
  const downloadsEntry: GenericCard | undefined = firstDownload
    ? {
        id: DOWNLOADS_ENTRY,
        type: "playlist",
        title: "Downloads",
        thumbnails: firstDownload.thumbnails,
        sub: `${downloads.tracks.length} ${
          downloads.tracks.length == 1 ? "song" : "songs"
        }`,
      }
    : undefined;
  const entries = [downloadsEntry, genresEntry].filter(
    (entry): entry is GenericCard => !!entry
  );

  const items =
    filter == "all"
      ? listed && entries.length && !query
        ? // after Saved Tracks, which stays on top
          [
            ...listed.filter((item) => item.id == tracksId),
            ...entries,
            ...listed.filter((item) => item.id != tracksId),
          ]
        : listed
      : listed?.filter((item) => item.type == filter.slice(0, -1));

  return (
    <>
      {!xs && <Filters filters={["all", "playlists", "artists", "albums"]} />}
      <Stack direction="row">
        <SortByButton sort={sort} setSort={setSort} disabled={Boolean(query)} />
        <NewPlaylistOption />
        <IconButton
          sx={{ mt: -1, mb: -4 }}
          onClick={() =>
            setView((prev) => (prev === "cards" ? "list" : "cards"))
          }
        >
          <FontIcon icon={view == "cards" ? "fi-rs-list" : "fi-rs-apps"} />
        </IconButton>
      </Stack>
      {Boolean(items) ? (
        <List
          items={items}
          view={view}
          elementProps={(item) =>
            item.id == GENRES_ENTRY
              ? { onClick: () => navigate("/saved/genres") }
              : item.id == DOWNLOADS_ENTRY
              ? { onClick: () => navigate("/saved/downloads") }
              : {}
          }
        />
      ) : (
        <LoadingBubbles
          sx={{
            pt: "15vh",
            display: "flex",
            justifyContent: "center",
          }}
        />
      )}
    </>
  );
};

const SavedBody = () => {
  const { filter } = useParams();
  if (filter == "downloads") return <Downloads />;
  return filter == "genres" ? <SavedGenres /> : <SavedList />;
};

const SavedContent = () => {
  const user = useAppSelector((state) => state.user);

  if (!user)
    return (
      <AuthPromptPage
        icon="fi-sr-album-collection"
        title="Create an account"
        subtext="Saved isn't available without an account"
      />
    );

  return (
    <Stack gap={5}>
      <SavedBody />
    </Stack>
  );
};

const SavedPageHeader = (
  props: Omit<MobileSearchHeaderProps, "searchOptions">
) => {
  const { headerOptions, basicOptions } = props;

  return (
    <MobileSearchHeader
      headerOptions={headerOptions || {}}
      basicOptions={basicOptions}
      searchOptions={{
        filters: ["all", "playlists", "artists", "albums"],
        persistFilters: true,
      }}
    />
  );
};

export const SavedPage = () => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);

  return (
    <Content>
      {xs ? (
        <SavedPageHeader
          headerOptions={{
            head: "Saved",
            placeholder: "Search saved",
          }}
          basicOptions={{
            query,
            setQuery,
            expanded,
            setExpanded,
          }}
        />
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
        >
          Saved
        </Typography>
      )}
      <SavedContent />
    </Content>
  );
};
