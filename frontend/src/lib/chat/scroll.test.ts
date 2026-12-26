import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createThreadScroll } from './scroll.svelte.ts';

test('streaming keeps the mascot anchored before paint until the user scrolls up', (t) => {
  let resize!: () => void;
  Object.assign(globalThis, {
    $state: Boolean,
    ResizeObserver: class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect() {}
    },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
  });
  t.after(() => {
    for (const key of ['$state', 'ResizeObserver', 'requestAnimationFrame', 'cancelAnimationFrame'])
      Reflect.deleteProperty(globalThis, key);
  });
  const thread = { scrollHeight: 500, clientHeight: 300, scrollTop: 200 };
  const scroll = createThreadScroll();
  const el = thread as HTMLDivElement;
  t.after(scroll.attach(el, el, false));
  thread.scrollHeight += 64;
  resize();
  assert.equal(thread.scrollTop, 264, '64px of new lines must be offset in the same paint');
  // Layout growth + scroll clamping must not turn off auto-follow.
  thread.scrollHeight += 80;
  thread.scrollTop = 250;
  scroll.onScroll();
  resize();
  assert.equal(thread.scrollTop, 344);
  scroll.onWheel({ deltaY: -1 } as WheelEvent);
  thread.scrollHeight += 64;
  resize();
  assert.equal(thread.scrollTop, 344);
});

test('end remains anchored through a one pixel stream update', (t) => {
  Object.assign(globalThis, {
    $state: Boolean,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, '$state');
    Reflect.deleteProperty(globalThis, 'ResizeObserver');
  });
  const el = { scrollHeight: 500, clientHeight: 300, scrollTop: 200 } as HTMLDivElement;
  const scroll = createThreadScroll();
  t.after(scroll.attach(el, el, false));
  Object.assign(el, { scrollHeight: 501 });
  scroll.snapToEnd();
  assert.equal(el.scrollTop, 201, 'gap after a one pixel update');
});
test('loading history does not undo a return to the bottom', async (t) => {
  Object.assign(globalThis, {
    $state: Boolean,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, '$state');
    Reflect.deleteProperty(globalThis, 'ResizeObserver');
  });
  const el = { scrollHeight: 500, clientHeight: 300, scrollTop: 15 } as HTMLDivElement;
  const scroll = createThreadScroll();
  t.after(scroll.attach(el, el, false));
  scroll.setFollowing(false);
  await scroll.preserveScroll(async () => {
    scroll.setFollowing(true);
    el.scrollTop = 200;
    Object.assign(el, { scrollHeight: 650 });
  });
  assert.equal(el.scrollTop, 350, 'stale anchor overwrote current position');
});
