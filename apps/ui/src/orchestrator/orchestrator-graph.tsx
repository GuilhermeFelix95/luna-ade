import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Svg, { Line } from "react-native-svg";
import { SignalMotion } from "@/components/signal-motion";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import type { SignalPose } from "@/components/signal-motion/types";
import { layoutOrchestratorGraph, type GraphBox } from "./graph-layout";
import type { OrchestratorRoleRuntimeState } from "./runtime-store";

// The graph is a fixed dark surface in every theme, like a terminal.
const COLORS = {
  surface: "#0b1220",
  grid: "rgba(61, 242, 255, 0.06)",
  edge: "#26365a",
  edgeActive: "rgba(61, 242, 255, 0.6)",
  node: "#0c1730",
  nodeBorder: "#26365a",
  text: "#eaf6ff",
  textDim: "#8da2c9",
  cyan: "#3df2ff",
  violet: "#8b6bff",
  green: "#35f0a0",
  red: "#ff5d6c",
} as const;

const PACKET_SIZE = 8;
const PACKET_MS = 1400;
const HALO_MS = 1800;
const SCAN_MS = 4500;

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

function statusText(runtime: OrchestratorRoleRuntimeState | undefined, now: number): string {
  if (!runtime || runtime.status === "idle") return "aguardando";
  const started = runtime.startedAt;
  if (runtime.status === "failed") return "falhou";
  if (runtime.status === "done") {
    return runtime.finishedAt && started
      ? `concluído · ${formatElapsed(runtime.finishedAt - started)}`
      : "concluído";
  }
  return started ? `ativo · ${formatElapsed(now - started)}` : "ativo";
}

function accentFor(status: OrchestratorRoleRuntimeState["status"] | "idle"): string {
  if (status === "working" || status === "returning") return COLORS.cyan;
  if (status === "done") return COLORS.green;
  if (status === "failed") return COLORS.red;
  return COLORS.nodeBorder;
}

const HALO_FROM: SignalPose = { x: 0, y: 0, scale: 1, opacity: 0.7 };
const HALO_TO: SignalPose = { x: 0, y: 0, scale: 1.18, opacity: 0 };

const Halo = memo(function Halo({ color }: { color: string }) {
  const style = useMemo(() => [styles.halo, { borderColor: color }], [color]);
  return <SignalMotion from={HALO_FROM} to={HALO_TO} periodMs={HALO_MS} style={style} />;
});

const Packet = memo(function Packet({
  edge,
}: {
  edge: { x1: number; y1: number; x2: number; y2: number };
}) {
  const from = useMemo<SignalPose>(
    () => ({ x: edge.x1 - PACKET_SIZE / 2, y: edge.y1, scale: 0.6, opacity: 0 }),
    [edge.x1, edge.y1],
  );
  const to = useMemo<SignalPose>(
    () => ({ x: edge.x2 - PACKET_SIZE / 2, y: edge.y2 - PACKET_SIZE, scale: 1, opacity: 1 }),
    [edge.x2, edge.y2],
  );
  return <SignalMotion from={from} to={to} periodMs={PACKET_MS} style={styles.packet} />;
});

interface NodeProps {
  box: GraphBox;
  name: string;
  caption: string;
  accent: string;
  active: boolean;
  dim: boolean;
  agentId?: string;
  onFocusAgent: (agentId?: string) => void;
}

const GraphNode = memo(function GraphNode({
  box,
  name,
  caption,
  accent,
  active,
  dim,
  agentId,
  onFocusAgent,
}: NodeProps) {
  const handlePress = useCallback(() => onFocusAgent(agentId), [agentId, onFocusAgent]);
  const position = useMemo(
    () => ({ left: box.x, top: box.y, width: box.width, height: box.height }),
    [box.x, box.y, box.width, box.height],
  );
  const cardStyle = useMemo(
    () => [styles.nodeCard, { borderColor: accent }, dim ? styles.nodeDim : null],
    [accent, dim],
  );
  return (
    <View style={[styles.nodeSlot, position]}>
      {active ? <Halo color={accent} /> : null}
      <Pressable style={cardStyle} onPress={handlePress} accessibilityRole="button">
        <Text style={styles.nodeName} numberOfLines={1}>
          {name}
        </Text>
        <Text
          style={[styles.nodeCaption, { color: dim ? COLORS.textDim : accent }]}
          numberOfLines={1}
        >
          {caption}
        </Text>
      </Pressable>
    </View>
  );
});

const SCAN_FROM: SignalPose = { x: 0, y: -60, scale: 1, opacity: 1 };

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
    setWidth(Math.round(event.nativeEvent.layout.width) - 24);
  }, []);
  const anyWorking = workers.some(
    (worker) => worker.runtime?.status === "working" || worker.runtime?.status === "returning",
  );
  const now = useNow(anyWorking);
  const layout = useMemo(
    () => layoutOrchestratorGraph({ width: Math.max(width, 240), workerCount: workers.length }),
    [width, workers.length],
  );
  const scanTo = useMemo<SignalPose>(
    () => ({ x: 0, y: layout.height + 60, scale: 1, opacity: 1 }),
    [layout.height],
  );
  const canvasStyle = useMemo(() => ({ height: layout.height }), [layout.height]);
  const hubPosition = useMemo(
    () => ({
      left: layout.hub.x,
      top: layout.hub.y,
      width: layout.hub.width,
      height: layout.hub.height,
    }),
    [layout.hub],
  );

  return (
    <View style={styles.surface} onLayout={handleLayout} testID="orchestrator-graph">
      {coordinatorActive ? (
        <SignalMotion from={SCAN_FROM} to={scanTo} periodMs={SCAN_MS} style={styles.scan} />
      ) : null}
      <View style={canvasStyle}>
        <Svg width={Math.max(width, 240)} height={layout.height} style={styles.edges}>
          {layout.edges.map((edge, index) => {
            const status = workers[index]?.runtime?.status;
            const live = status === "working" || status === "returning";
            return (
              <Line
                key={workers[index]?.roleId ?? index}
                x1={edge.x1}
                y1={edge.y1}
                x2={edge.x2}
                y2={edge.y2}
                stroke={live ? COLORS.edgeActive : COLORS.edge}
                strokeWidth={1.5}
                strokeDasharray={live ? "4 6" : undefined}
              />
            );
          })}
        </Svg>
        {layout.edges.map((edge, index) => {
          const status = workers[index]?.runtime?.status;
          return status === "working" || status === "returning" ? (
            <Packet key={`packet-${workers[index]?.roleId ?? index}`} edge={edge} />
          ) : null;
        })}
        <View style={[styles.nodeSlot, hubPosition]}>
          {coordinatorActive ? <Halo color={COLORS.violet} /> : null}
          <Pressable
            style={[styles.nodeCard, styles.hub]}
            onPress={onFocusCoordinator}
            accessibilityRole="button"
          >
            <Text style={styles.nodeName} numberOfLines={1}>
              Orquestrador
            </Text>
            <Text style={[styles.nodeCaption, { color: COLORS.violet }]} numberOfLines={1}>
              {coordinatorPhase}
            </Text>
            <Text style={styles.nodeMeta} numberOfLines={1}>
              {coordinatorLabel}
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
              caption={statusText(worker.runtime, now)}
              accent={accentFor(status)}
              active={status === "working" || status === "returning"}
              dim={status === "idle"}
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
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#1b2a47",
    padding: 12,
    overflow: "hidden",
  },
  edges: { position: "absolute", left: 0, top: 0 },
  scan: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 60,
    backgroundColor: COLORS.grid,
  },
  nodeSlot: { position: "absolute" },
  nodeCard: {
    flex: 1,
    backgroundColor: COLORS.node,
    borderWidth: 1.2,
    borderRadius: 12,
    paddingHorizontal: 10,
    justifyContent: "center",
    gap: 2,
  },
  nodeDim: { opacity: 0.6 },
  hub: { borderColor: COLORS.violet },
  halo: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderWidth: 1.2,
    borderRadius: 12,
  },
  packet: {
    position: "absolute",
    left: 0,
    top: 0,
    width: PACKET_SIZE,
    height: PACKET_SIZE,
    borderRadius: PACKET_SIZE / 2,
    backgroundColor: COLORS.cyan,
  },
  nodeName: { color: COLORS.text, fontSize: 12, fontWeight: "600" },
  nodeCaption: { fontSize: 10, fontWeight: "700", letterSpacing: 0.4 },
  nodeMeta: { color: COLORS.textDim, fontSize: 10 },
});
