<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Session } from '../../../bindings/luna/internal/core';
  import { app, attempt } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import PrepDialog from './PrepDialog.svelte';

  // The preparation of the session's copy, while it runs or after it failed.
  let {
    session,
    onretry,
    onskip,
    onstop,
  }: { session: Session; onretry: () => void; onskip: () => void; onstop: () => void } = $props();

  const run = $derived(app.preps[session.id]);
  const terminal = $derived(session.agentId.endsWith('-terminal'));
  const failed = $derived(run?.state === 'failed');
  let adjusting = $state(false);
  let log = $state<HTMLPreElement>();

  onMount(() => {
    const id = untrack(() => session.id);
    void attempt(async () => (app.preps[id] = await Sessions.PrepState(id)));
  });

  $effect(() => {
    void run?.output;
    if (log) log.scrollTop = log.scrollHeight;
  });

  async function skip() {
    await attempt(() => Sessions.SkipPrep(session.id));
    onskip();
  }
</script>

{#if run?.state === 'run' || run?.state === 'failed'}
  <section class="prep" aria-label={texts.prepCard}>
    <b class={{ danger: failed }}>{failed ? texts.prepFailed : texts.prepRunning}</b>
    {#if run.copied?.length}<p>✓ {texts.copied(run.copied.join(', '))}</p>{/if}
    {#if run.skipped?.length}<p class="muted">{texts.skipped(run.skipped.join(', '))}</p>{/if}
    {#if run.command}
      <p>
        {failed ? '✕' : '●'}
        <code>{run.command}</code>
        {failed ? texts.exitedWith(run.code) : `· ${run.seconds} s`}
      </p>
    {/if}
    {#if run.output}<pre bind:this={log}>{run.output}</pre>{/if}
    {#if !terminal}<p class="muted">{failed ? texts.notSent : texts.willSend}</p>{/if}
    <div class="buttons">
      {#if failed}
        <button class="primary" onclick={onretry}>{texts.retry}</button>
        <button onclick={skip}>{terminal ? texts.openAnyway : texts.sendAnyway}</button>
        <button class="quiet" onclick={() => (adjusting = true)}>{texts.adjustPrep}</button>
      {:else}
        <button onclick={onstop}>{texts.stop}</button>
      {/if}
    </div>
  </section>
  {#if adjusting}
    <PrepDialog projectId={session.projectId} onclose={() => (adjusting = false)} />
  {/if}
{/if}

<style>
  .prep {
    display: grid;
    flex: none;
    gap: 8px;
    padding: 12px 14px;
    background: var(--raise);
    border: 1px solid var(--line);
    border-radius: 12px;
  }
  pre {
    max-height: 160px;
    margin: 0;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .danger {
    color: var(--error);
  }
</style>
