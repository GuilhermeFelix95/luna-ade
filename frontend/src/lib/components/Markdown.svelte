<script lang="ts">
  import { Browser } from '@wailsio/runtime';
  import { getFileLinks } from '../filelinks.ts';
  import { linkify, markdown, type Block, type Inline } from '../markdown.ts';
  import FileName from './FileName.svelte';
  import Mentions from './Mentions.svelte';

  // plain: text that is not Markdown, shown as written but with its links.
  // streaming: avoids polluting the LRU markdown cache with intermediate prefixes.
  let {
    text,
    plain = false,
    streaming = false,
  }: { text: string; plain?: boolean; streaming?: boolean } = $props();

  const files = getFileLinks();
  const mentioned = (name: string) => (files?.mentions ? files.find(name) : undefined);
  const tree = $derived<Block[]>(
    plain ? [{ type: 'p', children: linkify(text) }] : markdown(text, !streaming),
  );

  let copiedAt = $state(-1);
  let copyTimer = 0;

  function copyCode(index: number, code: string) {
    void navigator.clipboard?.writeText(code).catch(() => {});
    copiedAt = index;
    clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => (copiedAt = -1), 1600);
  }
</script>

<!-- Every piece of the agent's text goes in as text, never as HTML. -->
{#snippet spans(nodes: Inline[])}
  {#each nodes as node, i (i)}
    {#if node.type === 'text'}
      <Mentions text={node.text} />
    {:else if node.type === 'code'}
      {const path = $derived(mentioned(node.text))}
      {#if path}<FileName {path} name={node.text} code />{:else}<code>{node.text}</code>{/if}
    {:else if node.type === 'file'}
      {const path = $derived(files?.find(node.path))}
      {#if path}
        <button class="link" title={path} onclick={() => files?.open(path)}>
          {@render spans(node.children)}
        </button>
      {:else}
        <span title={node.path}>{@render spans(node.children)}</span>
      {/if}
    {:else if node.type === 'link'}
      <button class="link" title={node.url} onclick={() => void Browser.OpenURL(node.url)}>
        {@render spans(node.children)}
      </button>
    {:else}
      <svelte:element this={node.type}>{@render spans(node.children)}</svelte:element>
    {/if}
  {/each}
{/snippet}

{#snippet blocks(list: Block[])}
  {#each list as block, i (i)}
    {#if block.type === 'p'}
      <p>{@render spans(block.children)}</p>
    {:else if block.type === 'heading'}
      <svelte:element this={`h${Math.min(block.level + 2, 6)}`}>
        {@render spans(block.children)}
      </svelte:element>
    {:else if block.type === 'code'}
      <div class="code-card">
        <div class="code-head">
          <span>{block.lang || 'código'}</span>
          <button
            type="button"
            class={['copy', { copied: copiedAt === i }]}
            onclick={() => copyCode(i, block.text)}
          >
            {copiedAt === i ? 'Copiado!' : 'Copiar'}
          </button>
        </div>
        <pre><code>{block.text}</code></pre>
      </div>
    {:else if block.type === 'rule'}
      <hr />
    {:else if block.type === 'quote'}
      <blockquote>{@render blocks(block.blocks)}</blockquote>
    {:else if block.type === 'list'}
      <svelte:element this={block.ordered ? 'ol' : 'ul'} start={block.ordered ? block.start : null}>
        {#each block.items as entry, j (j)}
          <li>{@render blocks(entry)}</li>
        {/each}
      </svelte:element>
    {:else}
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              {#each block.head as cell, j (j)}<th>{@render spans(cell)}</th>{/each}
            </tr>
          </thead>
          <tbody>
            {#each block.rows as row, j (j)}
              <tr>
                {#each row as cell, k (k)}<td>{@render spans(cell)}</td>{/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  {/each}
{/snippet}

<div class="md">{@render blocks(tree)}</div>

<style>
  .md {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    line-height: 1.64;
    overflow-wrap: anywhere;
    user-select: text;
  }
  p {
    margin: 0;
    max-width: 72ch;
    white-space: pre-wrap;
  }
  h3,
  h4,
  h5,
  h6 {
    margin: 6px 0 0;
    font-weight: 650;
    letter-spacing: -0.012em;
  }
  h3 {
    padding-bottom: 5px;
    border-bottom: 1px solid var(--line);
    font-size: 15.5px;
  }
  .md > h3:first-child {
    margin-top: 0;
  }
  h4 {
    font-size: 13.5px;
    color: var(--accent);
  }
  h5,
  h6 {
    font-size: 13px;
    color: var(--muted);
  }
  ul,
  ol {
    display: grid;
    gap: 5px;
    max-width: 72ch;
    margin: 0;
    padding-left: 20px;
  }
  ul {
    list-style: disc;
  }
  ol {
    list-style: decimal;
  }
  li::marker {
    color: var(--accent);
  }
  li > :global(* + *) {
    margin-top: 4px;
  }
  code {
    padding: 1px 6px;
    font-family: ui-monospace, 'JetBrains Mono', 'DejaVu Sans Mono', monospace;
    font-size: 0.87em;
    background: var(--raise);
    border: 1px solid var(--line);
    border-radius: 6px;
  }
  .code-card {
    background: var(--term);
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: hidden;
  }
  .code-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 5px 10px 5px 12px;
    background: var(--surface);
    border-bottom: 1px solid var(--line);
    font-family: ui-monospace, 'JetBrains Mono', 'DejaVu Sans Mono', monospace;
    font-size: 11.5px;
    color: var(--muted);
  }
  .copy {
    min-height: 22px;
    padding: 0 8px;
    font-size: 11.5px;
    border-radius: 6px;
    background: var(--raise);
    color: var(--muted);
  }
  .copy:hover {
    color: var(--text);
  }
  .copy.copied {
    color: var(--add);
  }
  pre {
    margin: 0;
    padding: 12px 14px;
    overflow: auto;
    font-family: ui-monospace, 'JetBrains Mono', 'DejaVu Sans Mono', monospace;
    font-size: 12.5px;
    line-height: 1.6;
  }
  pre code {
    padding: 0;
    border: 0;
    background: none;
    font-size: inherit;
  }
  blockquote {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 9px 14px;
    background: color-mix(in srgb, var(--accent) 8%, var(--surface));
    color: var(--text);
    border-left: 3px solid var(--accent);
    border-radius: 0 10px 10px 0;
    font-size: 13.5px;
  }
  hr {
    width: 100%;
    border: 0;
    border-top: 1px solid var(--line);
  }
  .table-wrap {
    overflow: auto;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 11px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }
  th {
    padding: 7px 12px;
    text-align: left;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--muted);
    background: var(--raise);
    border-bottom: 1px solid var(--line);
  }
  td {
    padding: 7px 12px;
    text-align: left;
    vertical-align: top;
    border-bottom: 1px solid var(--line);
    /* .md breaks anywhere, which shrinks a column to one letter. */
    overflow-wrap: break-word;
  }
  tbody tr:last-child td {
    border-bottom: 0;
  }
  tbody tr:nth-child(even) {
    background: color-mix(in srgb, var(--raise) 32%, transparent);
  }
  tbody tr:hover {
    background: color-mix(in srgb, var(--accent) 7%, transparent);
  }
  .link {
    display: inline;
    padding: 0;
    color: var(--accent);
    text-align: left;
    text-decoration: underline;
    text-underline-offset: 3px;
    background: none;
    border: 0;
    cursor: pointer;
  }
</style>
