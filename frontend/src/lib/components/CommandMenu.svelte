<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Command } from '../../../bindings/luna/internal/core';
  import { plugins } from '../plugins/plugins.svelte.ts';
  import { texts } from '../texts.ts';
  import { dropMention, findCommands, insertCommand, mentionAt } from '../view.ts';

  // The list opened by "@" in a message box. The parent passes keys to key()
  // first; sessionId is empty before the session exists.
  let {
    agentId,
    sessionId = '',
    field,
    text = $bindable(),
  }: {
    agentId: string;
    sessionId?: string;
    field: HTMLTextAreaElement | undefined;
    text: string | undefined;
  } = $props();

  let caret = $state(-1); // -1: the box was not used yet
  let dismissed = $state(-1); // start of a mention closed with Escape
  let commands = $state.raw<Command[] | null>(null);
  let index = $state(0);
  let list = $state<HTMLDivElement>();

  const mention = $derived(caret < 0 ? null : mentionAt(text ?? '', caret));
  const open = $derived(!!mention && mention.start !== dismissed);
  // The plugins' commands come first; an agent's may have the same name.
  type Entry = Command | (typeof plugins.commands)[number];
  const found = $derived<Entry[]>(
    open ? findCommands<Entry>([...plugins.commands, ...(commands ?? [])], mention!.query) : [],
  );

  // Asked each time the list opens: a session's agent may have started since.
  let request = 0;
  $effect(() => {
    if (!open) return;
    const [agent, session, mine] = [agentId, sessionId, ++request];
    untrack(() => (index = 0));
    Sessions.Commands(agent, session).then(
      (next) => mine === request && (commands = next ?? []),
      () => mine === request && (commands = []),
    );
  });

  $effect(() => {
    void mention?.query;
    index = 0;
  });

  $effect(() => {
    const box = field;
    if (!box) return;
    const track = () => {
      const pos = box.selectionStart === box.selectionEnd ? box.selectionStart : -1;
      const hit = pos >= 0 ? mentionAt(box.value, pos) : null;
      if (!hit) {
        if (caret !== -1) caret = -1;
        if (dismissed !== -1) dismissed = -1;
        return;
      }
      caret = pos;
    };
    const onKeyup = (event: KeyboardEvent) => {
      if (
        event.key === 'ArrowLeft' ||
        event.key === 'ArrowRight' ||
        event.key === 'Home' ||
        event.key === 'End'
      ) {
        track();
      }
    };
    box.addEventListener('input', track);
    box.addEventListener('click', track);
    box.addEventListener('keyup', onKeyup);
    return () => {
      box.removeEventListener('input', track);
      box.removeEventListener('click', track);
      box.removeEventListener('keyup', onKeyup);
    };
  });

  async function pick(command: Entry) {
    if (!mention || !field) return;
    const run = 'run' in command ? command.run : undefined;
    const next = run
      ? dropMention(text ?? '', mention.start, caret)
      : insertCommand(text ?? '', mention.start, caret, command.name);
    text = next.text;
    caret = next.caret;
    await tick();
    field.focus();
    field.setSelectionRange(next.caret, next.caret);
    await run?.();
  }

  async function move(step: number) {
    index = (index + step + found.length) % found.length;
    await tick();
    list?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }

  /** Handles the keys of the open list, and says whether it did. */
  export function key(event: KeyboardEvent): boolean {
    if (!open || event.isComposing) return false;
    if (event.key === 'Escape') dismissed = mention!.start;
    else if (!found.length) return false;
    else if (event.key === 'ArrowDown') void move(1);
    else if (event.key === 'ArrowUp') void move(-1);
    else if (event.key === 'Tab' || (event.key === 'Enter' && !event.shiftKey))
      void pick(found[index]);
    else return false;
    event.preventDefault();
    return true;
  }
</script>

{#if open}
  <!-- Names and descriptions come from the agent: shown as text only. -->
  <div class="commands" role="listbox" aria-label={texts.commands} bind:this={list}>
    {#each found as command, i (`${i} ${command.name}`)}
      <button
        role="option"
        tabindex="-1"
        aria-selected={i === index}
        title={command.description}
        onpointerdown={(e) => e.preventDefault()}
        onclick={() => pick(command)}
      >
        <b>@{command.name}</b>
        <span>{command.description}</span>
      </button>
    {:else}
      <p>{commands ? texts.noCommand : texts.loadingCommands}</p>
    {/each}
  </div>
{/if}

<style>
  .commands {
    position: absolute;
    right: 0;
    bottom: calc(100% + 6px);
    left: 0;
    z-index: 6;
    display: grid;
    gap: 1px;
    max-height: 260px;
    overflow: auto;
    padding: 6px;
    text-align: left;
    background: var(--surface);
    border-radius: 12px;
    box-shadow:
      0 0 0 1px var(--line),
      var(--shadow);
    transform-origin: bottom center;
    animation: popover-in var(--motion-spring);
  }
  button {
    justify-content: flex-start;
    gap: 10px;
    min-width: 0;
    background: none;
    font-weight: 400;
  }
  button:hover,
  button[aria-selected='true'] {
    background: var(--raise);
    filter: none;
  }
  b {
    flex: none;
    font-weight: 600;
  }
  span,
  p {
    color: var(--muted);
  }
  span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  p {
    padding: 6px 12px;
  }
</style>
