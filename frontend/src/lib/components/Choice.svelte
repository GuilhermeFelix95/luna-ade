<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import { arrowed } from '../choice.ts';
  import Icon from './Icon.svelte';

  export interface Option {
    value: string;
    name: string;
    detail: string;
    icon?: ComponentProps<typeof Icon>['name'];
    image?: string; // without icon or image, the first letter of the name
  }

  // One of a few, all in sight.
  let {
    label,
    value,
    options,
    onpick,
  }: {
    label: string;
    value: string;
    options: Option[];
    onpick: (value: string) => void;
  } = $props();

  let group: HTMLDivElement;
  const at = $derived(options.findIndex((o) => o.value === value));

  // Tab enters the group at the chosen card; the arrows choose another.
  function onkeydown(event: KeyboardEvent) {
    const next = arrowed(event.key, at, options.length);
    if (next === undefined) return;
    event.preventDefault();
    group.querySelectorAll('button')[next].focus();
    onpick(options[next].value);
  }
</script>

<!-- svelte-ignore a11y_interactive_supports_focus -->
<div class="choice" role="radiogroup" aria-label={label} bind:this={group} {onkeydown}>
  {#each options as option, i (option.value)}
    <button
      type="button"
      role="radio"
      aria-checked={option.value === value}
      tabindex={i === Math.max(at, 0) ? 0 : -1}
      onclick={() => onpick(option.value)}
    >
      <span class="art" aria-hidden="true">
        {#if option.icon}
          <Icon name={option.icon} />
        {:else if option.image}
          <span class="image" style:background-image={`url("${option.image}")`}></span>
        {:else}
          {option.name.slice(0, 1)}
        {/if}
      </span>
      <b>{option.name}</b>
      <span class="mark" aria-hidden="true"></span>
      <small>{option.detail}</small>
    </button>
  {/each}
</div>

<style>
  .choice {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 10px;
  }
  button {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-content: start;
    align-items: start;
    gap: 2px 10px;
    padding: 12px;
    font-weight: 400;
    text-align: left;
    background: var(--surface);
    border-radius: 12px;
    box-shadow: 0 0 0 1px var(--line);
  }
  button[aria-checked='true'] {
    background: var(--raise);
    box-shadow: 0 0 0 2px var(--accent);
  }
  b {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  small {
    grid-column: 2;
    color: var(--muted);
    line-height: 1.45;
  }
  .mark {
    grid-column: 3;
    grid-row: 1;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1.5px var(--line);
  }
  [aria-checked='true'] .mark {
    box-shadow: inset 0 0 0 5px var(--accent);
  }
  .art {
    display: grid;
    grid-row: 1 / span 2;
    place-items: center;
    width: 34px;
    height: 34px;
    overflow: hidden;
    font-weight: 700;
    color: var(--muted);
    background: var(--canvas);
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px var(--line);
  }
  .image {
    width: 100%;
    height: 100%;
    background-size: cover;
    background-position: center;
  }
</style>
