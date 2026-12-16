// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useExplorerAutoRefresh } from "./use-auto-refresh";

it("stops refreshing while the retained Explorer is hidden and resumes when shown", () => {
  vi.useFakeTimers();
  const refresh = vi.fn();
  const { rerender, unmount } = renderHook(
    ({ active }) => useExplorerAutoRefresh(active, refresh),
    { initialProps: { active: true } },
  );
  try {
    act(() => vi.advanceTimersByTime(4000));
    expect(refresh).toHaveBeenCalledTimes(1);
    rerender({ active: false });
    act(() => {
      vi.advanceTimersByTime(12000);
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    rerender({ active: true });
    act(() => vi.advanceTimersByTime(4000));
    expect(refresh).toHaveBeenCalledTimes(2);
  } finally {
    unmount();
    vi.useRealTimers();
  }
});
