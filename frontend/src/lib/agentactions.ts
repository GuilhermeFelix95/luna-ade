// What the agent does may create or change files.
import { Events } from '@wailsio/runtime';

export function onAgentAction(sessionId: string, run: () => void) {
  let timer = 0;
  const off = Events.On('session.item', ({ data }) => {
    if (data.sessionId !== sessionId || data.item.type !== 'tool') return;
    if (data.item.status !== 'completed') return;
    timer ||= window.setTimeout(() => {
      timer = 0;
      run();
    }, 1000);
  });
  return () => {
    off();
    clearTimeout(timer);
  };
}
