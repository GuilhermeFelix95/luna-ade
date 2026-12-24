<script lang="ts">
  import { texts } from '../texts.ts';

  export type Action = 'newFile' | 'newFolder' | 'rename' | 'move' | 'delete';

  // x, y: where it was asked for; kept inside the window.
  let {
    x,
    y,
    dir,
    onpick,
    onclose,
  }: {
    x: number;
    y: number;
    dir: boolean;
    onpick: (action: Action) => void;
    onclose: () => void;
  } = $props();

  const items = $derived<[Action, string, string?][]>([
    ...(dir
      ? ([
          ['newFile', texts.newFileHere],
          ['newFolder', texts.newFolderHere],
        ] as [Action, string][])
      : []),
    ['rename', texts.renameItem, 'F2'],
    ['move', texts.moveTo],
    ['delete', texts.deleteItem, 'Del'],
  ]);

  let menu: HTMLDivElement;
  $effect(() => {
    const box = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(x, innerWidth - box.width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, innerHeight - box.height - 8))}px`;
    menu.querySelector('button')?.focus();
  });

  function onpointerdown(event: PointerEvent) {
    if (!menu.contains(event.target as Node)) onclose();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') onclose();
  }
</script>

<svelte:window {onpointerdown} {onkeydown} onresize={onclose} />

<div class="menu" role="menu" bind:this={menu}>
  {#each items as [action, label, key] (action)}
    <button role="menuitem" onclick={() => onpick(action)}>
      {label}<small>{key ?? ''}</small>
    </button>
  {/each}
</div>

<style>
  .menu {
    position: fixed;
    z-index: 20;
    display: flex;
    flex-direction: column;
    min-width: 190px;
    padding: 4px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 10px;
    box-shadow: var(--shadow);
  }
  button {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    font-weight: 400;
    background: none;
  }
  button:hover {
    background: var(--raise);
  }
  small {
    color: var(--muted);
  }
</style>
