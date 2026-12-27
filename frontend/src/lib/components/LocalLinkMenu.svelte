<script lang="ts">
  import Icon from './Icon.svelte';
  let {
    host,
    file = false,
    x,
    y,
    onclose,
    onpick,
  }: {
    host: string;
    file?: boolean;
    x: number;
    y: number;
    onclose: () => void;
    onpick: (visual: boolean) => void;
  } = $props();
  let menu: HTMLDialogElement;
  $effect(() => {
    if (!menu.open) menu.showModal();
    const box = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(x, innerWidth - box.width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, innerHeight - box.height - 8))}px`;
  });

  function onpointerdown(event: PointerEvent) {
    if (event.target !== menu) return;
    const rect = menu.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      onclose();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') onclose();
  }
</script>

<svelte:window {onpointerdown} {onkeydown} onresize={onclose} />

<dialog class="menu" aria-label="Abrir link" bind:this={menu}>
  <div class="host" title={host}>{host}</div>
  <button onclick={() => onpick(true)}><Icon name="visuals" />Abrir no Visuals</button>
  {#if !file}
    <button onclick={() => onpick(false)}>
      <Icon name="globe" />Abrir no navegador padrão<span><Icon name="external" /></span>
    </button>
  {/if}
</dialog>

<style>
  dialog.menu::backdrop {
    background: transparent;
    backdrop-filter: none;
    animation: none;
  }
  dialog.menu[open] {
    animation: none;
    margin: 0;
    inset: auto;

    color: var(--text);
    position: fixed;
    z-index: 20;
    display: flex;
    flex-direction: column;
    width: min(268px, calc(100vw - 16px));
    padding: 6px;
    gap: 2px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 14px;
    box-shadow: var(--shadow);
  }
  .host {
    margin: 0 6px 3px;
    padding: 6px 5px 10px;
    font-size: 12px;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    border-bottom: 1px solid var(--line);
  }
  button {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px;
    border-radius: 8px;
    background: none;
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
  }
  button :global(svg) {
    width: 16px;
    height: 16px;
    stroke: currentColor;
    fill: none;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
    color: var(--muted);
  }
  span {
    margin-left: auto;
    display: flex;
  }
  button:hover,
  button:focus-visible {
    background: var(--raise);
    color: var(--accent);
  }
  button:focus-visible {
    outline-offset: -2px;
  }
  button:hover :global(svg),
  button:focus-visible :global(svg) {
    color: var(--accent);
  }
</style>
