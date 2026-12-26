import { tick } from 'svelte';

const END_THRESHOLD = 44;

/**
 * Single scroll controller for the chat thread.
 * Prevents competing smooth-scroll timers, ResizeObserver callbacks and rAF loops
 * from fighting the user or causing jumpiness during streaming.
 */
export function createThreadScroll() {
  let thread: HTMLDivElement | undefined;
  let following = true;
  let away = $state(false);
  let positioned = $state(false);

  let lastTop = 0;
  let lastHeight = 0;
  let programmatic = false;
  let programmaticTimer = 0;
  let followFrame = 0;
  let alive = true;

  const isAtEnd = () => {
    if (!thread) return true;
    return thread.scrollHeight - thread.scrollTop - thread.clientHeight < END_THRESHOLD;
  };

  function snapToEnd() {
    if (!alive || !following || !thread || programmatic) return;
    const target = Math.max(0, thread.scrollHeight - thread.clientHeight);
    if (Math.abs(thread.scrollTop - target) > 1) {
      thread.scrollTop = target;
    }
    lastTop = thread.scrollTop;
    lastHeight = thread.scrollHeight;
    away = !isAtEnd();
  }

  function scheduleFollow() {
    if (!alive || !following || followFrame || programmatic) return;
    followFrame = requestAnimationFrame(() => {
      followFrame = 0;
      snapToEnd();
    });
  }

  function scrollToEnd(smooth = true) {
    if (!alive || !thread) return;
    cancelAnimationFrame(followFrame);
    followFrame = 0;
    following = true;
    away = false;
    const target = Math.max(0, thread.scrollHeight - thread.clientHeight);
    if (!smooth) {
      programmatic = false;
      clearTimeout(programmaticTimer);
      thread.scrollTop = target;
      lastTop = thread.scrollTop;
      lastHeight = thread.scrollHeight;
      return;
    }
    programmatic = true;
    thread.scrollTo({ top: target, behavior: 'smooth' });
    clearTimeout(programmaticTimer);
    programmaticTimer = window.setTimeout(() => {
      programmatic = false;
      if (alive && thread) {
        lastTop = thread.scrollTop;
        lastHeight = thread.scrollHeight;
        away = !isAtEnd();
      }
    }, 360);
  }

  async function revealInitial() {
    await tick();
    if (!alive || !thread) return;
    snapToEnd();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    if (!alive || !thread) return;
    snapToEnd();
    positioned = true;
  }

  function onScroll() {
    if (!thread) return;
    const end = isAtEnd();
    const grewOrSame = thread.scrollHeight >= lastHeight;
    if (end) {
      following = true;
    } else if (thread.scrollTop < lastTop && grewOrSame && !programmatic) {
      following = false;
    }
    lastTop = thread.scrollTop;
    lastHeight = thread.scrollHeight;
    away = !end;
  }

  function onWheel(event: WheelEvent) {
    if (!thread) return;
    if (event.deltaY < 0 && thread.scrollHeight > thread.clientHeight) {
      following = false;
      programmatic = false;
      clearTimeout(programmaticTimer);
    }
  }

  function attach(threadEl: HTMLDivElement, contentEl: HTMLDivElement, hasCached: boolean) {
    alive = true;
    thread = threadEl;
    if (hasCached) {
      thread.scrollTop = thread.scrollHeight;
      lastTop = thread.scrollTop;
      lastHeight = thread.scrollHeight;
      positioned = true;
    }
    const observer = new ResizeObserver(() => {
      if (following) scheduleFollow();
      else if (thread) away = !isAtEnd();
    });
    observer.observe(threadEl);
    observer.observe(contentEl);
    return () => {
      alive = false;
      observer.disconnect();
      clearTimeout(programmaticTimer);
      cancelAnimationFrame(followFrame);
      followFrame = 0;
    };
  }

  async function preserveScroll(load: () => Promise<void>) {
    const prevHeight = thread?.scrollHeight ?? 0;
    const prevTop = thread?.scrollTop ?? 0;
    await load();
    await tick();
    if (alive && thread) {
      thread.scrollTop = prevTop + (thread.scrollHeight - prevHeight);
      lastTop = thread.scrollTop;
      lastHeight = thread.scrollHeight;
    }
  }

  return {
    get away() {
      return away;
    },
    get positioned() {
      return positioned;
    },
    get following() {
      return following;
    },
    setFollowing(value: boolean) {
      following = value;
    },
    attach,
    snapToEnd,
    scheduleFollow,
    scrollToEnd,
    revealInitial,
    onScroll,
    onWheel,
    preserveScroll,
  };
}
