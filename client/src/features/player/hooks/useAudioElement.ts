import { useEffect, useState } from "react";

const findAudio = () => document.querySelector<HTMLAudioElement>("#audio");

/**
 * The player's <audio> element (rendered by Audio). Looking it up during a
 * component's first render can come too early: on desktop the player bar renders
 * in the same pass as Audio, before the element is in the page. So it is looked
 * up again once the component has mounted.
 */
export const useAudioElement = () => {
  const [audio, setAudio] = useState(findAudio);

  useEffect(() => {
    if (!audio) setAudio(findAudio());
  }, [audio]);

  return audio;
};
