import { axios, queryClient } from "@/libs/";
import { useMutation, useQuery } from "@tanstack/react-query";

import { PlaylistCard } from "@/features/playlists";

// YouTube Music's moods (Chill, Sad, Workout, …) and the user's mixes of them. Not
// the hand-made mood boxes of genre pages (Mood).

export type MoodListItem = {
  params: string;
  title: string;
  /** followed for the user (one of their favourites, or picked) */
  followed: boolean;
  /** its mixes are being made */
  building: boolean;
};

export type MoodMixes = {
  params: string;
  title: string;
  followed: boolean;
  building: boolean;
  mixes: PlaylistCard[];
};

export const getMoods = (): Promise<MoodListItem[]> =>
  axios.get(`/moods/youtube`).then((res) => res.data.data.moods);

export const useMoods = ({ enabled }: { enabled?: boolean } = {}) =>
  useQuery({
    enabled,
    queryKey: ["moods"],
    queryFn: getMoods,
    // while mixes are being made, look again until they are there
    refetchInterval: (moods) =>
      moods?.some((mood) => mood.building) ? 5000 : false,
  });

export const getMoodMixes = (params: string): Promise<MoodMixes> =>
  axios.get(`/moods/youtube/${params}`).then((res) => res.data.data.mood);

export const useMoodMixes = (params: string) =>
  useQuery({
    queryKey: ["moodMixes", params],
    queryFn: () => getMoodMixes(params),
    refetchInterval: (mood) => (mood?.building ? 5000 : false),
  });

export const pickMood = (params: string, picked: boolean) =>
  axios.put(`/moods/youtube/${params}`, { picked });

/** Follows a mood (its mixes are made right away) or stops following it. */
export const usePickMood = () =>
  useMutation({
    onMutate: async ({ params, picked }: { params: string; picked: boolean }) => {
      await queryClient.cancelQueries(["moods"]);
      const old = queryClient.getQueryData<MoodListItem[]>(["moods"]);
      queryClient.setQueryData(
        ["moods"],
        old?.map((mood) =>
          mood.params == params ? { ...mood, followed: picked } : mood
        )
      );
      return { old };
    },
    onError: (_err, _vars, context) => {
      if (context?.old) queryClient.setQueryData(["moods"], context.old);
    },
    onSettled: (_data, _err, { params }) => {
      queryClient.invalidateQueries(["moods"]);
      queryClient.invalidateQueries(["moodMixes", params]);
    },
    mutationFn: ({ params, picked }) => pickMood(params, picked),
  });
