/**
 * A larger version of a Google-hosted cover (lh3.googleusercontent.com, yt3.ggpht.com):
 * their size is in the URL ("=w544-h544-..."), so a full-width banner asks for more.
 * Other images (YouTube's video stills, our own) are returned as they are.
 */
export const hiResThumbnail = (url: string, size = 1200) =>
  url.replace(/=w\d+-h\d+/, `=w${size}-h${size}`);
