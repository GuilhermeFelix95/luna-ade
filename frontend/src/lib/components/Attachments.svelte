<script lang="ts">
  import { Events } from '@wailsio/runtime';
  import { onMount, tick } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Attached } from '../../../bindings/luna/internal/core';
  import { addFiles, marked, removeMark } from '../attachments.ts';
  import { app } from '../state.svelte.ts';
  import { isHidden } from '../paste.ts';
  import { texts } from '../texts.ts';
  import { errorText } from '../view.ts';
  import Icon from './Icon.svelte';
  import Shot from './Shot.svelte';

  // The files of one message box. draft: the key of its text in app.drafts.
  let { draft, field }: { draft: string; field: HTMLTextAreaElement | undefined } = $props();

  let failure = $state('');
  const files = $derived.by(() => {
    const attached = app.attached[draft];
    if (!attached?.length) return [];
    return marked(app.drafts[draft] ?? '', attached);
  });

  async function add(added: Attached[], tooBig: string[] = []) {
    const text = app.drafts[draft] ?? '';
    const caret = field?.selectionStart ?? text.length;
    const next = addFiles(text, app.attached[draft] ?? [], caret, added);
    app.drafts[draft] = next.text;
    app.attached[draft] = next.files;
    for (const file of next.refused) void Sessions.Detach(file.id);
    failure = [
      ...tooBig.map(texts.attachedTooBig),
      ...(next.refused.length ? [texts.attachedTooMany] : []),
    ].join(' ');
    await tick();
    field?.focus();
    field?.setSelectionRange(next.caret, next.caret);
  }

  export async function pick() {
    try {
      const { files: added, tooBig } = await Sessions.PickAttachments();
      await add(added ?? [], tooBig ?? []);
    } catch (error) {
      failure = errorText(error);
    }
  }

  const base64 = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });

  // What is pasted has no path: its bytes are sent. Text pastes as usual.
  export function paste(event: ClipboardEvent) {
    const data = event.clipboardData;
    if (!data) return;
    if (isHidden(data)) {
      event.preventDefault();
      void pasteHidden();
      return;
    }
    const pasted = [...data.files];
    if (!pasted.length) return;
    event.preventDefault();
    void (async () => {
      const added: Attached[] = [];
      try {
        for (const file of pasted) {
          added.push(await Sessions.AttachPasted(file.name || 'print.png', await base64(file)));
        }
        await add(added);
      } catch (error) {
        await add(added);
        failure = errorText(error);
      }
    })();
  }

  async function pasteHidden() {
    try {
      const { files: added, tooBig } = await Sessions.AttachClipboard();
      await add(added ?? [], tooBig ?? []);
    } catch (error) {
      failure = errorText(error);
    }
  }

  function remove(file: Attached) {
    app.drafts[draft] = removeMark(app.drafts[draft] ?? '', file);
    app.attached[draft] = (app.attached[draft] ?? []).filter((f) => f.id !== file.id);
    void Sessions.Detach(file.id);
  }

  onMount(() =>
    Events.On('attachments.dropped', ({ data }) => {
      if (data.target === `attach-${draft}`) void add(data.files ?? [], data.tooBig ?? []);
    }),
  );
</script>

{#if failure}<p class="failure" role="alert">{failure}</p>{/if}
{#if files.length}
  <ul>
    {#each files as file (file.id)}
      <li title={file.name}>
        {#if file.image}
          <Shot name={`staging/${file.id}`} look="thumb" />
          <b class="tag">{file.mark}</b>
        {:else}
          <span class="doc"><Icon name="file" />{file.name}<b>{file.mark}</b></span>
        {/if}
        <button
          class="remove"
          aria-label={texts.removeAttached(file.name)}
          title={texts.removeAttached(file.name)}
          onclick={() => remove(file)}
        >
          <Icon name="close" />
        </button>
      </li>
    {/each}
  </ul>
{/if}

<style>
  ul {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 0;
    padding: 6px 4px 8px;
    list-style: none;
    text-align: left;
  }
  li {
    position: relative;
    display: flex;
    min-height: 48px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 10px;
  }
  b {
    font-size: 10px;
    font-weight: 600;
  }
  .tag {
    position: absolute;
    left: 4px;
    bottom: 3px;
    padding: 0 4px;
    color: #fff;
    background: #000b;
    border-radius: 5px;
    pointer-events: none;
  }
  .doc {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 12px;
  }
  .doc b {
    color: var(--muted);
  }
  .doc :global(svg) {
    width: 16px;
    height: 16px;
  }
  .remove {
    position: absolute;
    top: -7px;
    right: -7px;
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    min-height: 0;
    padding: 0;
    background: var(--raise);
    border: 1px solid var(--line);
    border-radius: 50%;
  }
  .remove :global(svg) {
    width: 10px;
    height: 10px;
  }
  .failure {
    margin: 0 8px 6px;
    color: var(--error);
    font-size: 12px;
    text-align: left;
  }
</style>
