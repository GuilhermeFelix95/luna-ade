<script lang="ts">
  import { parseVisual, prose, marker } from '../visuals.ts';
  import { boards, openVisual } from '../visuals.svelte.ts';
  import Shot from './Shot.svelte';
  import VisualFrame from './VisualFrame.svelte';
  import type { Item, Session } from '../../../bindings/luna/internal/core';
  import { parseMessageSegments } from '../chat/segments.ts';
  import { withoutFolder } from '../files.ts';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import Approval from './Approval.svelte';
  import Icon from './Icon.svelte';
  import Markdown from './Markdown.svelte';
  import Mentions from './Mentions.svelte';
  import MessageMeta from './MessageMeta.svelte';
  import QuestionCard from './QuestionCard.svelte';
  import Typed from './Typed.svelte';
  import UserMessage from './UserMessage.svelte';

  let {
    session,
    item,
    fresh,
    optimisticSeqs,
    busy,
    isLast,
    planningTurn,
    lastUserSeq,
    activeQuestionSeq,
    footer,
    onrewind,
    onrespond,
    onanswerquestion,
  }: {
    session: Session;
    item: Item;
    fresh: Set<number>;
    optimisticSeqs: Set<number>;
    busy: boolean;
    isLast: boolean;
    planningTurn: boolean;
    lastUserSeq: number;
    activeQuestionSeq: number | null;
    footer?: { at: number; text: string; durationSec?: number };
    onrewind: (seq: number) => void;
    onrespond: (requestId: string, option: string) => void;
    onanswerquestion: (requestId: string, answers: string[]) => void;
  } = $props();

  const itemWriting = $derived(busy && isLast);
  const isFresh = $derived(fresh.has(item.seq));
  const animateUser = $derived(isFresh && !optimisticSeqs.has(item.seq));
  const allowQuestion = $derived(planningTurn || item.seq < lastUserSeq);
  const live = $derived(itemWriting || isFresh);
  const version = $derived(item.type === 'message' ? parseVisual(item.text ?? '', item.seq) : null);

  let stepOpen = $state(false);
  const toolTitle = $derived(
    item.type === 'tool' ? withoutFolder(item.title ?? '', session.worktree) : '',
  );
  const toolDetails = $derived(
    item.type === 'tool'
      ? [item.input === item.title ? '' : item.input, item.output].filter(Boolean).join('\n\n')
      : '',
  );
  const toolRunning = $derived(
    item.type === 'tool' && (item.status === 'pending' || item.status === 'in_progress'),
  );
</script>

{#snippet messageBody(text: string, streaming: boolean)}
  {const seg = $derived(parseMessageSegments(text, { allowQuestion, streaming }))}
  {#if seg.before}
    <Markdown text={seg.before} {streaming} />
  {/if}
  {#if seg.card?.kind === 'question' && seg.card.ready && activeQuestionSeq !== item.seq}
    <QuestionCard
      item={{ ...item, questions: seg.card.questions, resolved: true }}
      onanswer={() => {}}
    />
  {/if}
  {#if seg.after}
    <Markdown text={seg.after} {streaming} />
  {/if}
{/snippet}

<div
  class={[
    'item',
    {
      'turn-user': item.type === 'user',
      live,
      gone: item.type === 'plan' && !app.panes.length,
    },
  ]}
>
  {#if item.type === 'user'}
    <div class={['user-row', { 'animate-in': animateUser }]}>
      <UserMessage {item} sessionId={session.id} />
      <div class="user-meta">
        {#if !busy && !session.archivedAt}
          <button
            type="button"
            class="rewind-btn"
            title={texts.rewindHere}
            aria-label={texts.rewindHere}
            onclick={() => onrewind(item.seq)}
          >
            <svg
              viewBox="0 0 16 16"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M3 6h7a3.5 3.5 0 1 1 0 7H6" />
              <path d="M5.5 3.5 3 6l2.5 2.5" />
            </svg>
          </button>
        {/if}
        <MessageMeta at={item.at ?? 0} text={item.text ?? ''} end />
      </div>
    </div>
  {:else if item.type === 'message'}
    <div class={['assistant-body', { 'reply-in': isFresh }]}>
      <Typed text={prose(item.text ?? '')} fresh={isFresh} writing={itemWriting}>
        {#snippet children(text)}
          {@render messageBody(text, itemWriting)}
        {/snippet}
      </Typed>
      {#each item.images ?? [] as name (name)}<Shot {name} />{/each}
      {#if version}
        {const screen = $derived(version.screens[0])}
        <button class="visual-card" onclick={() => openVisual(session.id, item.seq)}>
          <VisualFrame {screen} scale={Math.min(145 / screen.width, 125 / screen.height)} />
          <span>
            {version.title} · V{(boards[session.id]?.versions.findIndex(
              (v) => v.seq === item.seq,
            ) ?? 0) + 1}<br />Abrir no Visuals ↗
          </span>
        </button>
      {:else if item.text?.includes(marker)}
        <p>{itemWriting ? 'Gerando prévia…' : 'Prévia inválida. Peça uma nova versão.'}</p>
      {/if}
    </div>
  {:else if item.type === 'tool'}
    <div class={['timeline-tool', item.status ?? 'completed', { open: stepOpen }]}>
      {#if toolDetails}
        <button
          type="button"
          class="tool-row"
          aria-expanded={stepOpen}
          onclick={() => (stepOpen = !stepOpen)}
        >
          <span
            class={['status-dot', item.status ?? 'completed', { pulse: toolRunning }]}
            aria-hidden="true"
          ></span>
          <span class="tool-title"><Mentions text={toolTitle} /></span>
          <span class="tool-chevron" aria-hidden="true"><Icon name="down" /></span>
        </button>
        {#if stepOpen}
          <pre class="tool-output">{toolDetails}</pre>
        {/if}
      {:else}
        <div class="tool-row static">
          <span
            class={['status-dot', item.status ?? 'completed', { pulse: toolRunning }]}
            aria-hidden="true"
          ></span>
          <span class="tool-title"><Mentions text={toolTitle} /></span>
        </div>
      {/if}
      {#if item.images?.length}
        <div class="tool-shots">
          {#each item.images as name (name)}<Shot {name} />{/each}
        </div>
      {/if}
    </div>
  {:else if item.type === 'thought'}
    <div class={['timeline-thought', { open: stepOpen || itemWriting }]}>
      <button
        type="button"
        class="thought-toggle"
        aria-expanded={stepOpen || itemWriting}
        onclick={() => (stepOpen = !stepOpen)}
      >
        <span class={['thought-dot', { pulse: itemWriting }]} aria-hidden="true"></span>
        <span>{itemWriting ? `${texts.thought}…` : texts.thought}</span>
        <span class="tool-chevron" aria-hidden="true"><Icon name="down" /></span>
      </button>
      {#if stepOpen || itemWriting}
        <div class="thought-body muted">
          <Typed text={item.text ?? ''} fresh={isFresh} writing={itemWriting}>
            {#snippet children(text)}
              <Markdown {text} streaming={itemWriting} />
            {/snippet}
          </Typed>
        </div>
      {/if}
    </div>
  {:else if item.type === 'plan'}
    <!-- A single session shows it in the floating card. -->
    {#if app.panes.length}
      <ul class="plan-list">
        {#each item.entries ?? [] as entry, i (i)}
          <li class={entry.status}>{entry.content}</li>
        {/each}
      </ul>
    {/if}
  {:else if item.type === 'prep'}
    <details class="prep-details">
      <summary>{texts.prepared} · {item.title}</summary>
      <pre class="log">{item.output}</pre>
    </details>
  {:else if item.type === 'approval'}
    <Approval
      {item}
      isolated={!!session.branch}
      onanswer={(option) => onrespond(item.requestId ?? '', option)}
    />
  {:else if item.type === 'question'}
    {#if activeQuestionSeq !== item.seq}
      <QuestionCard
        {item}
        onanswer={(answers) => onanswerquestion(item.requestId ?? '', answers)}
      />
    {/if}
  {:else}
    <div class="failure"><Markdown text={item.text ?? ''} plain /></div>
  {/if}
  {#if footer}
    <div class="foot">
      <MessageMeta at={footer.at} text={footer.text} durationSec={footer.durationSec} />
    </div>
  {/if}
</div>

<style>
  .visual-card {
    display: flex;
    align-items: center;
    gap: 18px;
    background: var(--surface);
    color: var(--accent);
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: 14px;
    text-align: left;
    white-space: normal;
    max-width: 100%;
  }
  .gone {
    display: none;
  }
  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 8px;
    margin-top: 4px;
  }
  .foot :global(.meta) {
    margin-top: 0;
  }
  .item {
    flex: none;
    content-visibility: auto;
    contain-intrinsic-height: auto 64px;
  }
  .item.live {
    content-visibility: visible;
  }
  .item.turn-user {
    margin-top: 10px;
  }
  .item.turn-user:first-child {
    margin-top: 0;
  }
  .user-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .user-row.animate-in {
    animation: item-in var(--motion-spring) backwards;
  }
  .assistant-body {
    display: grid;
    gap: 10px;
  }
  .assistant-body.reply-in {
    animation: reply-in var(--motion-base) backwards;
  }
  .user-meta {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
  }
  .rewind-btn {
    padding: 0;
    border: none;
    background: none;
    color: var(--muted);
    font: inherit;
    font-size: 11px;
    cursor: pointer;
    opacity: 0;
    transition: opacity var(--motion-fast) ease;
  }
  .user-row:hover .rewind-btn,
  .rewind-btn:focus-visible {
    opacity: 1;
  }
  .rewind-btn:hover {
    color: var(--text);
  }
  .plan-list {
    list-style: '○ ' inside;
  }
  .plan-list li.completed {
    list-style-type: '● ';
  }
  .prep-details summary {
    cursor: pointer;
    color: var(--muted);
    font-size: 13px;
  }
  .log {
    max-height: 200px;
    margin-top: 6px;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--term);
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .failure {
    color: var(--error);
  }
  .timeline-tool {
    display: grid;
    gap: 6px;
    min-width: 0;
  }
  .tool-row {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    width: fit-content;
    max-width: 100%;
    min-height: 26px;
    padding: 3px 8px;
    border-radius: 7px;
    background: transparent;
    color: var(--muted);
    font-size: 12.5px;
    font-weight: 450;
    text-align: left;
  }
  button.tool-row:hover,
  .timeline-tool.open button.tool-row {
    background: var(--raise);
    color: var(--text);
  }
  .tool-row.static {
    cursor: default;
  }
  .tool-title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .timeline-tool.failed .tool-title {
    color: var(--error);
  }
  .status-dot,
  .thought-dot {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    flex: none;
    background: var(--add);
  }
  .status-dot.pending,
  .status-dot.in_progress,
  .thought-dot {
    background: var(--accent);
  }
  .status-dot.failed {
    background: var(--error);
  }
  .status-dot.pulse,
  .thought-dot.pulse {
    animation: step-pulse 1.2s ease-in-out infinite;
  }
  .tool-chevron {
    display: inline-flex;
    color: var(--muted);
    transition: transform var(--motion-fast);
  }
  .tool-chevron :global(svg) {
    width: 12px;
    height: 12px;
  }
  .timeline-tool.open .tool-chevron,
  .timeline-thought.open .tool-chevron {
    transform: rotate(180deg);
  }
  .tool-output {
    max-height: 260px;
    margin-left: 11px;
    padding: 10px 12px;
    border-left: 2px solid var(--line);
    border-radius: 0 8px 8px 0;
    background: var(--term);
    font-size: 12px;
    line-height: 1.5;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .tool-shots {
    display: grid;
    gap: 8px;
    margin-left: 11px;
  }
  .timeline-thought {
    display: grid;
    gap: 4px;
    min-width: 0;
  }
  .thought-toggle {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    width: fit-content;
    min-height: 24px;
    padding: 2px 8px;
    border-radius: 7px;
    background: transparent;
    color: var(--muted);
    font-size: 12px;
    font-weight: 450;
  }
  .thought-toggle:hover,
  .timeline-thought.open .thought-toggle {
    background: var(--raise);
    color: var(--text);
  }
  .thought-body {
    margin-left: 11px;
    padding: 4px 0 4px 12px;
    border-left: 2px solid var(--line);
    font-size: 12.5px;
    line-height: 1.5;
  }
  @keyframes step-pulse {
    0%,
    100% {
      opacity: 1;
      transform: scale(1);
    }
    50% {
      opacity: 0.4;
      transform: scale(0.8);
    }
  }
  @keyframes item-in {
    from {
      opacity: 0;
      transform: translateY(8px) scale(0.985);
    }
  }
  @keyframes reply-in {
    from {
      opacity: 0;
      transform: translateY(5px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .user-row.animate-in,
    .assistant-body.reply-in {
      animation: none;
    }
  }
</style>
