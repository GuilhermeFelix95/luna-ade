<script module lang="ts">
  import type { Item as CachedItem } from '../../../bindings/luna/internal/core';

  const PAGE_SIZE = 40;
  const CACHE_LIMIT = 8;
  // Keeps already-visited conversations in memory so switching back renders on
  // the very first frame without a blank flash while refreshing from disk.
  const historyCache = new Map<string, CachedItem[]>();
  const hasMoreCache = new Map<string, boolean>();
  const existingCache = new Map<string, Record<string, string | undefined>>();

  function setLRU<V>(map: Map<string, V>, key: string, value: V) {
    map.delete(key);
    map.set(key, value);
    if (map.size > CACHE_LIMIT) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
  }
</script>

<script lang="ts">
  import { namesIn, withoutFolder } from '../files.ts';
  import { setFileLinks } from '../filelinks.ts';
  import { Events } from '@wailsio/runtime';
  import { onMount, tick, untrack } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Item, Session } from '../../../bindings/luna/internal/core';
  import { app, openFile, attempt, reload } from '../state.svelte.ts';
  import { waker } from '../wake.ts';
  import { texts } from '../texts.ts';
  import {
    blockedReason,
    blocks,
    errorText,
    mergeItem,
    mergeItems,
    providerEntries,
  } from '../view.ts';
  import {
    formatQuestionReply,
    hasQuestionFence,
    isPlanningTurn,
    parsePlanSummaryBlock,
    parseQuestionBlock,
    stripStreamingPlanSummaryBlock,
    stripStreamingQuestionBlock,
  } from '../questions.ts';
  import PlanCard from './PlanCard.svelte';
  import Markdown from './Markdown.svelte';
  import Panther from './Panther.svelte';
  import PrepButton from './PrepButton.svelte';
  import PrepCard from './PrepCard.svelte';
  import { moodOf, type Mood } from '../mood.ts';
  import BrowserButton from './BrowserButton.svelte';
  import { marked } from '../attachments.ts';
  import Approval from './Approval.svelte';
  import BranchPicker from './BranchPicker.svelte';
  import QuestionButton from './QuestionButton.svelte';
  import QuestionCard from './QuestionCard.svelte';
  import Attachments from './Attachments.svelte';
  import UserMessage from './UserMessage.svelte';
  import MessageMeta from './MessageMeta.svelte';
  import { answerFooters } from '../turns.ts';
  import FolderButton from './FolderButton.svelte';
  import CommandMenu from './CommandMenu.svelte';
  import ContextMeter from './ContextMeter.svelte';
  import AgentUsage from './AgentUsage.svelte';
  import Icon from './Icon.svelte';
  import IsolateButton from './IsolateButton.svelte';
  import ModelPicker from './ModelPicker.svelte';
  import { sendMessage } from '../plugins/plugins.svelte.ts';
  import Picker from './Picker.svelte';
  import Steps from './Steps.svelte';
  import Typed from './Typed.svelte';

  // The parent recreates this component for each session.
  let { session, onterminal }: { session: Session; onterminal: () => void } = $props();

  const cachedItems = untrack(() => historyCache.get(session.id));
  let items = $state.raw<Item[]>(cachedItems ?? []);
  let hasMore = $state(untrack(() => hasMoreCache.get(session.id) ?? false));
  let loadingMore = $state(false);
  let thread: HTMLDivElement;
  let content: HTMLDivElement;
  let field = $state<HTMLTextAreaElement>();
  let menu = $state<ReturnType<typeof CommandMenu>>();
  let failure = $state('');
  let attachments = $state<ReturnType<typeof Attachments>>();
  let sending = $state(false);
  let loaded = $state(cachedItems !== undefined); // until then an empty thread says nothing
  let positioned = $state(false); // hides the thread until initial scroll reaches the end

  const provider = $derived(session.agentId as keyof typeof texts.providers);
  const blocked = $derived(blockedReason(session.agentId, app.preferences));
  const busy = $derived(['starting', 'running', 'waiting_approval'].includes(session.status));
  const footers = $derived(answerFooters(items, busy));
  const grouped = $derived(blocks(items));

  // The thread follows its end until the user scrolls up to read.
  let alive = true;
  let following = true;
  let away = $state(false);
  let top = 0;
  let lastHeight = 0;
  let scrolling = false;
  let scrollTimer = 0;
  let followFrame = 0;
  // Items that arrived while open are typed; the saved ones are just shown.
  const fresh = new Set<number>();
  const atEnd = () => thread.scrollHeight - thread.scrollTop - thread.clientHeight < 40;
  const follow = () => {
    if (!alive || !following || !thread) return;
    const target = Math.max(0, thread.scrollHeight - thread.clientHeight);
    if (thread.scrollTop !== target) thread.scrollTop = target;
    top = thread.scrollTop;
    lastHeight = thread.scrollHeight;
    away = !atEnd();
  };
  const scheduleFollow = () => {
    if (!alive || !following || followFrame) return;
    followFrame = requestAnimationFrame(() => {
      followFrame = 0;
      follow();
    });
  };

  function onscroll() {
    const end = atEnd();
    const grewOrSame = thread.scrollHeight >= lastHeight;
    if (end) {
      following = true;
    } else if (thread.scrollTop < top && grewOrSame && !scrolling) {
      following = false; // ignore content shrinking or programmatic smooth scroll
    }
    top = thread.scrollTop;
    lastHeight = thread.scrollHeight;
    away = !end;
  }

  function onwheel(event: WheelEvent) {
    if (event.deltaY < 0 && thread.scrollHeight > thread.clientHeight) {
      following = false;
      scrolling = false;
    }
  }

  function goToEnd() {
    following = true;
    scrolling = true;
    away = false;
    thread.scrollTo({ top: thread.scrollHeight, behavior: 'smooth' });
    clearTimeout(scrollTimer);
    scrollTimer = window.setTimeout(() => {
      scrolling = false;
      if (thread) away = !atEnd();
    }, 500);
  }

  async function add(item: Item) {
    if (!alive) return;
    if (!items.some((i) => i.seq === item.seq)) {
      fresh.add(item.seq);
      if (item.type === 'user') {
        following = true;
        if (pendingUser && item.text === pendingUser.text) pendingUser = null;
      }
    }
    const next = mergeItem(items, item);
    items = next;
    setLRU(historyCache, session.id, next);
    scheduleFollow();
  }

  // An item only gets its real height when painted, some frames after it comes
  // into view, so the end is looked for during a few of them.
  async function toEnd() {
    await tick();
    const step = (left: number) => {
      if (!alive || !thread || !following) return;
      follow();
      if (left) requestAnimationFrame(() => step(left - 1));
    };
    step(5);
  }

  // The agent is opened while the user reads, so the answer starts sooner.
  const wake = waker(() => Sessions.Wake(session.id));
  $effect(() => untrack(() => wake()));

  onMount(() => {
    alive = true;
    const id = untrack(() => session.id);
    const observer = new ResizeObserver(() => {
      if (following) scheduleFollow();
      else if (thread) away = !atEnd();
    });
    observer.observe(thread);
    observer.observe(content);
    if (cachedItems && thread) {
      thread.scrollTop = thread.scrollHeight;
      positioned = true;
    }
    const off = Events.On('session.item', ({ data }) => {
      if (data.sessionId === id) void add(data.item);
    });
    void attempt(async () => {
      const page = await Sessions.HistoryPage(id, 0, PAGE_SIZE);
      if (!alive) return;
      const next = mergeItems(items, page.items ?? []);
      if (next !== items) {
        setLRU(historyCache, id, next);
        items = next;
      }
      if (!cachedItems || next.length === (page.items?.length ?? 0)) {
        hasMore = !!page.hasMore;
        setLRU(hasMoreCache, id, hasMore);
      }
      loaded = true;
      if (next !== cachedItems || !positioned) {
        await toEnd();
        if (!alive) return;
        positioned = true;
      }
      const queued = (await Sessions.Queue(id)) ?? [];
      if (!alive) return;
      app.queues[id] = queued;
    });
    return () => {
      alive = false;
      observer.disconnect();
      clearTimeout(scrollTimer);
      clearTimeout(checking);
      checking = 0;
      cancelAnimationFrame(followFrame);
      off();
    };
  });

  // Takes effect on the next message; the history goes along (no notice).
  async function switchTo(agentId: string) {
    failure = '';
    try {
      await Sessions.Switch(session.id, agentId);
      await reload();
    } catch (error) {
      failure = errorText(error);
    }
  }

  async function loadEarlier() {
    if (loadingMore || !hasMore || !items.length) return;
    loadingMore = true;
    const id = session.id;
    const beforeSeq = items[0].seq;
    const prevHeight = thread?.scrollHeight ?? 0;
    const prevTop = thread?.scrollTop ?? 0;
    try {
      const page = await Sessions.HistoryPage(id, beforeSeq, PAGE_SIZE);
      if (!alive) return;
      const next = mergeItems(items, page.items ?? []);
      setLRU(historyCache, id, next);
      items = next;
      hasMore = !!page.hasMore;
      setLRU(hasMoreCache, id, hasMore);
      await tick();
      if (alive && thread) {
        thread.scrollTop = prevTop + (thread.scrollHeight - prevHeight);
        top = thread.scrollTop;
        lastHeight = thread.scrollHeight;
      }
    } catch (error) {
      if (alive) failure = errorText(error);
    } finally {
      if (alive) loadingMore = false;
    }
  }

  // Names written in the conversation that are files of the session's folder.
  let known = $state.raw<Record<string, string | undefined>>(
    untrack(() => existingCache.get(session.id) ?? {}),
  );
  let checking = 0;
  let lastWorktree = untrack(() => session.worktree);
  const extractedBySeq = new Map<number, { rev: number; names: string[] }>();
  const checkedNames = new Set<string>(Object.keys(untrack(() => known)));

  async function check() {
    checking = 0;
    if (!alive) return;
    if (session.worktree !== lastWorktree) {
      lastWorktree = session.worktree;
      extractedBySeq.clear();
      checkedNames.clear();
    }
    const pending: string[] = [];
    for (const item of items) {
      const rev = item.rev ?? 0;
      let cached = extractedBySeq.get(item.seq);
      if (!cached || cached.rev !== rev) {
        cached = {
          rev,
          names: namesIn(
            withoutFolder(`${item.title ?? ''}\n${item.text ?? ''}`, session.worktree),
          ),
        };
        extractedBySeq.set(item.seq, cached);
      }
      for (const name of cached.names) {
        if (!checkedNames.has(name)) {
          checkedNames.add(name);
          pending.push(name);
        }
      }
    }
    const names = pending.slice(-500);
    if (!names.length) return;
    // Without the links the conversation reads the same: a failure is silent.
    const found = await Sessions.Existing(session.id, names).catch(() => null);
    if (!alive || !found) return;
    let changed = false;
    const merged: Record<string, string | undefined> = { ...known };
    for (const [k, v] of Object.entries(found)) {
      if (merged[k] !== v) {
        merged[k] = v;
        changed = true;
      }
    }
    if (changed) {
      setLRU(existingCache, session.id, merged);
      known = merged;
    }
  }

  $effect(() => {
    void [items, session.status, session.worktree];
    checking ||= window.setTimeout(check, 400);
    return () => {
      if (checking) {
        clearTimeout(checking);
        checking = 0;
      }
    };
  });

  setFileLinks({
    mentions: true,
    find: (name) => (Object.hasOwn(known, name) ? known[name] : undefined),
    open: (path) => openFile(session.id, path),
  });

  let questionOn = $state(false);
  const planningTurn = $derived(isPlanningTurn(items, questionOn));
  const lastUserSeq = $derived.by(() => {
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].type === 'user') return items[i].seq;
    }
    return -1;
  });

  // The active pending question card is pinned right above the composer so the
  // user can always see and answer it without scrolling. It only appears when
  // Planejamento is toggled on or explicitly invoked via @luna-plan / /luna-plan.
  const activeQuestion = $derived.by(() => {
    if (!planningTurn) return null;
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      if (item.type === 'user') break;
      if (item.type === 'question' && !item.resolved) {
        return { kind: 'mcp' as const, item };
      }
      if (item.type === 'message' && hasQuestionFence(item.text ?? '')) {
        const parsed = parseQuestionBlock(item.text ?? '');
        if (parsed) {
          return {
            kind: 'block' as const,
            item: { ...item, questions: parsed.questions, resolved: false },
          };
        }
      }
    }
    return null;
  });

  const queue = $derived(app.queues[session.id] ?? []);
  let editingQueue = $state(-1);
  let editingQueueText = $state('');
  let queueInput = $state<HTMLInputElement>();

  async function startEditQueue(index: number, text: string) {
    editingQueue = index;
    editingQueueText = text;
    await tick();
    queueInput?.select();
  }

  function saveEditQueue(index: number, oldText: string) {
    if (editingQueue !== index) return;
    const next = editingQueueText.trim();
    editingQueue = -1;
    if (!next || next === oldText) return;
    void attempt(() => Sessions.EditQueue(session.id, index, oldText, next));
  }
  // While the agent works, an empty box stops it; anything written is queued.
  const stops = $derived(busy && !app.drafts[session.id]?.trim());

  // The answer that just ended is celebrated for a moment.
  let done = $state(false);
  let worked = false;
  // Before the DOM changes: otherwise the panther leaves and comes back, and the
  // thread jumps as an answer ends.
  $effect.pre(() => {
    const ended = worked && session.status === 'idle';
    worked = busy;
    if (!ended) return;
    done = true;
    const timer = setTimeout(() => (done = false), 4000);
    return () => {
      clearTimeout(timer);
      done = false;
    };
  });
  let opening = $state(false);
  let pendingUser = $state<Item | null>(null);
  const mood = $derived.by((): Mood => {
    if (pendingUser) return 'think';
    const now = moodOf(session.status, items);
    return now === 'idle' && done ? 'done' : now;
  });

  // The list above the box, pinned question and panther take room from the thread:
  // keep its end in sight only when the active question identity changes.
  $effect.pre(() => {
    void [queue.length, mood, activeQuestion?.item.seq];
    if (thread && following) void toEnd();
  });

  const asksBrowser = (text: string) => /(^|\s)@luna-browser\b/.test(text);
  // Clear optimistic bubble if the message ended up queued or the turn stopped without sending.
  $effect(() => {
    if (!pendingUser) return;
    if (
      queue.length > 0 ||
      (!sending && (session.status === 'idle' || session.status === 'exited'))
    ) {
      pendingUser = null;
    }
  });
  // A message that asked for the browser stayed in the box: offer to try again.
  const retry = $derived(!!failure && asksBrowser(app.drafts[session.id] ?? ''));

  async function send() {
    const draft = app.drafts[session.id];
    const text = draft?.trim();
    if (!text || sending) return;
    sending = true;
    opening = asksBrowser(text);
    failure = '';
    following = true;
    const files = marked(text, app.attached[session.id] ?? []);
    const kept = app.attached[session.id];
    const optimistic = !busy && queue.length === 0;
    if (optimistic) {
      pendingUser = {
        seq: -1,
        type: 'user',
        text,
        files,
        resolved: false,
        at: Math.floor(Date.now() / 1000),
      } as Item;
      scheduleFollow();
    }
    // Emptied first: a message handed back must not be wiped afterwards.
    app.drafts[session.id] = '';
    app.attached[session.id] = [];
    try {
      await sendMessage(session.id, text, files); // waits in the queue while busy
    } catch (error) {
      if (optimistic) pendingUser = null;
      app.drafts[session.id] = draft;
      app.attached[session.id] = kept;
      failure = opening ? errorText(error, (message) => message) : errorText(error);
    }
    sending = false;
    opening = false;
  }

  function onkeydown(event: KeyboardEvent) {
    if (menu?.key(event)) return;
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void send();
    }
  }
</script>

<!-- A message being written: typed on screen, with a cursor while it grows. -->
{#snippet message(item: Item, text: string, streaming: boolean)}
  {const allowQ = $derived(planningTurn || item.seq < lastUserSeq)}
  {const qBlock = $derived(allowQ && hasQuestionFence(text) ? parseQuestionBlock(text) : null)}
  {#if qBlock}
    {#if qBlock.before}
      <Markdown text={qBlock.before} {streaming} />
    {/if}
    {#if activeQuestion?.item.seq !== item.seq}
      <QuestionCard
        item={{ ...item, questions: qBlock.questions, resolved: true }}
        onanswer={() => {}}
      />
    {/if}
    {#if qBlock.after}
      <Markdown text={qBlock.after} {streaming} />
    {/if}
  {:else}
    {const streamQ = $derived(
      allowQ && hasQuestionFence(text) ? stripStreamingQuestionBlock(text) : null,
    )}
    {#if streamQ?.streaming}
      {#if streamQ.before}
        <Markdown text={streamQ.before} {streaming} />
      {/if}
      <div class="question-loading muted" role="status">
        <span class="dot-pulse" aria-hidden="true"></span>
        Preparando perguntas…
      </div>
    {:else}
      {const planBlock = $derived(
        text.includes('luna-plan-summary') ? parsePlanSummaryBlock(text) : null,
      )}
      {const streamPlan = $derived(
        !planBlock && text.includes('luna-plan-summary')
          ? stripStreamingPlanSummaryBlock(text)
          : null,
      )}
      {#if planBlock}
        {#if planBlock.before}
          <Markdown text={planBlock.before} {streaming} />
        {/if}
        <PlanCard plan={planBlock.plan} />
        {#if planBlock.after}
          <Markdown text={planBlock.after} {streaming} />
        {/if}
      {:else if streamPlan?.streaming}
        {#if streamPlan.before}
          <Markdown text={streamPlan.before} {streaming} />
        {/if}
        <div class="question-loading muted" role="status">
          <span class="dot-pulse" aria-hidden="true"></span>
          Montando plano…
        </div>
      {:else}
        <Markdown {text} {streaming} />
      {/if}
    {/if}
  {/if}
{/snippet}

<div class="wrap">
  <div
    data-luna="conversation"
    class={['thread', { positioning: !positioned }]}
    bind:this={thread}
    {onscroll}
    {onwheel}
  >
    <div class="content" bind:this={content}>
      {#if hasMore}
        <div class="load-earlier">
          <button type="button" class="quiet" disabled={loadingMore} onclick={loadEarlier}>
            {texts.loadEarlier}
          </button>
        </div>
      {/if}
      {#each grouped as { seq, item, steps } (seq)}
        <div class="item">
          {#if steps}
            <Steps
              {steps}
              folder={session.worktree}
              {fresh}
              writing={busy && steps.at(-1)?.seq === items.at(-1)?.seq}
              onstep={scheduleFollow}
            />
          {:else if item.type === 'user'}
            <div class="user-row">
              <UserMessage {item} sessionId={session.id} />
              <div class="user-meta">
                {#if !busy && !session.archivedAt}
                  <button
                    type="button"
                    class="rewind-btn"
                    title={texts.rewindHere}
                    aria-label={texts.rewindHere}
                    onclick={() =>
                      attempt(async () => {
                        const text = await Sessions.Rewind(session.id, item.seq);
                        const next = items.filter((it) => it.seq < item.seq);
                        items = next;
                        setLRU(historyCache, session.id, next);
                        app.drafts[session.id] = text;
                      })
                    }
                  >
                    {texts.rewindHere}
                  </button>
                {/if}
                <MessageMeta at={item.at ?? 0} text={item.text ?? ''} end />
              </div>
            </div>
          {:else if item.type === 'message'}
            {const itemWriting = $derived(busy && item.seq === items.at(-1)?.seq)}
            <Typed
              text={item.text ?? ''}
              fresh={fresh.has(item.seq)}
              writing={itemWriting}
              onstep={scheduleFollow}
            >
              {#snippet children(text)}
                {@render message(item, text, itemWriting)}
              {/snippet}
            </Typed>
          {:else if item.type === 'plan'}
            <ul>
              {#each item.entries ?? [] as entry, i (i)}
                <li class={entry.status}>{entry.content}</li>
              {/each}
            </ul>
          {:else if item.type === 'prep'}
            <details>
              <summary>{texts.prepared} · {item.title}</summary>
              <pre class="log">{item.output}</pre>
            </details>
          {:else if item.type === 'approval'}
            <Approval
              {item}
              isolated={!!session.branch}
              onanswer={(option) =>
                attempt(() => Sessions.Respond(session.id, item.requestId ?? '', option))
              }
            />
          {:else if item.type === 'question'}
            {#if activeQuestion?.item.seq !== item.seq}
              <QuestionCard
                {item}
                onanswer={(answers) =>
                  attempt(() => Sessions.AnswerQuestion(session.id, item.requestId ?? '', answers))
                }
              />
            {/if}
          {:else}
            <div class="failure"><Markdown text={item.text ?? ''} plain /></div>
          {/if}
          {#if footers.get(steps?.at(-1)?.seq ?? item.seq)}
            {const footer = $derived(footers.get(steps?.at(-1)?.seq ?? item.seq)!)}
            <MessageMeta at={footer.at} text={footer.text} />
          {/if}
        </div>
      {/each}
      {#if pendingUser}
        <div class="user-row">
          <UserMessage item={pendingUser} sessionId={session.id} />
        </div>
      {/if}
      <PrepCard
        {session}
        onretry={send}
        onskip={send}
        onstop={() => attempt(() => Sessions.Cancel(session.id))}
      />
      {#if mood !== 'idle'}
        <div class="mood muted" role="status">
          <Panther {mood} size={44} />
          {texts.moods[mood]}
        </div>
      {/if}
      {#if opening}
        <p class="center muted" role="status">{texts.browserOpening}</p>
      {:else if loaded && !items.length && !blocked && !busy && !pendingUser}
        <p class="center muted">{texts.describeTask}</p>
      {/if}
      {#if blocked}
        <div class="center">
          <p>{blocked}</p>
          <div class="buttons">
            <button class="primary" onclick={() => (app.settingsOpen = true)}>
              {texts.openSettings}
            </button>
            <button onclick={onterminal}>{texts.goTerminal}</button>
          </div>
        </div>
      {/if}
    </div>
  </div>
  <button
    class={['down', { away }]}
    aria-label={texts.toEnd}
    title={texts.toEnd}
    tabindex={away ? 0 : -1}
    onclick={goToEnd}
  >
    <Icon name="down" />
  </button>
</div>

{#if failure}
  <p class="failure bar" role="alert">
    {failure}
    {#if retry}
      {#if failure.includes('browseros.com')}
        <button onclick={() => navigator.clipboard.writeText('https://browseros.com')}>
          {texts.copyAddress}
        </button>
      {/if}
      <button onclick={send}>{texts.retry}</button>
    {/if}
  </p>
{/if}
{#if activeQuestion && !blocked && !session.archivedAt}
  <div class="pinned-question">
    {#key activeQuestion.item.seq}
      <QuestionCard
        item={activeQuestion.item}
        onanswer={(answers) =>
          attempt(() =>
            activeQuestion.kind === 'mcp'
              ? Sessions.AnswerQuestion(session.id, activeQuestion.item.requestId ?? '', answers)
              : sendMessage(session.id, formatQuestionReply(answers), []),
          )
        }
      />
    {/key}
  </div>
{/if}
{#if !blocked && !session.archivedAt}
  <div
    data-luna="composer"
    class="composer"
    id={`attach-${session.id}`}
    data-file-drop-target
    data-drop={texts.dropToAttach}
  >
    <CommandMenu
      bind:this={menu}
      agentId={session.agentId}
      sessionId={session.id}
      {field}
      bind:text={app.drafts[session.id]}
    />
    {#if queue.length}
      <ul class="queue" aria-label={texts.queueLabel}>
        {#each queue as text, i (i)}
          <li>
            <small class="muted">{texts.queued}</small>
            {#if editingQueue === i}
              <input
                class="queue-edit"
                bind:this={queueInput}
                bind:value={editingQueueText}
                aria-label={texts.editQueue}
                onblur={() => saveEditQueue(i, text)}
                onkeydown={(event) => {
                  if (event.key === 'Enter') saveEditQueue(i, text);
                  if (event.key === 'Escape') editingQueue = -1;
                }}
              />
            {:else}
              <span title={text}>{text}</span>
              {#if i > 0}
                <button
                  class="quiet icon"
                  aria-label={texts.promoteQueue}
                  title={texts.promoteQueue}
                  onclick={() => attempt(() => Sessions.PromoteQueue(session.id, i, text))}
                >
                  <Icon name="up" />
                </button>
              {/if}
              <button
                class="quiet icon"
                aria-label={texts.editQueue}
                title={texts.editQueue}
                onclick={() => startEditQueue(i, text)}
              >
                <Icon name="pencil" />
              </button>
            {/if}
            <button
              class="quiet icon"
              aria-label={texts.unqueue}
              title={texts.unqueue}
              onclick={() => {
                editingQueue = -1;
                void attempt(() => Sessions.Unqueue(session.id, i, text));
              }}
            >
              <Icon name="close" />
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    <Attachments bind:this={attachments} draft={session.id} {field} />
    <textarea
      bind:this={field}
      onpaste={(event) => attachments?.paste(event)}
      oninput={() => wake()}
      rows="2"
      aria-label={texts.message}
      placeholder={texts.message}
      bind:value={app.drafts[session.id]}
      {onkeydown}
    ></textarea>
    <div class="controls">
      <button
        class="quiet icon"
        aria-label={texts.attach}
        title={texts.attach}
        onclick={() => attachments?.pick()}
      >
        <Icon name="clip" />
      </button>
      <Picker
        label={texts.agent}
        value={session.agentId}
        shown={texts.providers[provider]}
        entries={providerEntries(app.preferences)}
        onpick={switchTo}
        onsetup={() => (app.settingsOpen = true)}
      />
      <ModelPicker
        agentId={session.agentId}
        sessionId={session.id}
        status={session.status}
        onfail={(text) => (failure = text)}
      />
      <BrowserButton
        {session}
        {opening}
        sent={items.length}
        onfail={(error) => (failure = errorText(error))}
      />
      <ContextMeter sessionId={session.id} />
      <button
        class="primary send"
        aria-label={stops ? texts.stop : texts.send}
        title={stops ? texts.stop : texts.send}
        disabled={sending}
        onclick={() => (stops ? attempt(() => Sessions.Cancel(session.id)) : send())}
      >
        <Icon name={stops ? 'stop' : 'up'} />
      </button>
    </div>
  </div>
  <div class="under below">
    <FolderButton
      name={app.projects.find((p) => p.id === session.projectId)?.name ?? texts.noProject}
    />
    <IsolateButton {session} {busy} onfail={(error) => (failure = errorText(error))} />
    {#if session.projectId}
      <BranchPicker
        projectId={session.projectId}
        sessionId={session.id}
        onfail={(error) => (failure = errorText(error))}
      />
    {/if}
    <QuestionButton
      {session}
      bind:on={questionOn}
      onfail={(error) => (failure = errorText(error))}
    />
    {#if session.allowAll}
      <span class="allow-all" title={texts.allowAll} aria-label={texts.allowAll} role="img">
        <Icon name="zap" />
      </span>
    {/if}
    {#if session.agentId === 'luna-native'}<AgentUsage sessionId={session.id} />{/if}
    {#if session.branch}<PrepButton projectId={session.projectId} />{/if}
  </div>
{/if}

<style>
  .wrap {
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }
  .down {
    position: absolute;
    bottom: 10px;
    left: 50%;
    width: 34px;
    height: 34px;
    padding: 0;
    background: var(--surface);
    border-radius: 50%;
    box-shadow:
      0 0 0 1px var(--line),
      var(--shadow);
    translate: -50% 8px;
    opacity: 0;
    pointer-events: none;
    transition:
      opacity var(--motion-fast),
      translate var(--motion-fast);
  }
  .down.away {
    translate: -50% 0;
    opacity: 1;
    pointer-events: auto;
  }
  .allow-all {
    display: inline-flex;
    align-items: center;
    color: var(--error);
  }
  .thread {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 18px max(20px, calc(50% - 350px));
  }
  .content {
    display: flex;
    flex-direction: column;
    gap: 10px;
    flex: 1 0 auto;
  }
  .thread.positioning {
    visibility: hidden;
  }
  /* Skips layout and paint of what is off screen in long conversations. */
  .item {
    flex: none;
    content-visibility: auto;
    contain-intrinsic-height: auto 40px;
  }
  .user-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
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
    transition: opacity var(--motion-fast, 120ms) ease;
  }
  .user-row:hover .rewind-btn,
  .rewind-btn:focus-visible {
    opacity: 1;
  }
  .rewind-btn:hover {
    color: var(--text);
  }
  .pinned-question {
    flex: none;
    max-height: 34vh;
    overflow-y: auto;
    padding: 0 max(20px, calc(50% - 350px)) 8px;
  }
  .question-loading {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 10px 14px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--moon) 9%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--moon) 35%, transparent);
    font-size: 13px;
  }
  .dot-pulse {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: var(--moon);
    animation: pulse 1s ease-in-out infinite alternate;
  }
  @keyframes pulse {
    to {
      opacity: 0.35;
    }
  }
  .log {
    max-height: 200px;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .mood {
    display: flex;
    flex: none;
    align-items: center;
    gap: 10px;
  }
  .failure {
    color: var(--error);
  }
  ul {
    list-style: '○ ' inside;
  }
  li.completed {
    list-style-type: '● ';
  }
  .center {
    margin: auto;
    text-align: center;
  }
  .buttons {
    display: flex;
    justify-content: center;
    gap: 6px;
    margin-top: 12px;
  }
  .bar {
    padding: 6px 14px;
  }
  .composer {
    position: relative;
    flex: none;
    width: calc(100% - 40px);
    max-width: 700px;
    margin: 0 auto 6px;
    padding: 8px;
    background: var(--raise);
    border-radius: 14px;
    container-type: inline-size;
  }
  .below {
    width: calc(100% - 40px);
    max-width: 700px;
    margin: 0 auto 10px;
  }
  .composer:focus-within {
    box-shadow: 0 0 0 1px var(--accent);
  }
  textarea {
    display: block;
    width: 100%;
    resize: none;
    font: inherit;
    color: inherit;
    background: none;
    border: 0;
    outline: 0;
    padding: 6px 8px;
  }
  .controls {
    display: flex; /* one line: the pickers shorten their names to fit */
    gap: 8px;
    align-items: center;
  }
  .queue {
    display: grid;
    gap: 4px;
    max-height: 132px;
    margin-bottom: 4px;
    padding: 0;
    overflow: auto;
    list-style: none;
  }
  .queue li {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 2px 4px 2px 12px;
    background: var(--surface);
    border-radius: 10px;
    box-shadow: 0 0 0 1px var(--line);
  }
  .queue span {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .queue-edit {
    flex: 1;
    min-width: 0;
    padding: 3px 6px;
    border: 0;
    border-radius: 6px;
    background: var(--raise);
    color: var(--text);
    font: inherit;
    outline: none;
  }
  /* A narrow pane of the grid has no room for one line. */
  @container (max-width: 460px) {
    .controls {
      flex-wrap: wrap;
    }
  }
  .controls > :global(button.icon) {
    flex: none;
  }
  .send {
    flex: none;
    width: 34px;
    height: 34px;
    margin-left: auto;
    padding: 0;
    border-radius: 50%;
  }
  .load-earlier {
    display: flex;
    justify-content: center;
    padding: 4px 0 8px;
  }
</style>
