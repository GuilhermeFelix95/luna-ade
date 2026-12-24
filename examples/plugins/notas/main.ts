// Example plugin. Copy this folder to ~/.local/share/luna/plugins and turn it
// on in Configurações, "Plugins". The API is described in specs/plugins.md.
import { today } from './data.ts';

interface Luna {
  command(c: { name: string; description: string; run: () => void }): void;
  button(b: { title: string; run: () => void }): void;
  insert(text: string): void;
  session(): { title: string } | null;
  toast(text: string): void;
}

export default function (luna: Luna) {
  luna.command({ name: 'nota', description: 'Anota a data', run: () => luna.insert(today()) });
  luna.button({
    title: 'Título',
    run: () => luna.toast(luna.session()?.title ?? 'Nenhuma sessão aberta'),
  });
}
