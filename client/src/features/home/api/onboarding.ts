import { axios, queryClient } from "@/libs/";
import { useMutation, useQuery } from "@tanstack/react-query";

import { ArtistCard } from "@/features/artists";

/** The artists a new user picks their favourites from. */
export const useOnboardingArtists = () =>
  useQuery({
    queryKey: ["onboardingArtists"],
    queryFn: (): Promise<ArtistCard[]> =>
      axios.get(`/users/me/onboarding/artists`).then((res) => res.data.data.artists),
    staleTime: Infinity,
  });

/** Artists like one just picked. */
export const getSimilarArtists = (artistId: string): Promise<ArtistCard[]> =>
  queryClient.fetchQuery({
    queryKey: ["onboardingSimilar", artistId],
    queryFn: () =>
      axios
        .get(`/users/me/onboarding/artists/${artistId}/similar`)
        .then((res) => res.data.data.artists),
    staleTime: Infinity,
  });

/** Saves the picked artists; the server starts making the mixes from them. */
export const useCompleteOnboarding = () =>
  useMutation({
    mutationFn: (artistIds: string[]) =>
      axios.post(`/users/me/onboarding`, { artistIds }),
    onSuccess: () => {
      queryClient.invalidateQueries(["homeFeed"]);
      queryClient.invalidateQueries(["saved"]);
    },
  });
