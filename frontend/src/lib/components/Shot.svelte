<script lang="ts">
  import { texts } from '../texts.ts';

  // A picture an agent sent, kept by Luna. A click shows it larger.
  let { name }: { name: string } = $props();

  let big = $state(false);
</script>

<button
  class={{ big }}
  aria-label={big ? texts.shrinkImage : texts.enlargeImage}
  aria-pressed={big}
  onclick={() => (big = !big)}
>
  <img src={`/session-images/${name}`} alt={texts.agentImage} />
</button>

<style>
  button {
    display: block;
    justify-self: start;
    width: min(420px, 100%);
    height: auto;
    padding: 0;
    background: none;
    cursor: zoom-in;
  }
  button.big {
    width: 100%;
    cursor: zoom-out;
  }
  img {
    display: block;
    width: 100%;
    height: auto;
    border-radius: 12px;
    box-shadow: 0 0 0 1px var(--line);
  }
</style>
