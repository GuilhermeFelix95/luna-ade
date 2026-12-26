<script lang="ts">
  import { Sessions } from '../../../bindings/luna/internal/app';
  import { staticPage, visualAddress } from '../visualAddress.ts';
  let { id, active = $bindable(false) }: { id: string; active: boolean } = $props();
  let address = $state(''),
    error = $state(''),
    page = $state<{ url?: string; html?: string }>(),
    loading = $state(false);
  let offline = $state('');
  let request = 0;
  export function navigate(url: string) {
    address = url;
    void open();
  }
  async function open() {
    const current = ++request;
    offline = '';
    error = '';
    const target = visualAddress(address);
    if (!target) {
      error = 'Use um HTML relativo ao projeto ou uma URL HTTP(S).';
      return;
    }
    loading = true;
    page = undefined;
    active = true;
    try {
      if (target.url) {
        const url = new URL(target.url);
        const host = url.hostname.replace(/^\[|\]$/g, '');
        if (['localhost', '127.0.0.1', '::1'].includes(host)) {
          const available = await Sessions.VisualLocalPort(
            host,
            Number(url.port || (url.protocol === 'https:' ? 443 : 80)),
          );
          if (current !== request) return;
          if (!available) {
            offline = url.host;
            return;
          }
        }
        page = { url: target.url };
      } else if (target.file) {
        const file = await Sessions.ReadFile(id, target.file);
        if (current !== request) return;
        if (file.kind !== 'text') throw new Error();
        page = { html: staticPage(file.text ?? '') };
      }
    } catch {
      if (current !== request) return;
      error = target.url
        ? 'Não foi possível verificar o servidor local.'
        : 'Não foi possível ler o HTML no projeto.';
      active = false;
    } finally {
      if (current === request) loading = false;
    }
  }
</script>

<form
  onsubmit={(e) => {
    e.preventDefault();
    void open();
  }}
>
  <input aria-label="HTML do projeto ou URL" bind:value={address} />
  <button disabled={loading} aria-label="Abrir página">→</button>
  {#if active}
    <button
      type="button"
      aria-label="Fechar página"
      onclick={() => {
        request++;
        loading = false;
        offline = '';
        active = false;
        page = undefined;
      }}
    >
      ×
    </button>
  {/if}
</form>
{#if error}<p role="alert">{error}</p>{/if}
{#if active}
  {#if loading}
    Carregando…
  {:else if offline}
    <div class="offline" role="status">
      <strong>Servidor local indisponível</strong>
      <span>Não foi possível conectar a {offline}. Inicie o servidor e tente novamente.</span>
      <button onclick={() => void open()}>Tentar novamente</button>
    </div>
  {:else if page?.url}
    <iframe
      title="Página web"
      sandbox="allow-scripts"
      referrerpolicy="no-referrer"
      src={page.url}
    ></iframe>
  {:else if page?.html}
    <iframe title="HTML local" sandbox="" srcdoc={page.html}></iframe>
  {/if}
{/if}

<style>
  .offline {
    margin: auto;
    max-width: 32ch;
    text-align: center;
    display: grid;
    gap: 12px;
  }
  .offline span {
    color: var(--muted);
    line-height: 1.5;
  }
  .offline button {
    background: var(--raise);
    justify-self: center;
    border-radius: 8px;
    padding: 8px 14px;
  }
  form {
    display: flex;
    gap: 6px;
    padding: 8px 0;
  }
  input {
    flex: 1;
    min-width: 0;
    color: var(--text);
    background: var(--canvas);
    padding: 8px;
    border-radius: 8px;
    border: 1px solid var(--line);
  }
  button {
    color: var(--accent);
    padding: 6px;
  }
  iframe {
    flex: 1;
    border: 0;
    width: 100%;
    background: white;
  }
  p {
    color: var(--error);
  }
</style>
