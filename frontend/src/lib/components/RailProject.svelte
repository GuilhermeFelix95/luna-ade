<script lang="ts">
  import type { Project, Session } from '../../../bindings/luna/internal/core';
  import { projectStatus } from '../projectStatus.ts';
  import Moon from './Moon.svelte';
  import ProjectIcon from './ProjectIcon.svelte';
  // One project in the collapsed bar: its conversations show beside it.
  let {
    project,
    sessions,
    selected,
    label,
    onopen,
  }: {
    project: Project;
    sessions: Session[];
    selected: string;
    label: (status: string) => string;
    onopen: (id: string) => void;
  } = $props();

  let at = $state<{ top: number; left: number }>();
  const status = $derived(projectStatus(sessions));
  const current = $derived(sessions.some((s) => s.id === selected));

  // Fixed: the tree around it scrolls and would clip the list.
  function show(event: Event) {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const height = Math.min(44 + sessions.length * 34, 360);
    at = { top: Math.max(8, Math.min(box.top, innerHeight - height - 8)), left: box.right };
  }
  const hide = () => (at = undefined);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="rail"
  onmouseenter={show}
  onmouseleave={hide}
  onfocusin={show}
  onfocusout={(e) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) hide();
  }}
  onkeydown={(e) => {
    if (e.key === 'Escape') hide();
  }}
>
  <button
    type="button"
    class={['tile', { current }]}
    aria-label={project.name}
    aria-expanded={!!at}
    onclick={show}
  >
    <ProjectIcon {project} />
    {#if status}<span class={['badge', status]} aria-hidden="true"></span>{/if}
  </button>
  {#if at}
    <div class="side" style:top="{at.top}px" style:left="{at.left}px">
      <div class="list">
        <p>{project.name}</p>
        {#each sessions as session (session.id)}
          <button
            type="button"
            aria-current={session.id === selected}
            title="{session.title}, {label(session.status)}"
            onclick={() => {
              hide();
              onopen(session.id);
            }}
          >
            <Moon status={session.status} live />
            <span>{session.title}</span>
          </button>
        {/each}
      </div>
    </div>
  {/if}
</div>

<style>
  .tile {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    padding: 0;
    border-radius: 10px;
    background: none;
  }
  .tile > :global(:not(.badge)) {
    scale: 1.5;
  }
  .tile:hover {
    background: var(--raise);
  }
  .tile.current {
    background: var(--surface);
    box-shadow: 0 0 0 1.5px var(--accent);
  }
  .badge {
    position: absolute;
    top: -1px;
    right: -1px;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    border: 2px solid var(--canvas);
  }
  .badge.waiting {
    background: var(--moon);
  }
  .badge.running {
    background: var(--accent);
  }
  .side {
    position: fixed;
    z-index: 30;
    padding-left: 8px; /* the pointer crosses it to reach the list */
  }
  .list {
    display: flex;
    flex-direction: column;
    width: 240px;
    max-height: 360px;
    overflow-y: auto;
    padding: 6px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 12px;
    box-shadow: var(--shadow);
  }
  p {
    margin: 0;
    padding: 4px 8px 6px;
    font-size: 12px;
    color: var(--muted);
  }
  .list button {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    justify-content: flex-start;
    padding: 7px 8px;
    border-radius: 8px;
    background: none;
    text-align: left;
    font-size: 13px;
  }
  .list button:hover,
  .list button:focus-visible,
  .list button[aria-current='true'] {
    background: var(--raise);
  }
  .list span:last-child {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
