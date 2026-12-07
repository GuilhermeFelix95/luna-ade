import { createContext, memo, useContext, useEffect, useMemo } from "react";
import { StyleSheet as RNStyleSheet } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { usePathname } from "expo-router";
import { create } from "zustand";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { WINDOW_CONTENT_DATASET } from "@/components/desktop/titlebar-drag-region";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { SettingsView } from "@/navigation/settings-navigation";
import SettingsScreen from "@/screens/settings-screen";

const DEFAULT_SETTINGS_VIEW: SettingsView = { kind: "section", section: "general" };

const RetainedSettingsContext = createContext(false);

export function useIsInsideRetainedSettingsHost(): boolean {
  return useContext(RetainedSettingsContext);
}

interface RetainedSettingsStoreState {
  view: SettingsView;
  setView: (view: SettingsView) => void;
}

export const useRetainedSettingsStore = create<RetainedSettingsStoreState>((set) => ({
  view: DEFAULT_SETTINGS_VIEW,
  setView: (view) => set({ view }),
}));

/**
 * Keeps SettingsScreen pre-mounted on desktop so clicking Settings never mounts
 * the tree from scratch — it simply reveals the retained screen with a smooth
 * 220ms cubic-out transition matching the sidebar.
 */
export const RetainedSettingsHost = memo(function RetainedSettingsHost({
  ready,
}: {
  ready: boolean;
}) {
  const isCompact = useIsCompactFormFactor();
  const pathname = usePathname();
  const view = useRetainedSettingsStore((state) => state.view);
  const isSettingsRoute = pathname === "/settings" || pathname.startsWith("/settings/");
  const reducedMotion = useReducedMotion();
  const revealProgress = useSharedValue(isSettingsRoute ? 1 : 0);

  useEffect(() => {
    const target = isSettingsRoute ? 1 : 0;
    if (reducedMotion) {
      revealProgress.value = target;
      return;
    }
    revealProgress.value = withTiming(target, {
      duration: 220,
      easing: Easing.out(Easing.cubic),
    });
  }, [isSettingsRoute, reducedMotion, revealProgress]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: revealProgress.value,
    transform: [{ translateX: (1 - revealProgress.value) * -10 }],
    zIndex: revealProgress.value > 0.01 ? 40 : -1,
  }));
  const overlayStyle = useMemo(() => [styles.overlay, animatedStyle], [animatedStyle]);

  if (!ready || isCompact) {
    return null;
  }

  return (
    <RetainedPanelActivity active={isSettingsRoute}>
      <RetainedSettingsContext value={true}>
        <Animated.View
          pointerEvents={isSettingsRoute ? "auto" : "none"}
          aria-hidden={!isSettingsRoute}
          // A hidden host still emits its header's Electron drag region, and it
          // follows the workspace in DOM order, so it overrides the workspace
          // header's no-drag controls. Opt the whole subtree out while hidden.
          dataSet={isSettingsRoute ? undefined : WINDOW_CONTENT_DATASET}
          style={overlayStyle}
          testID="retained-settings-host"
        >
          <SettingsScreen view={view} />
        </Animated.View>
      </RetainedSettingsContext>
    </RetainedPanelActivity>
  );
});

const styles = RNStyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
});
