import { API_URL, AUTH_API_URL } from "@/config";
import { axios, queryClient } from "@/libs";
import { clearUser, setUser } from "@/stores";
import { useAppDispatch, useAppSelector } from ".";
import { useEffect, useState } from "react";

import { User, prepareGoogleSignIn } from "@/features/auth";
import { usePlaylist } from "@/features/playlists";
import {
  isNetworkError,
  setOffline,
  subscribeNetwork,
  isOffline,
} from "@/features/offline/network";

// The signed-in user, kept on this device: opened offline, the app is still theirs
// (their saved items and downloads), and their session is checked once back online.
const USER_KEY = "user";
const keepUser = (user: User | null) => {
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_KEY);
  } catch {
    // storage full or blocked: opened offline, the app is a guest's
  }
};
const keptUser = (): User | null => {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || "null");
  } catch {
    return null;
  }
};

const getMe = async () => {
  await getNewTokens();
  const user = (
    await axios.get<{ data: { user: User } }>(
      `${API_URL}/users/me/?insert=true`
    )
  ).data.data.user;

  return user;
};

const getNewTokens = async () => {
  await axios.post(`${AUTH_API_URL}/sessions/tokens`);
};

const registerClient = async () => {
  try {
    const body = {
      client: {
        app: "music",
        socketId: "not_implemented",
        userAgent: window.navigator.userAgent,
      },
    };

    axios.post(`${AUTH_API_URL}/sessions/clients`, body);
  } catch (err) {}
};

export const useTokenService = () => {
  const dispatch = useAppDispatch();

  const [status, setStatus] = useState<"loading" | "auth" | "noauth">(
    "loading"
  );

  const user = useAppSelector((state) => state.user);
  usePlaylist(user?.tracksId!, {
    enabled: Boolean(user),
  });

  const signIn = async () => {
      try {
        const user = await getMe();
        keepUser(user);
        dispatch(setUser(user)), setStatus("auth");

        queryClient.prefetchQuery({
          queryKey: ["saved"],
          queryFn: () => user.saved,
        });
        // queryClient.setQueriesData(["saved", "albums"], user.saved.albums);
        // queryClient.setQueriesData(["saved", "artists"], user.saved.artists);

        // const savedTracks = await getPlaylist(user.tracksId);
        // console.log(savedTracks);

        // useQuery({
        //   queryKey: ["playlist", savedTracks.id],
        //   queryFn: async () => await getPlaylist(user.tracksId),
        // });

        registerClient();
      } catch (err) {
        // no server: as the user last seen here, until it can be asked
        const kept = keptUser();
        if (isNetworkError(err) && kept) {
          setOffline(true);
          dispatch(setUser(kept)), setStatus("auth");
          queryClient.setQueryData(["saved"], kept.saved);
          return;
        }
        keepUser(null);
        dispatch(clearUser()), setStatus("noauth");
        prepareGoogleSignIn().catch(() => {});
      }
  };

  useEffect(() => {
    signIn();
  }, []);

  // back online after opening offline: the session is checked now
  useEffect(() => {
    let wasOffline = isOffline();
    return subscribeNetwork(() => {
      if (wasOffline && !isOffline()) signIn();
      wasOffline = isOffline();
    });
  }, []);

  useEffect(() => {
    console.log(status);
    if (status == "auth") {
      const refreshInterval = setInterval(
        async () => await getNewTokens(),
        1000 * 60 * 5
      );

      return () => clearInterval(refreshInterval);
    }
  }, [status]);

  return { status };
};
