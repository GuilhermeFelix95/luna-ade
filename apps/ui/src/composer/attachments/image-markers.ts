// A pasted image is tracked in the text as `[Image #N]` (N is 1-based and indexes the message's
// images). The protocol is unchanged: the marker is plain text, so older apps and daemons just
// show it as text next to the usual image block.

export type ImageMarkerSegment = { type: "text"; text: string } | { type: "image"; index: number };

const MARKER_PATTERN = /\[Image #(\d+)\]/g;

export function formatImageMarker(index: number): string {
  return `[Image #${index}]`;
}

/** Splits `text` at markers whose number matches one of `imageCount` images. */
export function splitTextByImageMarkers(text: string, imageCount: number): ImageMarkerSegment[] {
  const segments: ImageMarkerSegment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(MARKER_PATTERN)) {
    const index = Number(match[1]);
    if (index < 1 || index > imageCount) continue;
    const start = match.index ?? 0;
    if (start > cursor) segments.push({ type: "text", text: text.slice(cursor, start) });
    segments.push({ type: "image", index });
    cursor = start + match[0].length;
  }
  if (cursor < text.length) segments.push({ type: "text", text: text.slice(cursor) });
  return segments;
}

/** Removes one marker and the space before it, leaving the other markers untouched. */
export function removeImageMarker(text: string, index: number): string {
  return text.replace(` ${formatImageMarker(index)}`, "").replace(formatImageMarker(index), "");
}

/** Removes marker `removed` and shifts the markers after it down, matching the shorter images list. */
export function renumberMarkersAfterRemoval(text: string, removed: number): string {
  return removeImageMarker(text, removed).replace(MARKER_PATTERN, (marker, digits: string) => {
    const index = Number(digits);
    return index > removed ? formatImageMarker(index - 1) : marker;
  });
}
