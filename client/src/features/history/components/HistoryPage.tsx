import {
  BasicSearchBar,
  Content,
  LoadingBubblesPage,
  MobileSearchHeader,
} from "@/components";
import { Track, TracksList } from "@/features/tracks";
import { Stack, Typography, useMediaQuery } from "@mui/material";
import { useAppNavigate, useAppSelector } from "@/hooks";
import { useEffect, useMemo, useState } from "react";

import { AuthPromptPage } from "@/features/misc";
import { theme } from "@/styles";
import { useParams } from "react-router-dom";
import { Listen, useHistory } from "../api";

const DAY = 24 * 60 * 60 * 1000;

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** "Today", "Yesterday", a weekday within the last week, otherwise the date. */
const dayTitle = (day: number) => {
  const daysAgo = Math.round((startOfDay(new Date()) - day) / DAY);
  const date = new Date(day);

  if (daysAgo == 0) return "Today";
  if (daysAgo == 1) return "Yesterday";
  if (daysAgo < 7)
    return date.toLocaleDateString(undefined, { weekday: "long" });
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(date.getFullYear() != new Date().getFullYear() && {
      year: "numeric",
    }),
  });
};

/** Plays grouped by day, newest first; a track played again right away shows once. */
const groupByDay = (listens: Listen[]) => {
  const days: { day: number; tracks: Track[] }[] = [];

  for (const listen of listens) {
    const day = startOfDay(new Date(listen.at));
    let group = days[days.length - 1];
    if (group?.day != day) {
      group = { day, tracks: [] };
      days.push(group);
    }
    if (group.tracks[group.tracks.length - 1]?.id != listen.track.id)
      group.tracks.push(listen.track);
  }

  return days;
};

/** Lower case, without accents, so "beyonce" finds "Beyoncé". */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase();

/** Plays whose title, artists or album hold every word of the query. */
const searchListens = (listens: Listen[], query: string) => {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length == 0) return listens;

  return listens.filter(({ track }) => {
    const text = fold(
      [
        track.title,
        ...track.artists.map((artist) => artist.name),
        track.album?.title || "",
      ].join(" ")
    );
    return words.every((word) => text.includes(word));
  });
};

const HistoryContent = ({ query }: { query: string }) => {
  const user = useAppSelector((state) => state.user);
  const { data: listens } = useHistory({ enabled: Boolean(user) });

  const days = useMemo(
    () => listens && groupByDay(searchListens(listens, query)),
    [listens, query]
  );

  if (!user)
    return (
      <AuthPromptPage
        icon="fi-rr-time-past"
        title="Create an account"
        subtext="History isn't available without an account"
      />
    );

  if (!listens || !days) return <LoadingBubblesPage />;

  if (listens.length == 0)
    return (
      <Typography color="text.secondary" textAlign="center" mt={12}>
        Tracks you play will show up here
      </Typography>
    );

  if (days.length == 0)
    return (
      <Typography color="text.secondary" textAlign="center" mt={12}>
        Nothing in your history matches "{query.trim()}"
      </Typography>
    );

  return (
    <Stack gap={5}>
      {days.map(({ day, tracks }) => (
        <TracksList key={day} title={dayTitle(day)} tracks={tracks} />
      ))}
    </Stack>
  );
};

export const HistoryPage = () => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));
  const navigate = useAppNavigate();

  const { query: urlQuery } = useParams();

  // filters as you type: the whole history is already loaded
  const [query, setQuery] = useState(urlQuery || "");
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setQuery(urlQuery || "");
  }, [urlQuery]);

  return (
    <Content>
      {xs ? (
        <MobileSearchHeader
          headerOptions={{
            head: "History",
            placeholder: "Search history",
          }}
          basicOptions={{
            query,
            setQuery,
            expanded,
            setExpanded,
          }}
          searchOptions={{ filters: ["all"] }}
        />
      ) : (
        <>
          <Typography
            fontSize={{ xs: 24, sm: 32 }}
            fontWeight={500}
            sx={{
              mb: 3,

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
            History
          </Typography>
          <BasicSearchBar
            placeholder="Search history"
            query={query}
            setQuery={setQuery}
            expanded={expanded}
            setExpanded={setExpanded}
            onSubmit={(_e, query) => navigate(`/history/all/${query}`)}
            onCancel={() => navigate("/history/")}
            sx={{ maxWidth: 400, mb: 5 }}
          />
        </>
      )}
      <HistoryContent query={query} />
    </Content>
  );
};
