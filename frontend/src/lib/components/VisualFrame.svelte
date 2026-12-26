<script lang="ts">
  import { preview, type Screen } from '../visuals.ts';
  let { screen, scale, pick }: { screen: Screen; scale: number; pick?: (target: string) => void } =
    $props();
  const src = $derived(preview(screen.html));
  function ready(e: Event) {
    const doc = (e.currentTarget as HTMLIFrameElement).contentDocument;
    if (!doc || !pick) return;
    for (const el of doc.body.querySelectorAll<HTMLElement>('*')) {
      el.tabIndex = 0;
      el.onkeydown = (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          event.stopPropagation();
          el.click();
        }
      };
    }
    doc.onclick = (event) => {
      const el = event.target as HTMLElement;
      if (el === doc.body || el === doc.documentElement) return;
      doc.querySelector('[data-picked]')?.removeAttribute('data-picked');
      el.dataset.picked = '';
      pick?.(
        el.localName +
          ' #' +
          Array.from(doc.body.querySelectorAll('*')).indexOf(el) +
          ' ' +
          el.innerText.slice(0, 60),
      );
    };
  }
</script>

<div style:width={screen.width * scale + 'px'} style:height={screen.height * scale + 'px'}>
  <iframe
    title={screen.name}
    sandbox="allow-same-origin"
    srcdoc={src}
    width={screen.width}
    height={screen.height}
    style:transform={'scale(' + scale + ')'}
    onload={ready}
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
