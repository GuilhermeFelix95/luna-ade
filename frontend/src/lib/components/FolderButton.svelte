<script lang="ts">
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';

  // Says where the session works; a click starts one somewhere else.
  let { name }: { name: string } = $props();
</script>

<button
  type="button"
  class="chip"
  aria-label={texts.projectChip(name)}
  title={texts.projectChip(name)}
  onclick={() => {
    app.adding = false;
    app.picking = true;
  }}
>
  <Icon name="folder" />
  <span>{name}</span>
</button>
