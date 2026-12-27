<script lang="ts">
  import { tick } from 'svelte';
  import { boards } from '../visuals.svelte.ts';
  import { zoomByKey, zoomByWheel } from '../visuals.ts';
  import VisualPage from './VisualPage.svelte';
  import VisualImage from './VisualImage.svelte';
  import VisualFrame from './VisualFrame.svelte';
  let { id }: { id: string } = $props();
  const board = $derived(boards[id]);
  const picture = $derived(board?.picture);
  let viewer = $state<ReturnType<typeof VisualPage>>();
  let page = $state(false);
  $effect(() => {
    void board?.opened;
    zoom = 1;
    const url = board?.local;
    page = false;
    if (url)
      void tick().then(() => {
        if (board?.local === url) viewer?.navigate(url);
      });
    expanded = false;
    void tick().then(() => scroller?.scrollTo(0, 0));
  });
  const versions = $derived(board?.versions ?? []);
  const selected = $derived(versions.find((v) => v.seq === board.active) ?? versions.at(-1));
  let expanded = $state(false),
    zoom = $state(1),
    width = $state(0);
  let panel = $state<HTMLDivElement>();
  let scroller = $state<HTMLDivElement>();
  function toggle() {
    expanded = !expanded;
    zoom = 1;
    void tick().then(() => scroller?.scrollTo(0, 0));
  }
  function wheel(node: HTMLElement) {
    function change(e: WheelEvent) {
      if (picture || !(e.ctrlKey || e.metaKey) || !e.deltaY) return;
      e.preventDefault();
      zoom = zoomByWheel(zoom, e.deltaY, e.deltaMode);
    }
    node.addEventListener('wheel', change, { passive: false });
    return () => node.removeEventListener('wheel', change);
  }
  $effect(() => {
    function onMessage(e: MessageEvent) {
      if (!panel || page || picture || !e.data || typeof e.data !== 'object') return;
      const own = [...panel.querySelectorAll('iframe')].some((f) => f.contentWindow === e.source);
      if (!own) return;
      if (e.data.type === 'luna-visual-zoom' && typeof e.data.deltaY === 'number') {
        zoom = zoomByWheel(
          zoom,
          e.data.deltaY,
          typeof e.data.deltaMode === 'number' ? e.data.deltaMode : 0,
        );
      } else if (e.data.type === 'luna-visual-key' && typeof e.data.key === 'string') {
        const next = zoomByKey(zoom, e.data.key);
        if (next !== null) zoom = next;
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (!panel || page || (!selected && !picture) || !(e.ctrlKey || e.metaKey)) return;
      const active = document.activeElement;
      if (
        !expanded &&
        !panel.matches(':hover') &&
        !(active instanceof Node && panel.contains(active))
      )
        return;
      const next = zoomByKey(zoom, e.key);
      if (next === null) return;
      e.preventDefault();
      zoom = next;
    }
    window.addEventListener('message', onMessage);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('keydown', onKeyDown);
    };
  });
</script>

<div bind:this={panel} class={['visual', { expanded }]}>
  {#if !expanded}<VisualPage bind:this={viewer} {id} bind:active={page} />{/if}
  {#if !page}
    <header>
      {#if picture}
        {#if versions.length}
          <button onclick={() => (board.picture = undefined)}>Mockups</button>
        {:else}
          <span>Imagem</span>
        {/if}
      {:else if expanded}
        <button onclick={toggle}>← Voltar ao chat</button>Visuals / Todas as versões
      {:else if selected}
        <select
          aria-label="Versão"
          value={selected.seq}
          onchange={(e) => (board.active = Number(e.currentTarget.value))}
        >
          {#each versions as v, i}<option value={v.seq}>Versão {i + 1}</option>{/each}
        </select>
        <button onclick={toggle}>Ver todas ⛶</button>
      {/if}
    </header>
    <div class="canvas" bind:this={scroller} bind:clientWidth={width} {@attach wheel}>
      {#if picture}
        {#key picture}<VisualImage name={picture} bind:zoom />{/key}
      {:else}
        {#each expanded ? versions : selected ? [selected] : [] as version (version.seq)}
          <section class={{ active: expanded && selected === version }}>
            {#if expanded}
              <button
                aria-pressed={selected === version}
                onclick={() => (board.active = version.seq)}
              >
                Versão {versions.indexOf(version) + 1} · {version.title}
                {selected === version ? '✓' : ''}
              </button>
            {/if}
            {#each version.screens as screen, i}
              <span>{screen.name}</span>
              <VisualFrame
                {screen}
                scale={
                  Math.min(
                    1,
                    Math.max(1, expanded ? Math.min(width * 0.42, 620) : width - 52) / screen.width,
                  ) * zoom
                }
                pick={(target) => {
                  board.active = version.seq;
                  board.selection =
                    version.title +
                    ' · V' +
                    (versions.indexOf(version) + 1) +
                    ' · tela ' +
                    (i + 1) +
                    ' ' +
                    screen.name +
                    ' · ' +
                    target;
                }}
              />
            {/each}
          </section>
        {:else}
          <p>Peça um mockup no chat.</p>
        {/each}
      {/if}
    </div>
    {#if selected || picture}
      <footer>
        <button aria-label="Reduzir" onclick={() => (zoom = Math.max(0.2, zoom - 0.1))}>−</button>
        <button title="Ajustar à área disponível" onclick={() => (zoom = 1)}>
          {Math.round(zoom * 100)}%
        </button>
        <button aria-label="Ampliar" onclick={() => (zoom = Math.min(5, zoom + 0.1))}>+</button>
      </footer>
    {/if}
    {#if selected && !picture}
      <button
        class="primary"
        disabled={!board.approve}
        onclick={() => {
          if (selected && board.approve) {
            expanded = false;
            void board.approve(selected);
          }
        }}
      >
        Aprovar e implementar V{versions.indexOf(selected) + 1}
      </button>
    {/if}
  {/if}
</div>

<style>
  .visual {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    background: var(--surface);
    padding-bottom: 10px;
  }
  .expanded {
    position: fixed;
    inset: 0;
    z-index: 1000;
    padding: 14px;
  }
  header,
  footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px;
  }
  footer {
    justify-content: center;
  }
  .canvas {
    flex: 1;
    overflow: auto;
    display: flex;
    align-items: flex-start;
    justify-content: safe center;
    gap: 30px;
    padding: 14px;
    background: radial-gradient(var(--line) 1px, transparent 1px) 0 0/16px 16px var(--canvas);
  }
  section {
    display: grid;
    justify-items: center;
    gap: 10px;
    padding: 8px;
    border-radius: 8px;
  }
  .active {
    outline: 2px solid var(--accent);
  }
  span,
  p {
    color: var(--muted);
  }
  button,
  select {
    padding: 8px;
    color: var(--text);
    background: var(--surface);
    border-radius: 8px;
  }
  .primary {
    background: var(--accent);
    color: var(--on-accent);
    align-self: center;
    width: min(100%, 440px);
  }
</style>
