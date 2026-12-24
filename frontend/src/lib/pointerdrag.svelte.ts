// Dragging an item of a tree onto a folder with pointer events. The native
// drag of HTML goes through GTK, which some backends abort on.

const slack = 5; // less than this is a click

export function pointerDrag(
  accepts: (from: string, folder: string) => boolean,
  drop: (from: string, folder: string) => void,
) {
  let from = $state('');
  let over = $state('');
  let start: { path: string; x: number; y: number } | null = null;

  const reset = () => {
    start = null;
    from = over = '';
  };

  // The click that ends a drag must not open what was under it.
  function swallowClick() {
    const stop = (event: Event) => event.stopPropagation();
    window.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', stop, { capture: true }));
  }

  return {
    get from() {
      return from;
    },
    get over() {
      return over;
    },
    start(event: PointerEvent, path: string) {
      if (event.button === 0) start = { path, x: event.clientX, y: event.clientY };
    },
    onpointermove(event: PointerEvent) {
      if (!start) return;
      if (!from) {
        if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < slack) return;
        from = start.path;
      }
      const under = document.elementFromPoint(event.clientX, event.clientY);
      const folder = under?.closest<HTMLElement>('[data-folder]')?.dataset.folder ?? '';
      over = folder && accepts(from, folder) ? folder : '';
    },
    onpointerup() {
      const [item, folder] = [from, over];
      if (item) swallowClick();
      reset();
      if (folder) drop(item, folder);
    },
    onkeydown(event: KeyboardEvent) {
      if (event.key === 'Escape') reset();
    },
    onpointercancel: reset,
  };
}
