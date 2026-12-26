<script lang="ts">
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Session } from '../../../bindings/luna/internal/core';
  import { app, reload } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { prepSummary } from '../prep.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import FirstCommitDialog from './FirstCommitDialog.svelte';
  import Icon from './Icon.svelte';
  import PrepDialog from './PrepDialog.svelte';

  import { parentKey } from '../families.ts';
  import { show } from '../grid.svelte.ts';
  let {
    session,
    busy,
    onfail,
  }: { session: Session; busy: boolean; onfail: (error: unknown) => void } = $props();

  let canIsolate = $state(false);
  let needsCommit = $state(false);
  let asking = $state(false);
  let moving = $state(false);
  let preparing = $state(false);
  let prep = $state('');

  const on = $derived(!!session.branch);
  const off = $derived(on || busy || moving || !(canIsolate || needsCommit));
  const hint = $derived(
    on
      ? texts.inCopyHint(session.branch)
      : !session.projectId
        ? texts.noProjectNoCopy
        : !canIsolate && !needsCommit
          ? texts.errors.no_commits
          : busy
            ? texts.isolateWait
            : needsCommit
              ? texts.needsCommit
              : texts.isolate,
  );

  $effect(() => {
    if (!session.projectId) return;
    Sessions.Inspect(session.projectId).then(
      (folder) => ([canIsolate, needsCommit] = [folder.canIsolate, folder.needsCommit]),
      () => (canIsolate = needsCommit = false),
    );
  });

  $effect(() => {
    void app.prepChanges;
    if (!asking || !session.projectId) return;
    Sessions.PrepSetup(session.projectId).then(
      (setup) => (prep = prepSummary(setup.files?.length ?? 0, setup.command)),
      () => (prep = ''),
    );
  });

  async function answer(confirmed: boolean) {
    asking = false;
    if (!confirmed) return;
    needsCommit = false; // made by now, if it was missing
    canIsolate = true;
    moving = true;
    try {
      const source = session;
      const draft = app.drafts[source.id] ?? '';
      const child = await Sessions.Create(
        source.projectId,
        source.agentId,
        draft.trim().split('\n')[0].slice(0, 60) || source.title,
        source.allowAll,
        true,
      );
      localStorage.setItem(parentKey(child.id), source.id);
      app.drafts[child.id] = draft;
      if (app.drafts[source.id] === draft) {
        app.drafts[source.id] = '';
        app.attached[child.id] = app.attached[source.id] ?? [];
        app.attached[source.id] = [];
      }
      await reload();
      if (!app.newIn && app.selected === source.id) show(child.id);
    } catch (error) {
      onfail(error);
    }
    moving = false;
  }
</script>

<button
  type="button"
  class={['quiet', 'icon', 'tree', { on }]}
  aria-pressed={on}
  aria-disabled={off}
  aria-label={hint}
  title={hint}
  onclick={() => !off && (asking = true)}
>
  <Icon name="branch" />
</button>
{#if asking && needsCommit}
  <FirstCommitDialog projectId={session.projectId} moving onanswer={answer} />
{:else if asking}
  <ConfirmDialog
    title={texts.moveTitle}
    body={texts.moveBody}
    confirm={texts.moveConfirm}
    onanswer={answer}
  >
    {#snippet extra()}
      <p class="prep">
        <span class="muted">{texts.prepLine}: {prep || texts.prepNone}</span>
        <button type="button" class="quiet" onclick={() => (preparing = true)}>
          {texts.adjust}
        </button>
      </p>
    {/snippet}
  </ConfirmDialog>
{/if}
{#if preparing}
  <PrepDialog projectId={session.projectId} onclose={() => (preparing = false)} />
{/if}

<style>
  .prep {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .tree[aria-disabled='true'] {
    cursor: default;
  }
  .tree[aria-disabled='true']:not(.on) {
    opacity: 0.45;
  }
  .tree[aria-disabled='true']:hover {
    background: none;
    filter: none;
  }
  .tree.on {
    color: var(--accent);
    background: var(--raise);
  }
</style>
