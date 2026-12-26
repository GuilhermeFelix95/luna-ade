// What plugins can listen to (specs/plugins.md).
export interface SessionInfo {
  id: string;
  title: string;
  folder: string;
}

export interface PluginEvents {
  send: { text: string; session: SessionInfo };
  reply: { text: string; session: SessionInfo };
  approval: { title: string; detail: string; session: SessionInfo };
}

export type Handler<E extends keyof PluginEvents> = (event: PluginEvents[E]) => unknown;

export interface Listener {
  plugin: string;
  event: keyof PluginEvents;
  handler: Handler<never>;
}

export const sendLimit = 2000; // ms a plugin may take to change a message

// Pure helper for validating plugin-scoped keys (view ids, sidebar ids, storage keys).
export const isValidPluginKey = (value: string): boolean => /^[a-zA-Z0-9._:/-]{1,128}$/.test(value);

// Decides whether a plugin theme/script hid Luna's protected brand element.
export const isBrandHidden = (style: {
  display: string;
  visibility: string;
  opacity: string;
}): boolean =>
  style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity || '1') === 0;

// Hands the message to each listener in turn. One that fails or takes too long
// is skipped, and said so: a plugin never holds a message back.
export async function transform(
  listeners: Listener[],
  message: PluginEvents['send'],
  failed: (plugin: string, error: unknown) => void,
  limit = sendLimit,
): Promise<string> {
  let { text } = message;
  for (const { plugin, event, handler } of listeners) {
    if (event !== 'send') continue;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const late = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('demorou demais')), limit);
      });
      const changed = await Promise.race([
        (async () => (handler as Handler<'send'>)({ text, session: { ...message.session } }))(),
        late,
      ]);
      if (typeof changed === 'string' && changed.trim()) text = changed;
    } catch (error) {
      failed(plugin, error);
    }
    clearTimeout(timer);
  }
  return text;
}
