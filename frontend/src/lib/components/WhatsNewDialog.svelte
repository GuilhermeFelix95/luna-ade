<script lang="ts">
  import { onMount } from 'svelte';
  import { Browser } from '@wailsio/runtime';
  import { closeWhatsNew, luna } from '../selfupdate.svelte.ts';
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';
  import Markdown from './Markdown.svelte';

  let dialog: HTMLDialogElement;

  onMount(() => {
    dialog.showModal();
  });

  function openRelease() {
    const tag = luna.whatsNewVersion ? `/tag/v${luna.whatsNewVersion}` : '/latest';
    void Browser.OpenURL(`https://github.com/GuilhermeFelix95/luna-ade/releases${tag}`);
  }
</script>

<dialog
  bind:this={dialog}
  class="whats-new"
  aria-label={texts.whatsNewTitle}
  onclose={closeWhatsNew}
>
  <header>
    <div class="title-wrap">
      {#if luna.whatsNewVersion}
        <span class="badge">{texts.whatsNewBadge(luna.whatsNewVersion)}</span>
      {/if}
      <h2>{texts.whatsNewTitle}</h2>
    </div>
    <button
      type="button"
      class="quiet icon"
      aria-label={texts.close}
      title={texts.close}
      onclick={() => dialog.close()}
    >
      <Icon name="close" />
    </button>
  </header>

  <div class="notes">
    {#if luna.whatsNewLoading}
      <p class="muted">{texts.whatsNewLoading}</p>
    {:else if luna.whatsNewNotes}
      <Markdown text={luna.whatsNewNotes} plain />
    {:else}
      <p class="muted">{texts.whatsNewEmpty}</p>
    {/if}
  </div>

  <footer>
    <button type="button" class="link" onclick={openRelease}>
      {texts.whatsNewOpenGitHub}
    </button>
    <!-- svelte-ignore a11y_autofocus -->
    <button type="button" class="primary" autofocus onclick={() => dialog.close()}>
      {texts.whatsNewGotIt}
    </button>
  </footer>
</dialog>

<style>
  .whats-new {
    width: 520px;
    max-width: calc(100vw - 32px);
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }
  .title-wrap {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .badge {
    display: inline-flex;
    align-items: center;
    width: fit-content;
    padding: 2px 8px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    color: var(--accent);
    font-size: 12px;
    font-weight: 600;
  }
  h2 {
    font-size: 17px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .notes {
    background: var(--raise);
    border-radius: 12px;
    box-shadow: inset 0 0 0 1px var(--line);
    padding: 14px 16px;
    max-height: min(360px, 50vh);
    overflow: auto;
  }
  footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding-top: 4px;
  }
  .link {
    background: none;
    color: var(--accent);
    padding: 0;
    min-height: 28px;
    text-decoration: underline;
  }
  .link:hover {
    filter: brightness(1.15);
  }
</style>
