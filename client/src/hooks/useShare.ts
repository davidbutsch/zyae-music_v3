import { useNotification } from "@/providers";

type ShareOptions = {
  title: string;
  /** the page's link when not given */
  url?: string;
  /** shown in the "Link copied" notification */
  thumbnail?: string;
};

/**
 * Shares a link: the system's share sheet where there is one (phones), the
 * clipboard elsewhere.
 */
export const useShare = () => {
  const { setNotification } = useNotification();

  return async ({ title, url = window.location.href, thumbnail }: ShareOptions) => {
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
      } catch {
        // closed without sharing
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setNotification({ message: "Link copied", thumbnail });
    } catch {
      setNotification({
        message: "Couldn't copy the link",
        icon: "fi-rr-exclamation",
      });
    }
  };
};
