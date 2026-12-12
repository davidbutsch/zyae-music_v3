import { env } from "@/config";
import Axios from "axios";
import { isNetworkError, setOffline } from "@/features/offline/network";

export const axios = Axios.create({
  baseURL: env.API_URL,
  withCredentials: true,
});

// any answer means the server is there; none, that the app is offline
axios.interceptors.response.use(
  (response) => {
    setOffline(false);
    return response;
  },
  (error) => {
    if (error.response) setOffline(false);
    else if (isNetworkError(error)) setOffline(true);
    const errorMessage: string =
      error.response?.data?.response || error.message;
    console.log(errorMessage);
    return Promise.reject(error);
  }
);
