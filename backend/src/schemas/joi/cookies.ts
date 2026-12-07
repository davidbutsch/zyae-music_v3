import Joi from "joi";
import { JoiReqString } from "./required";

export const JoiCookiesTokens = Joi.object({
  at: JoiReqString,
  rt: JoiReqString,
}).unknown(true); // other cookies (e.g. Google's g_state) share the domain
