<script lang="ts">
  import { Sessions } from '../../../bindings/luna/internal/app';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { prepSummary } from '../prep.ts';
  import Icon from './Icon.svelte';
  import PrepDialog from './PrepDialog.svelte';

  // Opens what the project's new copies get, and says what that is.
  let { projectId }: { projectId: string } = $props();

  let summary = $state('');
  let open = $state(false);

  $effect(() => {
    void app.prepChanges;
    Sessions.PrepSetup(projectId).then(
      (setup) => (summary = prepSummary(setup.files?.length ?? 0, setup.command)),
      () => (summary = ''),
    );
  });
</script>

<button
  type="button"
  class="quiet icon"
  aria-label={summary ? `${texts.prepHint}: ${summary}` : texts.prepSet}
  title={summary ? `${texts.prepHint}: ${summary}` : texts.prepSet}
  onclick={() => (open = true)}
>
  <Icon name="settings" />
</button>
{#if open}
  <PrepDialog {projectId} onclose={() => (open = false)} />
{/if}
