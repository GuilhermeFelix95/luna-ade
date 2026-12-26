export interface AutosizeTarget {
  style: { height: string };
  readonly scrollHeight: number;
}

/**
 * Keeps a textarea sized to its content without forcing a shrink-then-grow
 * reflow on every keystroke while typing forward.
 */
export function createAutosize(maxHeight: number, minHeight = 0) {
  let prevLen = 0;
  let prevLines = 1;
  let lastHeight = -1;

  return function resize(field: AutosizeTarget, text: string) {
    if (!text) {
      prevLen = 0;
      prevLines = 1;
      if (lastHeight !== 0) {
        field.style.height = '';
        lastHeight = 0;
      }
      return;
    }

    let lines = 1;
    for (let i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) === 10) lines++;
    }

    const mayShrink = text.length < prevLen || lines < prevLines;
    prevLen = text.length;
    prevLines = lines;

    if ((mayShrink && lastHeight > minHeight) || lastHeight <= 0) {
      field.style.height = 'auto';
      const next = Math.min(field.scrollHeight, maxHeight);
      field.style.height = `${next}px`;
      lastHeight = next;
      return;
    }

    // Typing forward can only grow the box: skip the `height = 'auto'` reset
    // (which would trigger a synchronous reflow of the flex column).
    if (lastHeight >= maxHeight) return;
    const next = Math.min(field.scrollHeight, maxHeight);
    if (next > lastHeight) {
      field.style.height = `${next}px`;
      lastHeight = next;
    }
  };
}
