import { JoiReqBool, JoiReqString } from "../required";

import Joi from "joi";

export const JoiNewPlaylist = Joi.object({
  title: JoiReqString,
  description: Joi.string().allow("").max(300),
  public: JoiReqBool,
});
