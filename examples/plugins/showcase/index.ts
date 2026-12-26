export default function (luna: any) {
  let lastPush = 'nenhum';

  const offEvent = luna.onEvent('ready', (data: unknown) => {
    lastPush = `ready: ${JSON.stringify(data)}`;
  });

  luna.view({
    id: 'home',
    title: 'Showcase',
    render(el: HTMLElement) {
      el.innerHTML = `
        <div style="padding:16px;display:grid;gap:12px">
          <h2>Luna Showcase Plugin</h2>
          <p id="status">Carregando...</p>
          <p id="push"></p>
          <div style="display:flex;gap:8px">
            <button id="save">Salvar contador</button>
            <button id="modal">Abrir modal</button>
          </div>
        </div>
      `;
      const statusEl = el.querySelector('#status')!;
      const pushEl = el.querySelector('#push')!;
      pushEl.textContent = `Último push: ${lastPush}`;

      void luna.call('status', {}).then((res: unknown) => {
        statusEl.textContent = `Backend Go: ${JSON.stringify(res)}`;
      });

      el.querySelector('#save')?.addEventListener('click', async () => {
        const cur = Number((await luna.storage.get('count')) || '0') + 1;
        await luna.storage.set('count', String(cur));
        luna.toast(`Contador salvo: ${cur}`);
      });

      el.querySelector('#modal')?.addEventListener('click', () => {
        luna.modal({
          title: 'Modal Showcase',
          render(box: HTMLElement, close: () => void) {
            box.innerHTML =
              '<div style="padding:16px"><p>Teste de foco e Escape.</p><button id="ok">Fechar</button></div>';
            box.querySelector('#ok')?.addEventListener('click', close);
          },
        });
      });
    },
  });

  luna.sidebar({
    id: 'showcase',
    title: 'Showcase',
    view: 'home',
  });

  return () => {
    offEvent();
  };
}
