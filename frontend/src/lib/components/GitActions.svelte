<script lang="ts">
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Publication } from '../../../bindings/luna/internal/services';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { errorText } from '../view.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import PrDialog from './PrDialog.svelte';

  let {
    id,
    publication,
    summary,
    onchanged,
  }: {
    id: string;
    publication: Publication | null;
    summary: string;
    onchanged: () => Promise<void>;
  } = $props();

  let busy = $state(false);
  let notice = $state('');
  let failed = $state(false);
  let link = $state('');
  // Frozen when the dialog opens: the push is of what the user read.
  let pushing = $state.raw<Publication | null>(null);
  let opening = $state.raw<Publication | null>(null);

  const message = $derived(app.commitMessages[id] ?? '');
  const hasOutgoing = $derived((publication?.outgoing?.length ?? 0) > 0);

  async function run(action: () => Promise<string>) {
    busy = true;
    notice = '';
    link = '';
    try {
      notice = await action();
      failed = false;
    } catch (error) {
      notice = errorText(error);
      failed = true;
    }
    await onchanged();
    busy = false;
  }

  const commit = () =>
    run(async () => {
      await Sessions.Commit(id, message);
      app.commitMessages[id] = '';
      return texts.commitDone;
    });

  const push = (seen: Publication) =>
    run(async () => {
      await Sessions.Push(id, seen.head, seen.url);
      return texts.pushDone;
    });

  const openPR = (title: string, body: string) =>
    run(async () => {
      link = await Sessions.CreatePR(id, title, body);
      return texts.prDone;
    });

  function pushDetail(p: Publication) {
    const lines = [texts.pushCommits, ...(p.outgoing ?? [])];
    if (p.unreviewed?.length) lines.push('', texts.pushUnreviewed, ...p.unreviewed);
    return lines.join('\n');
  }

  // Why the pull request button is off, when there is something to say.
  const blocked = $derived(
    publication?.prBlocked && publication.prBlocked !== 'not_pushed'
      ? errorText(publication.prBlocked)
      : '',
  );
</script>

<input
  aria-label={texts.commitMessage}
  placeholder={texts.commitMessage}
  bind:value={() => message, (v) => (app.commitMessages[id] = v)}
  onkeydown={(e) => {
    if (e.key === 'Enter' && publication?.committable && message.trim()) void commit();
  }}
/>
<div class="row">
  <button
    class="primary"
    disabled={busy || !publication?.committable || !message.trim()}
    onclick={commit}
  >
    {texts.commit}
  </button>
  <button
    disabled={busy || !publication?.remote || !hasOutgoing}
    onclick={() => (pushing = publication)}
  >
    {texts.push}
  </button>
  <button
    disabled={busy || !publication || !!publication.prBlocked}
    onclick={() => (opening = publication)}
  >
    {texts.openPR}
  </button>
</div>
<p class={['note', failed && notice ? 'failure' : 'muted']} role="status" title={notice}>
  {#if notice}
    {notice}
    {#if link}<span class="link">{link}</span>{/if}
  {:else if blocked}
    {blocked}
  {:else}
    {summary && `${summary}.`}
    {publication?.committable ? texts.toCommit(publication.committable) : texts.commitNote}
  {/if}
</p>

{#if pushing}
  <ConfirmDialog
    title={texts.pushTitle(pushing.branch, pushing.remote)}
    detail={pushDetail(pushing)}
    body={texts.pushBody(pushing.url)}
    confirm={texts.send}
    onanswer={(confirmed) => {
      const seen = pushing;
      pushing = null;
      if (confirmed && seen) void push(seen);
    }}
  />
{/if}
{#if opening}
  <PrDialog
    branch={opening.branch}
    remote={opening.remote}
    onanswer={(pr) => {
      opening = null;
      if (pr) void openPR(pr.title, pr.body);
    }}
  />
{/if}

<style>
  input {
    width: 100%;
  }
  .row {
    display: flex;
    gap: 6px;
    margin: 6px 0 4px;
  }
  .note {
    font-size: 12px;
    line-height: 1.3;
    max-height: 2.6em;
    overflow: auto;
    overflow-wrap: anywhere;
  }
  .failure {
    color: var(--error);
  }
  .link {
    user-select: text;
  }
</style>
