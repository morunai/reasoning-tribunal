/**
 * Moves the focus after the page has been redrawn. For controls that remove themselves when they are used: without this
 * the keyboard and a screen reader would lose their place.
 */
export const focusAfter = (find: () => HTMLElement | null | undefined) =>
  requestAnimationFrame(() => {
    find()?.focus({ preventScroll: true });
  });
