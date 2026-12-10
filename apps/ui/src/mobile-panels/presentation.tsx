import { useEffect, useId, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { Pressable, StyleSheet } from "react-native";
import { GestureDetector, type GestureType } from "react-native-gesture-handler";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { isWeb } from "@/constants/platform";
import { WindowChromeRootRegion } from "@/utils/desktop-window";
import { usePanelStore, type MobilePanelView } from "@/stores/panel-store";
import { getMobilePanelFrame } from "./model";
import { useIsMobilePanelActive, useMobilePanelsRuntime } from "./provider";

type OverlayPanel = Exclude<MobilePanelView, "agent">;

interface MobilePanelOverlayProps {
  children: ReactNode;
  closeGesture: GestureType;
  panel: OverlayPanel;
  presentation?: "overlay" | "dock";
  dockVisible?: boolean;
  /** Docked right panels: the width the panel opens to. */
  dockWidth?: number;
  frameStyle?: ComponentProps<typeof Animated.View>["style"];
  panelStyle?: ComponentProps<typeof Animated.View>["style"];
}

function resolveOverlayPointerEvents(isOpen: boolean): "auto" | "box-none" | "none" {
  if (!isWeb) return "box-none";
  return isOpen ? "auto" : "none";
}

function getDockedFrameHiddenStyle(docked: boolean, dockHidden: boolean, dockVisible: boolean) {
  if (docked && dockHidden && !dockVisible) {
    return { display: "none" as const };
  }
  return undefined;
}

export function MobilePanelOverlay({
  children,
  closeGesture,
  panel,
  panelStyle,
  presentation = "overlay",
  dockVisible = false,
  dockWidth = 0,
  frameStyle,
}: MobilePanelOverlayProps) {
  const { leftPanelWidth, position, windowWidth } = useMobilePanelsRuntime();
  const showMobileAgent = usePanelStore((state) => state.showMobileAgent);
  const overlayOpen = useIsMobilePanelActive(panel);
  const docked = presentation === "dock";
  const isOpen = docked ? dockVisible : overlayOpen;
  const hostId = useId();
  const isLeft = panel === "agent-list";
  const width = isLeft ? leftPanelWidth : windowWidth;
  const reducedMotion = useReducedMotion();
  const dockProgress = useSharedValue(dockVisible ? 1 : 0);
  const [dockHidden, setDockHidden] = useState(!dockVisible);

  useEffect(() => {
    if (!docked) return;
    if (dockVisible) {
      setDockHidden(false);
      if (reducedMotion) {
        dockProgress.value = 1;
      } else {
        dockProgress.value = withTiming(1, {
          duration: 200,
          easing: Easing.out(Easing.cubic),
        });
      }
      return;
    }
    if (reducedMotion) {
      dockProgress.value = 0;
      setDockHidden(true);
      return;
    }
    dockProgress.value = withTiming(
      0,
      {
        duration: 180,
        easing: Easing.out(Easing.cubic),
      },
      (finished) => {
        if (finished) runOnJS(setDockHidden)(true);
      },
    );
  }, [dockProgress, dockVisible, docked, reducedMotion]);

  const dockFrameAnimatedStyle = useAnimatedStyle(() => {
    if (!docked || isLeft) return {};
    const progress = dockProgress.value;
    // The frame's width animates, like the left sidebar's. The panel inside keeps its full width
    // (see `sidebarAnimatedStyle`), so only the chat beside it reflows, not the panel's content.
    return {
      opacity: progress,
      width: progress >= 1 || dockWidth <= 0 ? undefined : progress * dockWidth,
    };
  }, [docked, dockWidth, isLeft]);

  const sidebarAnimatedStyle = useAnimatedStyle(() => {
    if (docked) {
      if (isLeft) return { transform: [{ translateX: 0 }] };
      const progress = dockProgress.value;
      if (dockWidth <= 0 || progress >= 1) return { minWidth: 0, transform: [{ translateX: 0 }] };
      // Right-anchored: the panel's right edge follows the frame's while the frame grows.
      return { minWidth: dockWidth, transform: [{ translateX: -(1 - progress) * dockWidth }] };
    }
    const frame = getMobilePanelFrame(position.value, width);
    return {
      transform: [{ translateX: isLeft ? frame.leftTranslateX : frame.rightTranslateX }],
    };
  }, [docked, dockWidth, isLeft, width]);

  const backdropAnimatedStyle = useAnimatedStyle(() => {
    const frame = getMobilePanelFrame(position.value, width);
    return { opacity: isLeft ? frame.leftBackdropOpacity : frame.rightBackdropOpacity };
  }, [isLeft, width]);

  const overlayAnimatedStyle = useAnimatedStyle(() => {
    if (docked) return { opacity: 1, display: "flex" as const, pointerEvents: "box-none" as const };
    const isVisible = isLeft ? position.value < 0 : position.value > 0;
    if (isWeb) {
      return { display: isVisible ? ("flex" as const) : ("none" as const) };
    }
    // Preserve native scroll ranges while hidden. Collapsing layout makes Android
    // spring retained scroll offsets back to zero on touch cancellation or release.
    return {
      opacity: isVisible ? 1 : 0,
      pointerEvents: isVisible ? ("box-none" as const) : ("none" as const),
    };
  }, [docked, isLeft]);

  const positionedPanelStyle = isLeft ? styles.leftPanel : styles.rightPanel;
  const backdropStyle = useMemo(
    () => [styles.backdrop, backdropAnimatedStyle],
    [backdropAnimatedStyle],
  );
  const combinedPanelStyle = useMemo(
    () => [
      docked ? styles.dockedPanel : styles.panel,
      !docked && positionedPanelStyle,
      !docked && { width },
      panelStyle,
      sidebarAnimatedStyle,
    ],
    [docked, panelStyle, positionedPanelStyle, sidebarAnimatedStyle, width],
  );
  const overlayPointerEvents = resolveOverlayPointerEvents(isOpen);
  const dockedFrameHiddenStyle = getDockedFrameHiddenStyle(docked, dockHidden, dockVisible);

  return (
    <GestureDetector gesture={closeGesture} touchAction="pan-y">
      {/* Fabric needs an always-mounted native host to attach the close handler while the
          retained panel content is hidden. nativeID keeps that host registered. */}
      <Animated.View
        accessibilityElementsHidden={!isOpen}
        collapsable={false}
        importantForAccessibility={isOpen ? "auto" : "no-hide-descendants"}
        nativeID={`${panel}-gesture-host-${hostId}`}
        pointerEvents={overlayPointerEvents}
        style={[
          docked ? styles.dock : styles.overlay,
          frameStyle,
          docked && !isLeft && dockFrameAnimatedStyle,
          dockedFrameHiddenStyle,
        ]}
      >
        <Animated.View style={[docked ? styles.dockedPanel : styles.overlay, overlayAnimatedStyle]}>
          <Pressable
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            onPress={showMobileAgent}
            pointerEvents={isOpen ? "auto" : "none"}
            style={[StyleSheet.absoluteFill, docked && { display: "none" }]}
            testID={isOpen ? `${panel}-backdrop` : undefined}
          >
            <Animated.View pointerEvents="none" style={backdropStyle} />
          </Pressable>

          <Animated.View pointerEvents={isOpen ? "auto" : "none"} style={combinedPanelStyle}>
            <WindowChromeRootRegion corners="both">{children}</WindowChromeRootRegion>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

// Reanimated owns only these static native styles and the derived transform.
// Theme values stay inline at call sites, avoiding Unistyles patching the same
// native node after Fabric commits.
const styles = StyleSheet.create({
  dock: { flexShrink: 0, minHeight: 0, overflow: "hidden" },
  dockedPanel: { flex: 1, minHeight: 0, overflow: "hidden" },
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 1,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
  },
  panel: {
    position: "absolute",
    top: 0,
    bottom: 0,
    overflow: "hidden",
  },
  leftPanel: {
    left: 0,
  },
  rightPanel: {
    right: 0,
  },
});
