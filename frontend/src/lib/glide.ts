// The column changes place at once when the floating cards come or go; the parts
// then glide from where they were. Only transform moves, so a long conversation
// is laid out once and not at every frame.
export function glide(parts: Element[], from: number[]) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  parts.forEach((part, i) => {
    const moved = from[i] - centre(part);
    if (!moved) return;
    part.animate([{ transform: `translateX(${moved}px)` }, { transform: 'none' }], {
      duration: 440,
      easing: 'cubic-bezier(0.22, 0.8, 0.24, 1)',
    });
  });
}

export function centre(part: Element) {
  const box = part.getBoundingClientRect();
  const style = getComputedStyle(part);
  return (
    box.left + (box.width + parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)) / 2
  );
}
