<script lang="ts">
  import { parseVisual, prose, marker } from '../visuals.ts';
  import { boards, openVisual } from '../visuals.svelte.ts';
  import Shot from './Shot.svelte';
  import VisualFrame from './VisualFrame.svelte';
  import type { Item, Session } from '../../../bindings/luna/internal/core';
  import { parseMessageSegments } from '../chat/segments.ts';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import Approval from './Approval.svelte';
  import Markdown from './Markdown.svelte';
  import MessageMeta from './MessageMeta.svelte';
  import QuestionCard from './QuestionCard.svelte';
  import Steps from './Steps.svelte';
  import Typed from './Typed.svelte';
  import UserMessage from './UserMessage.svelte';

  let {
    session,
    item,
    activity,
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
    activity?: Item[];
    fresh: Set<number>;
    optimisticSeqs: Set<number>;
    busy: boolean;
    isLast: boolean;
    planningTurn: boolean;
    lastUserSeq: number;
    activeQuestionSeq: number | null;
    footer?: { at: number; text: string };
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
  {#if footer || activity?.length}
    <div class="foot">
      {#if footer}<MessageMeta at={footer.at} text={footer.text} />{/if}
      {#if activity?.length}
        <Steps steps={activity} folder={session.worktree} {fresh} writing={false} />
      {/if}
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
