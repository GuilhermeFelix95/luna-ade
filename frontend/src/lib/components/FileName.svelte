<script lang="ts">
  import { getFileLinks } from '../filelinks.ts';

  // A name that opens the file. It may sit inside a <summary>, which must not
  // toggle on the same click.
  let { path, name, code = false }: { path: string; name: string; code?: boolean } = $props();

  const links = getFileLinks();

  function open(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    links?.open(path);
  }
</script>

<button class={['file', { code }]} title={path} onclick={open}>{name}</button>

<style>
  .file {
    display: inline;
    min-height: 0;
    padding: 0;
    font: inherit;
    color: var(--accent);
    text-align: left;
    text-decoration: underline;
    text-underline-offset: 3px;
    background: none;
    border: 0;
    cursor: pointer;
  }
  .code {
    display: inline-flex;
    align-items: center;
    padding: 1px 6px;
    font-family: ui-monospace, 'JetBrains Mono', 'DejaVu Sans Mono', monospace;
    font-size: 0.85em;
    text-decoration: none;
    background: color-mix(in srgb, var(--accent) 11%, transparent);
    border: 1px solid color-mix(in srgb, var(--accent) 26%, transparent);
    border-radius: 6px;
  }
</style>
