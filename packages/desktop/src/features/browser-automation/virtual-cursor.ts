export interface VirtualCursorMoveOptions {
  x: number;
  y: number;
  action?: "move" | "click" | "doubleClick" | "drag" | "scroll" | "fill";
  label?: string;
}

/**
 * Injects and animates Luna's own virtual mouse cursor inside the embedded
 * browser tab without ever moving or stealing the user's physical pointer.
 */
export function buildVirtualCursorScript(options: VirtualCursorMoveOptions): string {
  const { x, y, action = "move", label = "Luna" } = options;
  return String.raw`(() => {
    try {
      const ROOT_ID = '__luna_virtual_cursor_root__';
      const STYLE_ID = '__luna_virtual_cursor_style__';
      const targetX = Math.max(0, Math.round(${JSON.stringify(x)}));
      const targetY = Math.max(0, Math.round(${JSON.stringify(y)}));
      const action = ${JSON.stringify(action)};
      const badgeLabel = ${JSON.stringify(label)};

      if (!document.getElementById(STYLE_ID)) {
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = [
          '@keyframes __luna_ripple__ {',
          '  0% { transform: translate(-50%, -50%) scale(0.25); opacity: 0.9; }',
          '  100% { transform: translate(-50%, -50%) scale(2.2); opacity: 0; }',
          '}',
          '#' + ROOT_ID + ' {',
          '  position: fixed; inset: 0; pointer-events: none; z-index: 2147483647;',
          '  overflow: hidden; transition: opacity 260ms ease;',
          '}',
          '#' + ROOT_ID + ' .__luna_pointer__ {',
          '  position: fixed; top: 0; left: 0; pointer-events: none;',
          '  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);',
          '  will-change: transform;',
          '  filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.35));',
          '}',
          '#' + ROOT_ID + ' .__luna_badge__ {',
          '  position: absolute; left: 16px; top: 18px;',
          '  background: #f59e0b; color: #111827;',
          '  font: 600 10px/14px system-ui, -apple-system, sans-serif;',
          '  padding: 1px 6px; border-radius: 999px; white-space: nowrap;',
          '  box-shadow: 0 1px 4px rgba(0,0,0,0.28);',
          '}',
          '#' + ROOT_ID + ' .__luna_ripple_el__ {',
          '  position: fixed; width: 24px; height: 24px; border-radius: 999px;',
          '  border: 2px solid #f59e0b; background: rgba(245, 158, 11, 0.22);',
          '  pointer-events: none; animation: __luna_ripple__ 460ms ease-out forwards;',
          '}'
        ].join('\n');
        (document.head || document.documentElement).appendChild(style);
      }

      let root = document.getElementById(ROOT_ID);
      if (!root) {
        root = document.createElement('div');
        root.id = ROOT_ID;
        const pointer = document.createElement('div');
        pointer.className = '__luna_pointer__';
        pointer.innerHTML =
          '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
          '<path d="M4 2L19 12.5L12 14L8.5 21L4 2Z" fill="#f59e0b" stroke="#111827" stroke-width="1.6" stroke-linejoin="round"/>' +
          '</svg>' +
          '<span class="__luna_badge__"></span>';
        pointer.style.transform = 'translate3d(' + targetX + 'px, ' + targetY + 'px, 0)';
        root.appendChild(pointer);
        (document.body || document.documentElement).appendChild(root);
      }

      root.style.display = 'block';
      root.style.opacity = '1';
      const pointer = root.querySelector('.__luna_pointer__');
      const badge = root.querySelector('.__luna_badge__');
      if (badge) badge.textContent = badgeLabel;
      if (pointer) {
        pointer.style.transform = 'translate3d(' + targetX + 'px, ' + targetY + 'px, 0)';
      }

      if (action === 'click' || action === 'doubleClick' || action === 'fill') {
        const ripple = document.createElement('div');
        ripple.className = '__luna_ripple_el__';
        ripple.style.left = targetX + 'px';
        ripple.style.top = targetY + 'px';
        root.appendChild(ripple);
        window.setTimeout(() => ripple.remove(), 500);
      }

      if (window.__LUNA_CURSOR_FADE_TIMER__) {
        window.clearTimeout(window.__LUNA_CURSOR_FADE_TIMER__);
      }
      window.__LUNA_CURSOR_FADE_TIMER__ = window.setTimeout(() => {
        const el = document.getElementById(ROOT_ID);
        if (el) el.style.opacity = '0';
      }, 4000);

      return true;
    } catch {
      return false;
    }
  })()`;
}

export const HIDE_VIRTUAL_CURSOR_SCRIPT = String.raw`(() => {
  const el = document.getElementById('__luna_virtual_cursor_root__');
  if (el) el.style.display = 'none';
  return true;
})()`;

export const SHOW_VIRTUAL_CURSOR_SCRIPT = String.raw`(() => {
  const el = document.getElementById('__luna_virtual_cursor_root__');
  if (el) el.style.display = 'block';
  return true;
})()`;
