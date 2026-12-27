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

export function zoomByWheel(zoom: number, deltaY: number, deltaMode = 0) {
  if (!Number.isFinite(deltaY) || !deltaY) return zoom;
  const factor = Math.exp(-deltaY * (deltaMode ? 0.04 : 0.002));
  return Math.max(0.2, Math.min(5, zoom * factor));
}

export function zoomByKey(zoom: number, key: string): number | null {
  if (key === '+' || key === '=') return Math.min(5, Math.round((zoom + 0.1) * 100) / 100);
  if (key === '-' || key === '_') return Math.max(0.2, Math.round((zoom - 0.1) * 100) / 100);
  if (key === '0') return 1;
  return null;
}

const zoomBridge = `<script>(function(){addEventListener('wheel',function(e){if(!(e.ctrlKey||e.metaKey)||!e.deltaY)return;e.preventDefault();parent.postMessage({type:'luna-visual-zoom',deltaY:e.deltaY,deltaMode:e.deltaMode},'*')},{passive:false});addEventListener('keydown',function(e){if(!(e.ctrlKey||e.metaKey))return;if(e.key==='+'||e.key==='='||e.key==='-'||e.key==='_'||e.key==='0'){e.preventDefault();parent.postMessage({type:'luna-visual-key',key:e.key},'*')}})})()</script>`;

// Isolated interactive preview: runs inside sandbox="allow-scripts" (opaque origin, no network).
export function preview(html: string) {
  return (
    `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; connect-src 'none'"><style>*{box-sizing:border-box}body{margin:0;background:white;font:16px system-ui}button,input,textarea,select{font:inherit}</style>` +
    zoomBridge +
    html
  );
}
