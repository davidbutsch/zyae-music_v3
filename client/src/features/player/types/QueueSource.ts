export type QueueSource = {
  id?: string;
  type?: "album" | "playlist";
  title: string;
  queryParams?: string;
  /** the saved item this queue plays, when its id differs from `id` (an artist plays its tracks playlist) */
  savedId?: string;
  /** shown under the title in the player instead of the type ("Radio") */
  label?: string;
};
