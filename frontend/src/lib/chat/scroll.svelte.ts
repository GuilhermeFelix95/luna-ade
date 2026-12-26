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
  let alive = true;

  const isAtEnd = () => {
    if (!thread) return true;
    return thread.scrollHeight - thread.scrollTop - thread.clientHeight < END_THRESHOLD;
  };

  function snapToEnd() {
    if (!alive || !following || !thread) return;
    const target = Math.max(0, thread.scrollHeight - thread.clientHeight);
    if (Math.abs(thread.scrollTop - target) >= 1) {
      programmatic = true;
      thread.scrollTop = target;
      clearTimeout(programmaticTimer);
      programmaticTimer = Number(
        globalThis.setTimeout(() => {
          programmatic = false;
        }, 60),
      );
    }
    lastTop = thread.scrollTop;
    lastHeight = thread.scrollHeight;
    away = !isAtEnd();
  }

  function scrollToEnd() {
    if (!alive || !thread) return;
    following = true;
    away = false;
    const target = Math.max(0, thread.scrollHeight - thread.clientHeight);
    programmatic = true;
    thread.scrollTo({ top: target, behavior: 'smooth' });
    clearTimeout(programmaticTimer);
    programmaticTimer = Number(
      globalThis.setTimeout(() => {
        programmatic = false;
        snapToEnd();
      }, 240),
    );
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
    const sameHeight = thread.scrollHeight === lastHeight;
    if (end) {
      following = true;
    } else if (thread.scrollTop < lastTop - 4 && sameHeight && !programmatic) {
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
      // ResizeObserver runs before paint. Deferring to rAF exposes one unscrolled frame.
      if (following) snapToEnd();
      else if (thread) away = !isAtEnd();
    });
    observer.observe(threadEl);
    observer.observe(contentEl);
    return () => {
      alive = false;
      observer.disconnect();
      clearTimeout(programmaticTimer);
    };
  }

  async function preserveScroll(load: () => Promise<void>) {
    const prevHeight = thread?.scrollHeight ?? 0;
    const prevTop = thread?.scrollTop ?? 0;
    await load();
    await tick();
    if (alive && thread) {
      if (following) return snapToEnd();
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
    setFollowing(value: boolean) {
      following = value;
    },
    attach,
    snapToEnd,
    scrollToEnd,
    revealInitial,
    onScroll,
    onWheel,
    preserveScroll,
  };
}
