import { AUTH_API_URL } from "@/config";
import { axios } from "@/libs/axios";

export const postGoogleSession = (accessToken: string) => {
  return axios.post(`${AUTH_API_URL}/google`, { accessToken });
};
