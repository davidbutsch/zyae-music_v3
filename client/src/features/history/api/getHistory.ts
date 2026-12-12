import { Track } from "@/features/tracks";
import { axios } from "@/libs/";
import { useQuery } from "@tanstack/react-query";

/** One play from the user's history. */
export type Listen = {
  track: Track;
  at: string;
};

export const getHistory = (): Promise<Listen[]> =>
  axios.get(`/users/me/listens`).then((res) => res.data.data.listens);

export const useHistory = (queryOptions?: { enabled?: boolean }) => {
  return useQuery({
    queryKey: ["history"],
    queryFn: getHistory,
    // plays are added while listening: look again every time the page opens
    refetchOnMount: "always",
    ...queryOptions,
  });
};
