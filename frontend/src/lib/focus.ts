// A dialog gives the focus back to the button that opened it, and the window
// draws its ring even after a click. The focus is kept only for the keyboard.
export function dropPointerFocus(page: EventTarget & { activeElement: unknown }): void {
  let mouse = false;
  page.addEventListener('pointerdown', () => (mouse = true), true);
  page.addEventListener('keydown', () => (mouse = false), true);
  // "close" does not bubble: it is caught on the way down.
  page.addEventListener(
    'close',
    () => {
      if (mouse) (page.activeElement as { blur?: () => void } | null)?.blur?.();
    },
    true,
  );
}
