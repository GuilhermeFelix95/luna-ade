import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Svg, { Line } from "react-native-svg";
import { useIndicatorMotion } from "@/components/indicator-motion";
import { SignalMotion } from "@/components/signal-motion";
import type { SignalPose } from "@/components/signal-motion/types";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { layoutOrchestratorGraph, type GraphBox, type GraphEdge } from "./graph-layout";
import type { OrchestratorRoleRuntimeState } from "./runtime-store";

type RoleStatus = OrchestratorRoleRuntimeState["status"];

// The cards are dark in every theme, like the mockup; the graph has no background of its own.
const COLORS = {
  node: "#0c1730",
  idleBorder: "#26365a",
  edge: "#26365a",
  name: "#9fb3d9",
  nameOn: "#eaffff",
  sub: "#6d82ad",
  cyan: "#3df2ff",
  violet: "#8b6bff",
  green: "#35f0a0",
  red: "#ff5d6c",
} as const;

const GLOW = {
  cyan: "0 0 6px rgba(61, 242, 255, 0.55)",
  violet: "0 0 8px rgba(139, 107, 255, 0.6)",
  green: "0 0 5px rgba(53, 240, 160, 0.4)",
} as const;

const PACKET_SIZE = 12;
const PACKET_MS = 1600;
const HALO_MS = 1800;
const DASH_PERIOD = 22;
const DASH_MS = 900;
const FLICKER_MS = 1200;
const SURFACE_PADDING_Y = 28;
const SURFACE_PADDING_X = 12;

export interface GraphWorker {
  roleId: string;
  name: string;
  modelLabel: string;
  runtime: OrchestratorRoleRuntimeState | undefined;
}

export interface OrchestratorGraphProps {
  coordinatorLabel: string;
  coordinatorPhase: string;
  coordinatorActive: boolean;
  workers: readonly GraphWorker[];
  onFocusCoordinator: () => void;
  onFocusAgent: (agentId?: string) => void;
}

function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes}m ${String(seconds % 60).padStart(2, "0")}s` : `${seconds}s`;
}

function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

function isLive(status: RoleStatus | undefined): boolean {
  return status === "working" || status === "returning";
}

function captionFor(runtime: OrchestratorRoleRuntimeState | undefined, now: number): string {
  const status = runtime?.status ?? "idle";
  if (status === "idle" || !runtime) return "aguardando";
  if (status === "failed") return "FALHOU";
  const started = runtime.startedAt;
  if (status === "done") {
    return runtime.finishedAt && started
      ? `✓ ${formatElapsed(runtime.finishedAt - started)}`
      : "✓ concluído";
  }
  return started ? `ATIVO · ${formatElapsed(now - started)}` : "ATIVO";
}

function glowFor(status: RoleStatus): string | undefined {
  if (isLive(status)) return GLOW.cyan;
  return status === "done" ? GLOW.green : undefined;
}

function accentFor(status: RoleStatus): string | null {
  if (isLive(status)) return COLORS.cyan;
  if (status === "done") return COLORS.green;
  if (status === "failed") return COLORS.red;
  return null;
}

const HALO_FROM: SignalPose = { x: 0, y: 0, scale: 1, scaleY: 1, opacity: 0.8 };
const HALO_TO: SignalPose = { x: 0, y: 0, scale: 1.35, scaleY: 1.9, opacity: 0 };
const FLICKER_FROM: SignalPose = { x: 0, y: 0, scale: 1, opacity: 1 };
const FLICKER_TO: SignalPose = { x: 0, y: 0, scale: 1, opacity: 0.35 };

const Halo = memo(function Halo({ color }: { color: string }) {
  const moving = useIndicatorMotion() === "moving";
  const style = useMemo(() => [styles.overlay, { borderColor: color }], [color]);
  if (!moving) return null;
  return <SignalMotion from={HALO_FROM} to={HALO_TO} periodMs={HALO_MS} style={style} />;
});

const Flicker = memo(function Flicker() {
  return (
    <SignalMotion
      from={FLICKER_FROM}
      to={FLICKER_TO}
      periodMs={FLICKER_MS}
      steps={2}
      style={styles.flicker}
    />
  );
});

/** The dashes of a live edge run toward the worker: the pattern slides one whole period. */
const FlowLine = memo(function FlowLine({ edge, reverse }: { edge: GraphEdge; reverse: boolean }) {
  const dx = edge.x2 - edge.x1;
  const dy = edge.y2 - edge.y1;
  const length = Math.hypot(dx, dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const frame = useMemo(
    () => ({
      left: edge.x1,
      top: edge.y1 - 1,
      width: length,
      transform: [{ rotate: `${angle}deg` }],
    }),
    [edge.x1, edge.y1, length, angle],
  );
  const from = useMemo<SignalPose>(
    () => ({ x: reverse ? 0 : -DASH_PERIOD, y: 0, scale: 1, opacity: 1 }),
    [reverse],
  );
  const to = useMemo<SignalPose>(
    () => ({ x: reverse ? -DASH_PERIOD : 0, y: 0, scale: 1, opacity: 1 }),
    [reverse],
  );
  const runner = useMemo(() => [styles.dashRunner, { width: length + DASH_PERIOD }], [length]);
  return (
    <View style={[styles.dashFrame, frame]} pointerEvents="none">
      <SignalMotion from={from} to={to} periodMs={DASH_MS} style={runner}>
        <Svg width={length + DASH_PERIOD} height={2}>
          <Line
            x1={0}
            y1={1}
            x2={length + DASH_PERIOD}
            y2={1}
            stroke={COLORS.cyan}
            strokeOpacity={0.55}
            strokeWidth={1.5}
            strokeDasharray="4 7"
          />
        </Svg>
      </SignalMotion>
    </View>
  );
});

const Packet = memo(function Packet({
  edge,
  shift,
  reverse,
}: {
  edge: GraphEdge;
  shift: number;
  reverse: boolean;
}) {
  const moving = useIndicatorMotion() === "moving";
  const half = PACKET_SIZE / 2;
  const start = useMemo<SignalPose>(
    () => ({ x: edge.x1 - half, y: edge.y1 - half, scale: 1, opacity: 1 }),
    [edge.x1, edge.y1, half],
  );
  const end = useMemo<SignalPose>(
    () => ({ x: edge.x2 - half, y: edge.y2 - half, scale: 1, opacity: 1 }),
    [edge.x2, edge.y2, half],
  );
  // A packet only exists while it travels; at rest there is nowhere on the edge to park it.
  if (!moving) return null;
  return (
    <SignalMotion
      from={reverse ? end : start}
      to={reverse ? start : end}
      periodMs={PACKET_MS}
      shift={shift}
      style={styles.packet}
    >
      <View style={styles.packetCore} />
    </SignalMotion>
  );
});

interface NodeProps {
  box: GraphBox;
  name: string;
  caption: string;
  status: RoleStatus;
  agentId?: string;
  onFocusAgent: (agentId?: string) => void;
}

const GraphNode = memo(function GraphNode({
  box,
  name,
  caption,
  status,
  agentId,
  onFocusAgent,
}: NodeProps) {
  const accent = accentFor(status);
  const live = isLive(status);
  const handlePress = useCallback(() => onFocusAgent(agentId), [agentId, onFocusAgent]);
  const slot = useMemo(
    () => ({ left: box.x, top: box.y, width: box.width, height: box.height }),
    [box.x, box.y, box.width, box.height],
  );
  const card = useMemo(
    () => [
      styles.card,
      {
        borderColor: status === "failed" ? "transparent" : (accent ?? COLORS.idleBorder),
        boxShadow: glowFor(status),
      },
    ],
    [accent, status],
  );
  const captionStyle = useMemo(
    () => [accent ? styles.captionOn : styles.captionIdle, accent ? { color: accent } : null],
    [accent],
  );
  return (
    <View style={[styles.slot, slot]}>
      {live ? <Halo color={COLORS.cyan} /> : null}
      <Pressable style={card} onPress={handlePress} accessibilityRole="button">
        <Text style={[styles.name, accent ? styles.nameOn : null]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={captionStyle} numberOfLines={1}>
          {caption}
        </Text>
      </Pressable>
      {status === "failed" ? <Flicker /> : null}
    </View>
  );
});

export const OrchestratorGraph = memo(function OrchestratorGraph({
  coordinatorLabel,
  coordinatorPhase,
  coordinatorActive,
  workers,
  onFocusCoordinator,
  onFocusAgent,
}: OrchestratorGraphProps) {
  const [width, setWidth] = useState(0);
  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    setWidth(Math.round(event.nativeEvent.layout.width) - SURFACE_PADDING_X * 2);
  }, []);
  const now = useNow(workers.some((worker) => isLive(worker.runtime?.status)));
  const layout = useMemo(
    () => layoutOrchestratorGraph({ width: Math.max(width, 240), workerCount: workers.length }),
    [width, workers.length],
  );
  const canvas = useMemo(
    () => ({ height: layout.height, width: Math.max(width, 240) }),
    [layout.height, width],
  );
  const hubSlot = useMemo(
    () => ({
      left: layout.hub.x,
      top: layout.hub.y,
      width: layout.hub.width,
      height: layout.hub.height,
    }),
    [layout.hub],
  );
  const hubCard = useMemo(
    () => [styles.card, { borderColor: COLORS.violet, boxShadow: GLOW.violet }],
    [],
  );

  return (
    <View style={styles.surface} onLayout={handleLayout} testID="orchestrator-graph">
      <View style={canvas}>
        <Svg width={canvas.width} height={canvas.height} style={styles.edges}>
          {layout.edges.map((edge, index) => (
            <Line
              key={workers[index]?.roleId ?? index}
              x1={edge.x1}
              y1={edge.y1}
              x2={edge.x2}
              y2={edge.y2}
              stroke={COLORS.edge}
              strokeWidth={1.5}
            />
          ))}
        </Svg>
        {layout.edges.map((edge, index) => {
          const status = workers[index]?.runtime?.status;
          if (!isLive(status)) return null;
          const reverse = status === "returning";
          const key = workers[index]?.roleId ?? index;
          return (
            <View key={key} style={styles.fill} pointerEvents="none">
              <FlowLine edge={edge} reverse={reverse} />
              <Packet edge={edge} shift={0} reverse={reverse} />
              <Packet edge={edge} shift={0.5} reverse={reverse} />
            </View>
          );
        })}
        <View style={[styles.slot, hubSlot]}>
          {coordinatorActive ? <Halo color={COLORS.violet} /> : null}
          <Pressable style={hubCard} onPress={onFocusCoordinator} accessibilityRole="button">
            <Text style={[styles.name, styles.nameOn]} numberOfLines={1}>
              Orquestrador
            </Text>
            <Text style={styles.sub} numberOfLines={1}>
              {coordinatorPhase} · {coordinatorLabel}
            </Text>
          </Pressable>
        </View>
        {workers.map((worker, index) => {
          const box = layout.nodes[index];
          if (!box) return null;
          const status = worker.runtime?.status ?? "idle";
          return (
            <GraphNode
              key={worker.roleId}
              box={box}
              name={worker.name}
              caption={captionFor(worker.runtime, now)}
              status={status}
              agentId={worker.runtime?.agentId}
              onFocusAgent={onFocusAgent}
            />
          );
        })}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  surface: {
    paddingVertical: SURFACE_PADDING_Y,
    paddingHorizontal: SURFACE_PADDING_X,
  },
  edges: { position: "absolute", left: 0, top: 0 },
  fill: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
  slot: { position: "absolute" },
  card: {
    flex: 1,
    backgroundColor: COLORS.node,
    borderWidth: 1.2,
    borderRadius: 12,
    paddingHorizontal: 12,
    justifyContent: "center",
    gap: 4,
  },
  overlay: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderWidth: 1.2,
    borderRadius: 12,
  },
  flicker: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderWidth: 1.2,
    borderRadius: 12,
    borderColor: COLORS.red,
    pointerEvents: "none",
  },
  dashFrame: {
    position: "absolute",
    height: 2,
    overflow: "hidden",
    transformOrigin: "0px 1px",
  },
  dashRunner: { position: "absolute", left: 0, top: 0, height: 2 },
  packet: {
    position: "absolute",
    left: 0,
    top: 0,
    width: PACKET_SIZE,
    height: PACKET_SIZE,
    borderRadius: PACKET_SIZE / 2,
    backgroundColor: COLORS.cyan,
    boxShadow: "0 0 8px 3px rgba(61, 242, 255, 0.8)",
    alignItems: "center",
    justifyContent: "center",
  },
  packetCore: { width: 4, height: 4, borderRadius: 2, backgroundColor: "#ffffff" },
  name: { color: COLORS.name, fontSize: 11, fontWeight: "600" },
  nameOn: { color: COLORS.nameOn },
  sub: { color: COLORS.sub, fontSize: 10 },
  captionIdle: { color: COLORS.sub, fontSize: 10 },
  captionOn: { fontSize: 9, fontWeight: "700", letterSpacing: 0.7 },
});
