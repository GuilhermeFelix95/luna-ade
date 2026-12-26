export default function (luna: any) {
  let lastPush = 'nenhum';

  luna.onEvent((event: string, data: unknown) => {
    lastPush = `${event}: ${JSON.stringify(data)}`;
  });

  luna.addView({
    id: 'home',
    title: 'Showcase',
    render(el: HTMLElement) {
      el.innerHTML = `
        <div style="padding:16px;display:grid;gap:12px">
          <h2>Luna Showcase Plugin</h2>
          <p id="status">Carregando...</p>
          <p id="push">Último push: ${lastPush}</p>
          <div style="display:flex;gap:8px">
            <button id="save">Salvar contador</button>
            <button id="modal">Abrir modal</button>
          </div>
        </div>
      `;
      const statusEl = el.querySelector('#status')!;
      void luna.call('status', {}).then((res: any) => {
        statusEl.textContent = `Backend Go: ${JSON.stringify(res)}`;
      });

      el.querySelector('#save')?.addEventListener('click', async () => {
        const cur = Number((await luna.storage.get('count')) || '0') + 1;
        await luna.storage.set('count', String(cur));
        luna.notify(`Contador salvo: ${cur}`);
      });

      el.querySelector('#modal')?.addEventListener('click', () => {
        luna.openModal({
          title: 'Modal Showcase',
          render(box: HTMLElement, close: () => void) {
            box.innerHTML = '<div style="padding:16px"><p>Teste de foco e Escape.</p><button id="ok">Fechar</button></div>';
            box.querySelector('#ok')?.addEventListener('click', close);
          },
        });
      });
    },
  });

  luna.addSidebarItem({
    label: 'Showcase',
    onClick: () => luna.openView('home'),
  });
}
