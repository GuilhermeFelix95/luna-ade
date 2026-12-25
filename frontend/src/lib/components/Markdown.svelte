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
      <pre><code>{block.text}</code></pre>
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
      <div class="wide">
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
    gap: 8px;
    overflow-wrap: anywhere;
    user-select: text;
  }
  p {
    margin: 0;
    white-space: pre-wrap;
  }
  h3,
  h4,
  h5,
  h6 {
    margin: 4px 0 0;
    font-size: 15px;
    font-weight: 600;
  }
  h4,
  h5,
  h6 {
    font-size: 13px;
  }
  ul,
  ol {
    margin: 0;
    padding-left: 22px;
  }
  ul {
    list-style: disc;
  }
  ol {
    list-style: decimal;
  }
  li > :global(* + *) {
    margin-top: 4px;
  }
  code {
    padding: 1px 5px;
    font-family: ui-monospace, 'JetBrains Mono', 'DejaVu Sans Mono', monospace;
    font-size: 0.92em;
    background: var(--raise);
    border-radius: 5px;
  }
  pre {
    margin: 0;
    padding: 10px 12px;
    overflow: auto;
    background: var(--raise);
    border-radius: 10px;
  }
  pre code {
    padding: 0;
    background: none;
  }
  blockquote {
    display: grid;
    gap: 8px;
    margin: 0;
    padding-left: 12px;
    color: var(--muted);
    border-left: 3px solid var(--line);
  }
  hr {
    width: 100%;
    border: 0;
    border-top: 1px solid var(--line);
  }
  .wide {
    overflow: auto;
  }
  table {
    border-collapse: collapse;
  }
  th,
  td {
    padding: 4px 10px;
    text-align: left;
    vertical-align: top;
    border: 1px solid var(--line);
    /* .md breaks anywhere, which shrinks a column to one letter. */
    overflow-wrap: break-word;
  }
  .link {
    display: inline;
    padding: 0;
    color: var(--accent);
    text-align: left;
    text-decoration: underline;
    background: none;
    border: 0;
    cursor: pointer;
  }
</style>
