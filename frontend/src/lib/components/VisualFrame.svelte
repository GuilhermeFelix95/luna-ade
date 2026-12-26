<script lang="ts">
  import { preview, type Screen } from '../visuals.ts';
  let { screen, scale, pick }: { screen: Screen; scale: number; pick?: (target: string) => void } =
    $props();
  const src = $derived(preview(screen.html));
</script>

<div style:width={screen.width * scale + 'px'} style:height={screen.height * scale + 'px'}>
  <iframe
    title={screen.name}
    sandbox="allow-scripts"
    srcdoc={src}
    width={screen.width}
    height={screen.height}
    style:transform={'scale(' + scale + ')'}
    inert={!pick}
    loading={pick ? 'eager' : 'lazy'}
  ></iframe>
</div>

<style>
  div {
    overflow: hidden;
    flex: none;
  }
  iframe {
    display: block;
    transform-origin: top left;
    border: 0;
    max-width: none;
  }
  iframe[inert] {
    pointer-events: none;
  }
</style>
