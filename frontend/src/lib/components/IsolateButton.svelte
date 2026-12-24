<script lang="ts">
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Session } from '../../../bindings/luna/internal/core';
  import { reload } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import FirstCommitDialog from './FirstCommitDialog.svelte';
  import Icon from './Icon.svelte';

  // Moves a conversation to a copy of its own. It does not come back.
  let {
    session,
    busy,
    onfail,
  }: { session: Session; busy: boolean; onfail: (error: unknown) => void } = $props();

  let canIsolate = $state(false);
  let needsCommit = $state(false);
  let asking = $state(false);
  let moving = $state(false);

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

  async function answer(confirmed: boolean) {
    asking = false;
    if (!confirmed) return;
    needsCommit = false; // made by now, if it was missing
    canIsolate = true;
    moving = true;
    try {
      await Sessions.Isolate(session.id);
      await reload();
    } catch (error) {
      onfail(error);
    }
    moving = false;
  }
</script>

<button
  type="button"
  class={['chip', 'tree', { on }]}
  aria-pressed={on}
  aria-disabled={off}
  aria-label={hint}
  title={hint}
  onclick={() => !off && (asking = true)}
>
  <Icon name="branch" />
  <span>{texts.worktree}</span>
</button>
{#if asking && needsCommit}
  <FirstCommitDialog projectId={session.projectId} moving onanswer={answer} />
{:else if asking}
  <ConfirmDialog
    title={texts.moveTitle}
    body={texts.moveBody}
    confirm={texts.moveConfirm}
    onanswer={answer}
  />
{/if}

<style>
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
