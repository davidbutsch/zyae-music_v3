import Joi from "joi";

export const JoiYtPlaylist = Joi.alternatives(
  Joi.string().length(34),
  Joi.string().length(36),
  Joi.string().length(43),
  Joi.string().length(41),
  // older YouTube playlists have shorter ids (e.g. "PLK3JkulGHxJc")
  Joi.string().pattern(/^PL[A-Za-z0-9_-]{10,32}$/)
);

export const JoiZyaePlaylist = Joi.string().length(24);
export const JoiPlaylistId = Joi.alternatives(JoiYtPlaylist, JoiZyaePlaylist);
