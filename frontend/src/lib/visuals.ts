export type Screen = { name: string; width: number; height: number; html: string };
export type Version = { seq: number; title: string; screens: Screen[] };
export const marker = '```luna-visual';
export function parseVisual(text: string, seq: number): Version | null {
  const start = text.indexOf(marker);
  if (start < 0) return null;
  const end = text.indexOf('```', start + marker.length);
  if (end < 0 || end - start > 80020) return null;
  try {
    const { title, screens } = JSON.parse(text.slice(start + marker.length, end));
    const label = (s: unknown) => typeof s === 'string' && s.trim() && s.length <= 100;
    if (!label(title) || !Array.isArray(screens) || !screens.length || screens.length > 6)
      return null;
    const clean: Screen[] = [];
    for (const { name, width, height, html } of screens) {
      if (
        !label(name) ||
        !Number.isInteger(width) ||
        width < 240 ||
        width > 1920 ||
        !Number.isInteger(height) ||
        height < 200 ||
        height > 2400 ||
        typeof html !== 'string' ||
        !html.trim()
      )
        return null;
      clean.push({ name, width, height, html });
    }
    return { seq, title, screens: clean };
  } catch {
    return null;
  }
}
export function prose(text: string) {
  const start = text.indexOf(marker);
  if (start < 0) return text;
  const end = text.indexOf('```', start + marker.length);
  return text.slice(0, start) + (end < 0 ? '' : text.slice(end + 3));
}

// Parse in an inert template. Rebuild only static elements, never copy attributes wholesale.
export function preview(html: string) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const root = document.createElement('div');
  function copy(node: Node, parent: HTMLElement) {
    if (node.nodeType === 3) {
      parent.append(node.textContent ?? '');
      return;
    }
    if (
      !(node instanceof HTMLElement) ||
      !/^(div|main|header|footer|section|nav|article|aside|span|h[1-6]|p|strong|small|button|ul|li|br)$/.test(
        node.localName,
      )
    )
      return;
    const el = document.createElement(node.localName);
    el.style.cssText = node.style.cssText;
    parent.append(el);
    node.childNodes.forEach((child) => copy(child, el));
  }
  template.content.childNodes.forEach((node) => copy(node, root));
  return (
    `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><style>*{box-sizing:border-box;cursor:crosshair}body{margin:0;background:white;font:16px system-ui}button{font:inherit}[data-picked]{outline:3px solid #755aff!important;outline-offset:-3px}</style>` +
    root.innerHTML
  );
}
