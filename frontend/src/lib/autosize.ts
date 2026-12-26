export interface AutosizeTarget {
  style: { height: string };
  readonly scrollHeight: number;
}

const SHRINK_CHAR_STEP = 16;

/**
 * Keeps a textarea sized to its content without forcing a shrink-then-grow
 * reflow on every keystroke while typing forward or holding Backspace.
 */
export function createAutosize(maxHeight: number, minHeight = 0) {
  let prevLen = 0;
  let prevLines = 1;
  let lastHeight = -1;
  let deletedSinceShrink = 0;

  return function resize(field: AutosizeTarget, text: string) {
    if (!text) {
      prevLen = 0;
      prevLines = 1;
      deletedSinceShrink = 0;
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

    const lineRemoved = lines < prevLines;
    const charsRemoved = text.length < prevLen ? prevLen - text.length : 0;
    if (charsRemoved > 0) deletedSinceShrink += charsRemoved;
    else deletedSinceShrink = 0;

    prevLen = text.length;
    prevLines = lines;

    const shouldShrink =
      lastHeight > minHeight && (lineRemoved || deletedSinceShrink >= SHRINK_CHAR_STEP);

    if (shouldShrink || lastHeight <= 0) {
      deletedSinceShrink = 0;
      field.style.height = 'auto';
      const next = Math.min(field.scrollHeight, maxHeight);
      field.style.height = `${next}px`;
      lastHeight = next;
      return;
    }

    // Typing forward (or small deletions on the same line) can only grow:
    // skip the `height = 'auto'` reset which forces a synchronous flex reflow.
    if (lastHeight >= maxHeight) return;
    const next = Math.min(field.scrollHeight, maxHeight);
    if (next > lastHeight) {
      field.style.height = `${next}px`;
      lastHeight = next;
    }
  };
}
