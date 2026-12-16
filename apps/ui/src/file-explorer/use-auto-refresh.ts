import { useEffect } from "react";

export function useExplorerAutoRefresh(enabled: boolean, refresh: () => void) {
  useEffect(() => {
    if (!enabled) return;

    const intervalId = setInterval(refresh, 4000);
    if (typeof window === "undefined" || typeof document === "undefined") {
      return () => clearInterval(intervalId);
    }

    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [enabled, refresh]);
}
