/**
 * A still copy of the mini player's pill (for the swipe between tracks and the open
 * player's card, which shrinks into the pill and grows out of it), made to lie
 * exactly over the real one:
 *
 * - the cover keeps its width: a wide one (a music video's) takes it from its
 *   picture, which a fresh copy can lay out without for a moment, shifting the title
 * - a playing video's picture (drawn on a canvas, which copies blank) is copied
 * - text that scrolls (ScrollingText) carries on from where the real one is, not
 *   from its start
 *
 * `place` puts the copy in the page (its animations only exist once it is there).
 */
export const clonePill = (
  pill: HTMLElement,
  place: (copy: HTMLElement) => void,
): HTMLElement => {
  const copy = pill.cloneNode(true) as HTMLElement;
  copy.removeAttribute("data-mini-pill");
  copy.setAttribute("aria-hidden", "true");
  copy.style.pointerEvents = "none";

  const cover = pill.querySelector<HTMLElement>("[data-mini-cover]");
  const coverCopy = copy.querySelector<HTMLElement>("[data-mini-cover]");
  if (cover && coverCopy) {
    const width = `${cover.getBoundingClientRect().width}px`;
    Object.assign(coverCopy.style, { width, minWidth: width, maxWidth: width });
  }

  place(copy);

  const originals = Array.from(pill.querySelectorAll<HTMLElement>("*"));
  const copies = Array.from(copy.querySelectorAll<HTMLElement>("*"));
  originals.forEach((el, i) => {
    const twin = copies[i];
    if (!twin) return;

    if (el instanceof HTMLCanvasElement && twin instanceof HTMLCanvasElement)
      twin.getContext("2d")?.drawImage(el, 0, 0);

    const running = el.getAnimations();
    if (running.length)
      twin.getAnimations().forEach((animation, j) => {
        const time = running[j]?.currentTime;
        if (time != null) animation.currentTime = time;
      });
  });

  return copy;
};
