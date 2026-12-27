<script lang="ts">
  import { boards, openVisual } from '../visuals.svelte.ts';
  import { parseVisual, type Version } from '../visuals.ts';
  import { Events } from '@wailsio/runtime';
  import { onMount, tick, untrack } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Item, Session } from '../../../bindings/luna/internal/core';
  import { marked } from '../attachments.ts';
  import {
    pendingFirst,
    pendingMessage,
    getCachedExisting,
    getCachedHasMore,
    getCachedHistory,
    setCachedExisting,
    setCachedHasMore,
    setCachedHistory,
  } from '../chat/history.ts';
  import { createThreadScroll } from '../chat/scroll.svelte.ts';
  import { setFileLinks } from '../filelinks.ts';
  import { parseMessageSegments } from '../chat/segments.ts';
  import { namesIn, withoutFolder } from '../files.ts';
  import { moodOf, type Mood } from '../mood.ts';
  import { latestPlan } from '../plan.ts';
  import { plugins, sendMessage } from '../plugins/plugins.svelte.ts';
  import {
    formatQuestionReply,
    hasQuestionFence,
    isPlanningTurn,
    parseQuestionBlock,
  } from '../questions.ts';
  import { app, attempt, openFile, reload } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { timeline } from '../timeline.ts';
  import { answerFooters, formatDuration } from '../turns.ts';
  import {
    applyItemDelta,
    blockedReason,
    errorText,
    mergeItem,
    mergeItems,
    type TextDelta,
  } from '../view.ts';
  import { waker } from '../wake.ts';
  import { families } from '../families.ts';
  import { visualAddress, visualTarget } from '../visualAddress.ts';
  import LocalLinkMenu from './LocalLinkMenu.svelte';
  import { Browser } from '@wailsio/runtime';
  import ChatComposer from './ChatComposer.svelte';
  import WorktreeThreadDrawer from './WorktreeThreadDrawer.svelte';
  import ActivityCard from './ActivityCard.svelte';
  import ChatItem from './ChatItem.svelte';
  import Icon from './Icon.svelte';
  import PlanCard from './PlanCard.svelte';
  import PrepCard from './PrepCard.svelte';
  import QuestionCard from './QuestionCard.svelte';
  import UserMessage from './UserMessage.svelte';

  const PAGE_SIZE = 40;

  // The parent recreates this component for each session.
  let { session, onterminal }: { session: Session; onterminal: () => void } = $props();

  const cachedItems = untrack(() => getCachedHistory(session.id));
  let items = $state.raw<Item[]>(cachedItems ?? []);
  let hasMore = $state(untrack(() => getCachedHasMore(session.id)));
  let loadingMore = $state(false);
  let loaded = $state(cachedItems !== undefined);
  let failure = $state('');
  let sending = $state(false);
  let opening = $state(false);
  let questionOn = $state(false);
  let pendingReply = $state<Item | null>(null);
  let openThreadId = $state<string | null>(null);
  let replyThreadId = $state<string | null>(null);
  const childThreads = $derived.by(() => {
    const tree = families(
      app.sessions.filter((s) => s.projectId === session.projectId && !s.archivedAt),
      (id) => app.sessions.find((s) => s.id === id)?.parentId ?? null,
      {},
    );
    return tree.children.get(session.id) ?? [];
  });
  const openThread = $derived(childThreads.find((t) => t.id === openThreadId) ?? null);
  const replyThread = $derived(childThreads.find((t) => t.id === replyThreadId) ?? null);
  const first = $derived(app.firstMessages[session.id]);
  const initial = $derived(pendingFirst(first, items));
  const pendingUser = $derived(initial ?? pendingReply);

  $effect(() => {
    if (first && (!initial || queue.length || session.status === 'error')) {
      delete app.firstMessages[session.id];
    }
  });

  let thread: HTMLDivElement;
  let content: HTMLDivElement;

  const scroll = createThreadScroll();
  const blocked = $derived(
    plugins.drivers.some((d) => d.id === session.agentId)
      ? ''
      : blockedReason(session.agentId, app.preferences),
  );
  const busy = $derived(['starting', 'running', 'waiting_approval'].includes(session.status));
  const footers = $derived(answerFooters(items, busy));
  // A single session shows the plan in the floating card, not in the thread.
  const rows = $derived(timeline(items, app.panes.length ? [] : ['plan']));
  let nowSec = $state(Math.floor(Date.now() / 1000));
  $effect(() => {
    if (!busy) return;
    nowSec = Math.floor(Date.now() / 1000);
    const id = window.setInterval(() => {
      nowSec = Math.floor(Date.now() / 1000);
    }, 1000);
    return () => clearInterval(id);
  });
  const liveStartedAt = $derived.by(() => {
    if (!busy) return 0;
    const lastUser = items.findLast((i) => i.type === 'user');
    return lastUser?.at ?? 0;
  });
  const liveElapsed = $derived(
    busy && liveStartedAt > 0 && nowSec > liveStartedAt
      ? formatDuration(nowSec - liveStartedAt)
      : '',
  );
  const queue = $derived(app.queues[session.id] ?? []);
  // For the floating card.
  $effect(() => {
    const steps = latestPlan(items);
    if (steps) app.plans[session.id] = steps;
  });
  const floatingPlan = $derived(app.floatingPlans[session.id]);
  let planExpanded = $state(false);
  $effect(() => {
    if (!planningTurn) {
      delete app.floatingPlans[session.id];
      return;
    }
    let found: { kind: 'plan' | 'question'; ready: boolean; plan: string; stage: number } | null =
      null;
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (it.seq <= lastUserSeq) break;
      if (!it.text || (it.type !== 'message' && it.type !== 'assistant')) continue;
      const streaming = busy && it.seq === lastSeq;
      const allowQuestion = planningTurn || it.seq < lastUserSeq;
      const seg = parseMessageSegments(it.text, { allowQuestion, streaming });
      if (seg.card?.kind === 'plan') {
        found = {
          kind: 'plan',
          ready: seg.card.ready,
          plan: seg.card.plan,
          stage: seg.card.stage,
        };
        break;
      }
      if (seg.card?.kind === 'question' && !seg.card.ready) {
        found = { kind: 'question', ready: false, plan: '', stage: seg.card.stage };
        break;
      }
    }
    if (!found) {
      delete app.floatingPlans[session.id];
      return;
    }
    const prev = app.floatingPlans[session.id];
    app.floatingPlans[session.id] = {
      ...found,
      minimized: prev ? prev.minimized : false,
    };
  });
  const lastSeq = $derived(items.at(-1)?.seq ?? -1);
  const planningTurn = $derived(isPlanningTurn(items, questionOn));
  const lastUserSeq = $derived.by(() => {
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].type === 'user') return items[i].seq;
    }
    return -1;
  });

  // Items arriving while open animate/type; persisted history renders immediately.
  let alive = true;
  let flushFrame = 0;
  let resyncing = false;
  const queuedItems = new Map<number, Item>();
  const queuedDeltas: TextDelta[] = [];
  const fresh = new Set<number>();
  const optimisticSeqs = new Set<number>();

  async function resyncLatest() {
    if (resyncing || !alive) return;
    resyncing = true;
    try {
      const page = await Sessions.HistoryPage(session.id, 0, PAGE_SIZE);
      if (!alive) return;
      const next = mergeItems(items, page.items ?? []);
      if (next !== items) {
        items = next;
        setCachedHistory(session.id, next);
      }
    } catch {
      // Transient resync failure; next flush or reload will recover.
    } finally {
      resyncing = false;
    }
  }

  function flushQueuedItems() {
    flushFrame = 0;
    if (!alive || (!queuedItems.size && !queuedDeltas.length)) return;
    let next = items;
    let needResync = false;
    for (const delta of queuedDeltas) {
      if (!next.some((i) => i.seq === delta.seq)) fresh.add(delta.seq);
      const res = applyItemDelta(next, delta);
      next = res.items;
      if (res.gap) needResync = true;
    }
    queuedDeltas.length = 0;
    for (const item of queuedItems.values()) {
      if (!next.some((i) => i.seq === item.seq)) fresh.add(item.seq);
      next = mergeItem(next, item);
    }
    queuedItems.clear();
    if (next !== items) {
      items = next;
      setCachedHistory(session.id, next);
    }
    if (needResync) void resyncLatest();
  }

  function addDelta(delta: TextDelta) {
    if (!alive) return;
    queuedDeltas.push(delta);
    if (!flushFrame) flushFrame = requestAnimationFrame(flushQueuedItems);
  }

  function add(item: Item) {
    if (!alive) return;
    if (item.type === 'user' || item.type === 'question' || item.type === 'approval') {
      if (flushFrame) {
        cancelAnimationFrame(flushFrame);
        flushQueuedItems();
      }
      if (!items.some((i) => i.seq === item.seq)) {
        fresh.add(item.seq);
        if (item.type === 'user') {
          scroll.setFollowing(true);
          if (initial || (pendingReply && item.text === pendingReply.text)) {
            optimisticSeqs.add(item.seq);
            pendingReply = null;
          }
        }
      }
      const next = mergeItem(items, item);
      items = next;
      setCachedHistory(session.id, next);
      return;
    }
    // Coalesce high-frequency streaming deltas into one reactive update per frame.
    queuedItems.set(item.seq, item);
    if (!flushFrame) flushFrame = requestAnimationFrame(flushQueuedItems);
  }

  // The agent is opened while the user reads, so the answer starts sooner.
  const wake = waker(() => Sessions.Wake(session.id));
  $effect(() => untrack(() => wake()));

  onMount(() => {
    alive = true;
    const id = untrack(() => session.id);
    const detachScroll = scroll.attach(thread, content, cachedItems !== undefined || !!initial);
    const off = Events.On('session.item', ({ data }) => {
      if (data.sessionId === id) add(data.item);
    });
    const offDelta = Events.On('session.item.delta', ({ data }) => {
      if (data.sessionId === id) addDelta(data.delta);
    });
    void attempt(async () => {
      const page = await Sessions.HistoryPage(id, 0, PAGE_SIZE);
      if (!alive) return;
      const next = mergeItems(items, page.items ?? []);
      if (next !== items) {
        setCachedHistory(id, next);
        items = next;
      }
      if (!cachedItems || next.length === (page.items?.length ?? 0)) {
        hasMore = !!page.hasMore;
        setCachedHasMore(id, hasMore);
      }
      loaded = true;
      if (next !== cachedItems || !scroll.positioned) {
        await scroll.revealInitial();
        if (!alive) return;
      }
      const queued = (await Sessions.Queue(id)) ?? [];
      if (!alive) return;
      app.queues[id] = queued;
    });
    return () => {
      alive = false;
      detachScroll();
      clearTimeout(checking);
      checking = 0;
      cancelAnimationFrame(flushFrame);
      queuedItems.clear();
      queuedDeltas.length = 0;
      off();
      offDelta();
    };
  });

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
    try {
      await scroll.preserveScroll(async () => {
        const page = await Sessions.HistoryPage(id, beforeSeq, PAGE_SIZE);
        if (!alive) return;
        const next = mergeItems(items, page.items ?? []);
        setCachedHistory(id, next);
        items = next;
        hasMore = !!page.hasMore;
        setCachedHasMore(id, hasMore);
      });
    } catch (error) {
      if (alive) failure = errorText(error);
    } finally {
      if (alive) loadingMore = false;
    }
  }

  // Names written in the conversation that exist inside the session folder.
  let known = $state.raw<Record<string, string | undefined>>(
    untrack(() => getCachedExisting(session.id)),
  );
  let checking = 0;
  let lastWorktree = untrack(() => session.worktree);
  const extractedBySeq = new Map<number, { rev: number; names: string[] }>();
  const checkedNames = new Set<string>(Object.keys(untrack(() => known)));

  async function checkFiles() {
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
      setCachedExisting(session.id, merged);
      known = merged;
    }
  }

  $effect(() => {
    void [items, session.status, session.worktree];
    checking ||= window.setTimeout(checkFiles, 400);
  });

  $effect(() => () => {
    if (checking) {
      clearTimeout(checking);
      checking = 0;
    }
  });

  let linkMenu = $state<{ value: string; file: boolean; x: number; y: number }>();

  // Links, file names, code and command output alike: what is under the pointer.
  function linkContext(event: MouseEvent) {
    const chip = (event.target as Element).closest<HTMLElement>('button.link, .file-chip');
    let found = chip && visualTarget(chip.title, 0);
    if (!chip) {
      const range = document.caretRangeFromPoint(event.clientX, event.clientY);
      const node = range?.startContainer;
      if (!range || !(node instanceof Text)) return;
      found = visualTarget(node.data, range.startOffset);
      if (!found) return;
      const word = document.createRange();
      word.setStart(node, found.from);
      word.setEnd(node, found.to);
      const inside = [...word.getClientRects()].some(
        (r) =>
          event.clientX >= r.left &&
          event.clientX <= r.right &&
          event.clientY >= r.top &&
          event.clientY <= r.bottom,
      );
      if (!inside) return;
    }
    if (!found) return;
    event.preventDefault();
    const folder = session.worktree + '/';
    const value = found.value.startsWith(folder) ? found.value.slice(folder.length) : found.value;
    linkMenu = { value, file: found.file, x: event.clientX, y: event.clientY };
  }

  setFileLinks({
    mentions: true,
    openLocal: (url) => openVisual(session.id, undefined, undefined, url),
    find: (name) => {
      if (Object.hasOwn(known, name)) return known[name];
      const rel = withoutFolder(name, session.worktree);
      return rel !== name && Object.hasOwn(known, rel) ? known[rel] : undefined;
    },
    open: (path) => openFile(session.id, path),
  });

  // Active pending question card is pinned above the composer only in planning turns.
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

  // Briefly celebrate when a turn finishes.
  let done = $state(false);
  let worked = false;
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

  const mood = $derived.by((): Mood => {
    if (pendingUser) return 'think';
    const now = moodOf(session.status, items);
    return now === 'idle' && done ? 'done' : now;
  });

  const asksBrowser = (text: string) => /(^|\s)@luna-browser\b/.test(text);
  $effect(() => {
    if (!pendingReply) return;
    if (
      queue.length > 0 ||
      (!sending && (session.status === 'idle' || session.status === 'exited'))
    ) {
      pendingReply = null;
    }
  });
  const retry = $derived(!!failure && asksBrowser(app.drafts[session.id] ?? ''));

  let opened = 0;
  $effect(() => {
    const id = session.id;
    boards[id] = { versions: [] };
    return () => {
      delete boards[id];
    };
  });
  $effect(() => {
    const id = session.id;
    const versions = items.flatMap((it) => {
      const v = it.type === 'message' ? parseVisual(it.text ?? '', it.seq) : null;
      return v ? [v] : [];
    });
    const latest = versions.at(-1);
    const canApprove =
      !blocked && !busy && !sending && !queue.length && !session.archivedAt && !questionOn;
    untrack(() => {
      const board = boards[id];
      board.versions = versions;
      board.approve = canApprove ? approveVisual : undefined;
      if (latest && fresh.has(latest.seq) && latest.seq > opened) {
        opened = latest.seq;
        openVisual(id, latest.seq);
      }
    });
  });
  async function approveVisual(version: Version) {
    if (blocked || busy || sending || questionOn || session.archivedAt || queue.length) return;
    sending = true;
    failure = '';
    try {
      const id = session.id;
      const versions = boards[id].versions;
      const index = versions.findIndex((v) => v.seq === version.seq);
      if (index < 0) return;
      await sendMessage(
        id,
        `Aprovo a versão V${index + 1} do Visuals. Implemente todas as telas do ${versions.length - index}º bloco luna-visual contando do mais recente para o mais antigo nas suas respostas. Se o bloco não estiver disponível no contexto, peça a referência antes de implementar.`,
        [],
      );
      if (boards[id]) boards[id].selection = undefined;
    } catch (error) {
      failure = errorText(error);
    } finally {
      sending = false;
    }
  }
  async function send() {
    const draft = app.drafts[session.id];
    const ref = boards[session.id]?.selection;
    const text =
      draft?.trim() && ref ? draft.trim() + '\nReferência Visuals: ' + ref : draft?.trim();
    if (!text || sending) return;
    sending = true;
    opening = asksBrowser(text);
    failure = '';
    scroll.setFollowing(true);
    const files = marked(text, app.attached[session.id] ?? []);
    const kept = app.attached[session.id];
    const targetId = replyThread?.id ?? session.id;
    const optimistic = targetId === session.id && !initial && !busy && queue.length === 0;
    if (optimistic) {
      pendingReply = pendingMessage(text, files);
    }
    void tick().then(() => requestAnimationFrame(() => scroll.snapToEnd()));
    app.drafts[session.id] = '';
    app.attached[session.id] = [];
    try {
      await sendMessage(targetId, text, files);
      if (replyThread) {
        openThreadId = replyThread.id;
      }
      if (ref && boards[session.id]?.selection === ref) boards[session.id].selection = undefined;
    } catch (error) {
      if (optimistic) pendingReply = null;
      app.drafts[session.id] = draft;
      app.attached[session.id] = kept;
      failure = opening ? errorText(error, (message) => message) : errorText(error);
    }
    sending = false;
    opening = false;
  }

  function rewind(seq: number) {
    void attempt(async () => {
      const text = await Sessions.Rewind(session.id, seq);
      const next = items.filter((it) => it.seq < seq);
      items = next;
      setCachedHistory(session.id, next);
      app.drafts[session.id] = text;
    });
  }
</script>

<!-- The menu is the pointer's shortcut: the left click still opens every link. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="wrap" oncontextmenu={linkContext}>
  {#if linkMenu}
    <LocalLinkMenu
      host={linkMenu.file ? linkMenu.value : new URL(visualAddress(linkMenu.value)!.url!).host}
      file={linkMenu.file}
      x={linkMenu.x}
      y={linkMenu.y}
      onclose={() => (linkMenu = undefined)}
      onpick={(visual) => {
        if (!linkMenu) return;
        const { value } = linkMenu;
        linkMenu = undefined;
        if (visual) openVisual(session.id, undefined, undefined, value);
        else void Browser.OpenURL(visualAddress(value)!.url!);
      }}
    />
  {/if}
  {#if app.panes.length > 0 && floatingPlan && !floatingPlan.minimized}
    <div class="plan-float-wrap">
      <PlanCard
        floating
        kind={floatingPlan.kind}
        ready={floatingPlan.ready}
        plan={floatingPlan.plan}
        stage={floatingPlan.stage}
        onexpandchange={(v) => (planExpanded = v)}
        onminimize={() => {
          planExpanded = false;
          if (app.floatingPlans[session.id]) app.floatingPlans[session.id].minimized = true;
        }}
      />
    </div>
  {/if}
  <div
    data-luna="conversation"
    class={[
      'thread',
      {
        positioning: !scroll.positioned,
        'plan-pad': Boolean(floatingPlan && !floatingPlan.minimized),
        'plan-expanded': Boolean(floatingPlan && !floatingPlan.minimized && planExpanded),
      },
    ]}
    bind:this={thread}
    onscroll={scroll.onScroll}
    onwheel={scroll.onWheel}
  >
    <div class="content" bind:this={content}>
      {#if hasMore}
        <div class="load-earlier">
          <button type="button" class="quiet" disabled={loadingMore} onclick={loadEarlier}>
            {texts.loadEarlier}
          </button>
        </div>
      {/if}
      {#each rows as row, index (row.key)}
        {#if row.kind === 'steps'}
          {const seqs = $derived(row.steps.flatMap((step) => step.seqs))}
          {const next = $derived(rows[index + 1])}
          <ActivityCard
            steps={row.steps}
            folder={session.worktree}
            {fresh}
            {busy}
            {lastSeq}
            last={index === rows.length - 1}
            endedAt={next?.kind === 'item' ? next.item.at : 0}
            now={busy ? nowSec : 0}
            footer={footers.get(seqs.find((seq) => footers.has(seq)) ?? -1)}
          />
        {:else}
          {const item = $derived(row.item)}
          <ChatItem
            {session}
            {item}
            {fresh}
            {optimisticSeqs}
            {busy}
            isLast={item.seq === lastSeq}
            {planningTurn}
            {lastUserSeq}
            activeQuestionSeq={activeQuestion?.item.seq ?? null}
            footer={footers.get(item.seq)}
            onrewind={rewind}
            onrespond={(requestId, option) =>
              attempt(() => Sessions.Respond(session.id, requestId, option))
            }
            onanswerquestion={(requestId, answers) =>
              attempt(() => Sessions.AnswerQuestion(session.id, requestId, answers))
            }
          />
        {/if}
      {/each}
      {#if pendingUser}
        <div class="pending-row">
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
          <span class="live-dot" aria-hidden="true"></span>
          <span class="live-label">
            {texts.moods[mood]}
          </span>
          {#if liveElapsed}
            <span class="live-elapsed">{liveElapsed}</span>
          {/if}
        </div>
      {/if}
      {#if childThreads.length}
        <div class="wt-threads-list" aria-label="Threads de worktree">
          {#each childThreads as t (t.id)}
            <div
              class={[
                'wt-thread-row',
                { open: openThreadId === t.id, targeting: replyThreadId === t.id },
              ]}
              role="button"
              tabindex="0"
              onclick={() => (openThreadId = openThreadId === t.id ? null : t.id)}
              onkeydown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openThreadId = openThreadId === t.id ? null : t.id;
                }
              }}
            >
              <span
                class={[
                  'wt-dot',
                  ['starting', 'running', 'waiting_approval'].includes(t.status)
                    ? 'running'
                    : 'done',
                ]}
              ></span>
              <span class="wt-row-title">{t.title}</span>
              {#if t.branch}
                <span
                  class={['wt-row-branch', t.branch.startsWith('luna/') ? 'generic' : 'renamed']}
                >
                  {t.branch}
                </span>
              {/if}
              <button
                class="wt-reply-btn"
                type="button"
                onclick={(e) => {
                  e.stopPropagation();
                  replyThreadId = replyThreadId === t.id ? null : t.id;
                }}
              >
                ↳ Responder
              </button>
            </div>
          {/each}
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
    class={['down', { away: scroll.away }]}
    aria-label={texts.toEnd}
    title={texts.toEnd}
    tabindex={scroll.away ? 0 : -1}
    onclick={() => scroll.scrollToEnd()}
  >
    <Icon name="down" />
  </button>
  {#if openThread}
    <WorktreeThreadDrawer thread={openThread} onclose={() => (openThreadId = null)} />
  {/if}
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
  {#if replyThread}
    <div class="wt-reply-chip-bar">
      <span class="wt-reply-chip">
        <span>↳ {replyThread.branch || replyThread.title}</span>
        <button
          type="button"
          onclick={() => (replyThreadId = null)}
          aria-label="Voltar para a conversa principal"
        >
          ×
        </button>
      </span>
    </div>
  {/if}
  <ChatComposer
    {session}
    {busy}
    {sending}
    {opening}
    sentCount={items.length}
    {queue}
    bind:questionOn
    onwake={wake}
    onsend={() => void send()}
    onstop={() => void attempt(() => Sessions.Cancel(session.id))}
    onswitch={(agentId) => void switchTo(agentId)}
    onfail={(message) => (failure = message)}
  />
{/if}

<style>
  .wrap {
    container-type: inline-size;
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }
  @container (max-width: 1180px) {
    .thread.plan-pad .content {
      padding-top: 76px;
      transition: padding-top 200ms ease;
    }
  }
  @container (min-width: 680px) {
    .thread.plan-expanded {
      padding-right: min(414px, 46cqi);
      transition: padding-right 220ms cubic-bezier(0.2, 0.85, 0.25, 1);
    }
  }
  .plan-float-wrap {
    position: absolute;
    top: 12px;
    right: 16px;
    z-index: 20;
    max-width: calc(100% - 32px);
    transform-origin: top right;
  }
  .down {
    position: absolute;
    bottom: 12px;
    left: calc(50% - var(--cards, 0px) / 2);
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
  .thread {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: hidden scroll; /* the bar's room is always kept: see .dockwrap */
    overflow-anchor: none;
    contain: layout style;
    padding: 20px calc(var(--side) + var(--cards, 0px)) 14px var(--side);
  }
  .content {
    display: flex;
    flex-direction: column;
    gap: 14px;
    flex: 1 0 auto;
  }
  .content > :global(*) {
    content-visibility: auto;
    contain-intrinsic-size: auto 100px;
  }
  .thread.positioning {
    visibility: hidden;
  }
  .pending-row {
    margin-top: 10px;
    animation: item-in var(--motion-spring) backwards;
  }
  .pinned-question {
    flex: none;
    max-height: 34vh;
    overflow-y: auto;
    padding: 0 calc(var(--side) + var(--cards, 0px) + 8px) 8px var(--side);
    animation: pinned-in var(--motion-spring);
  }
  .mood {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 8px;
    font-size: 12.5px;
    min-width: 0;
  }
  .live-dot {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    flex: none;
    background: var(--accent);
    animation: live-pulse 1.2s ease-in-out infinite;
  }
  .live-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .live-elapsed {
    flex: none;
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    opacity: 0.75;
  }
  @keyframes live-pulse {
    0%,
    100% {
      opacity: 1;
      transform: scale(1);
    }
    50% {
      opacity: 0.35;
      transform: scale(0.8);
    }
  }
  .failure {
    color: var(--error);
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
  .load-earlier {
    display: flex;
    justify-content: center;
    padding: 4px 0 8px;
  }
  @keyframes item-in {
    from {
      opacity: 0;
      transform: translateY(8px) scale(0.985);
    }
  }
  @keyframes mood-in {
    from {
      opacity: 0;
      transform: translateY(6px) scale(0.95);
    }
  }
  @keyframes pinned-in {
    from {
      opacity: 0;
      transform: translateY(8px) scale(0.985);
    }
  }
  .wt-threads-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 8px;
  }
  .wt-thread-row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 13px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 11px;
    cursor: pointer;
    transition:
      border-color var(--motion-fast),
      background var(--motion-fast);
  }
  .wt-thread-row:hover {
    border-color: color-mix(in srgb, var(--accent) 40%, var(--line));
    background: var(--raise);
  }
  .wt-thread-row.open {
    border-color: color-mix(in srgb, var(--accent) 60%, var(--line));
  }
  .wt-dot {
    width: 9px;
    height: 9px;
    border-radius: 999px;
    flex: none;
  }
  .wt-dot.done {
    background: var(--add);
  }
  .wt-dot.running {
    background: var(--moon);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--moon) 22%, transparent);
  }
  .wt-row-title {
    font-size: 13.5px;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .wt-row-branch {
    font:
      500 11.5px ui-monospace,
      SFMono-Regular,
      Menlo,
      monospace;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .wt-row-branch.generic {
    color: var(--moon);
  }
  .wt-row-branch.renamed {
    color: var(--add);
  }
  .wt-reply-btn {
    margin-left: auto;
    min-height: 26px;
    padding: 0 9px;
    font-size: 12px;
    background: transparent;
    color: var(--muted);
    border: 1px solid transparent;
    border-radius: 8px;
    opacity: 0;
    transition:
      opacity var(--motion-fast),
      background var(--motion-fast),
      color var(--motion-fast);
  }
  .wt-thread-row:hover .wt-reply-btn,
  .wt-thread-row:focus-within .wt-reply-btn,
  .wt-thread-row.targeting .wt-reply-btn {
    opacity: 1;
  }
  .wt-reply-btn:hover {
    background: var(--surface);
    border-color: var(--line);
    color: var(--text);
  }
  .wt-reply-chip-bar {
    width: 100%;
    max-width: 760px;
    margin: 0 auto 4px;
    padding: 0 20px;
  }
  .wt-reply-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font:
      500 12px ui-monospace,
      SFMono-Regular,
      Menlo,
      monospace;
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    border-radius: 999px;
    padding: 3px 10px;
  }
  .wt-reply-chip button {
    min-height: 18px;
    padding: 0 3px;
    background: transparent;
    color: inherit;
    font-size: 14px;
    line-height: 1;
  }
  @media (prefers-reduced-motion: reduce) {
    .pending-row,
    .mood,
    .pinned-question {
      animation: none;
    }
  }
</style>
