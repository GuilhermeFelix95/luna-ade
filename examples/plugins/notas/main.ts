// Example plugin. Copy this folder to ~/.local/share/luna/plugins and turn it
// on in Configurações, "Plugins". The API is described in specs/plugins.md.
import { today } from './data.ts';
import { notes } from './painel.ts';

interface Luna {
  command(c: { name: string; description: string; run: () => void }): void;
  button(b: { title: string; run: () => void }): void;
  panel(p: { title: string; render: (element: HTMLElement) => void }): void;
  on(event: 'send', handler: (e: { text: string }) => string | void): void;
  on(event: 'reply', handler: (e: { session: { title: string } }) => void): void;
  insert(text: string): void;
  session(): { id: string; title: string } | null;
  toast(text: string): void;
}

export default function (luna: Luna) {
  luna.command({ name: 'nota', description: 'Anota a data', run: () => luna.insert(today()) });
  luna.button({
    title: 'Título',
    run: () => luna.toast(luna.session()?.title ?? 'Nenhuma sessão aberta'),
  });
  // "/data" in a message is sent as today's date.
  luna.on('send', ({ text }) => text.replaceAll('/data', today()));
  luna.on('reply', ({ session }) => luna.toast(`${session.title} respondeu`));
  luna.panel({ title: 'Notas', render: (element) => notes(element, luna.session()) });
}
