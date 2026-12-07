/**
 * Minimal browser/Electron-renderer shim for `node:diagnostics_channel`.
 * Some transitive dependencies (e.g. `@xterm/addon-ligatures`) import `channel`
 * from `node:diagnostics_channel`, which Metro otherwise stubs as an empty object.
 */
class NoopChannel {
  readonly name: string;
  readonly hasSubscribers = false;

  constructor(name: string) {
    this.name = name;
  }

  publish(_message: unknown): void {}
  subscribe(_onMessage: unknown): void {}
  unsubscribe(_onMessage: unknown): boolean {
    return false;
  }
  bindStore(_store: unknown, _transform?: unknown): void {}
  unbindStore(_store: unknown): boolean {
    return false;
  }
  runStores<T>(
    _context: unknown,
    fn: (...args: unknown[]) => T,
    thisArg?: unknown,
    ...args: unknown[]
  ): T {
    return fn.apply(thisArg, args);
  }
}

export function channel(name: string): NoopChannel {
  return new NoopChannel(name);
}

export function hasSubscribers(_name: string): boolean {
  return false;
}

export function subscribe(_name: string, _onMessage: unknown): void {}

export function unsubscribe(_name: string, _onMessage: unknown): boolean {
  return false;
}

export function tracingChannel(name: string) {
  const ch = new NoopChannel(name);
  return {
    start: ch,
    end: ch,
    asyncStart: ch,
    asyncEnd: ch,
    error: ch,
    hasSubscribers: false,
    subscribe() {},
    unsubscribe() {
      return false;
    },
    traceSync<T>(
      fn: (...args: unknown[]) => T,
      _context?: unknown,
      thisArg?: unknown,
      ...args: unknown[]
    ): T {
      return fn.apply(thisArg, args);
    },
    tracePromise<T>(
      fn: (...args: unknown[]) => Promise<T>,
      _context?: unknown,
      thisArg?: unknown,
      ...args: unknown[]
    ): Promise<T> {
      return fn.apply(thisArg, args);
    },
  };
}

export default {
  channel,
  hasSubscribers,
  subscribe,
  unsubscribe,
  tracingChannel,
};
