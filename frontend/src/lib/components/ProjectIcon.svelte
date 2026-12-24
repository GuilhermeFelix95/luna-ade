<script lang="ts">
  import type { Project } from '../../../bindings/luna/internal/core';

  let { project }: { project: Project } = $props();

  // The icon that would not draw; a new one is tried again.
  let broken = $state('');
  const icon = $derived(project.icon === broken ? '' : project.icon);
</script>

{#if icon}
  <img src={icon} alt="" width="16" height="16" onerror={() => (broken = icon)} />
{:else}
  <span aria-hidden="true">{project.name.slice(0, 1).toUpperCase()}</span>
{/if}

<style>
  img,
  span {
    display: block;
    width: 16px;
    height: 16px;
    border-radius: 4px;
    object-fit: contain;
  }
  span {
    font-size: 10px;
    font-weight: 700;
    line-height: 16px;
    text-align: center;
    background: var(--line);
    color: var(--text);
  }
</style>
