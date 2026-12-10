import React, { useCallback, useMemo } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { describeRecentActivity, type ActivityLine } from "./derive-role-states";
import { formatDuration } from "./format-duration";
import { OrchestratorGraph, type GraphWorker } from "./orchestrator-graph";
import { LIVE_COLOR } from "./palette";
import { useOrchestratorRuntimeStore, type OrchestratorSessionState } from "./runtime-store";
import { useOrchestratorLive } from "./use-orchestrator-live";

export interface OrchestratorSidebarPaneProps {
  serverId: string;
  workspaceKey: string;
  onOpenCreate: () => void;
  onOpenEdit: () => void;
}

const ACTIVITY_LIMIT = 5;

function resolvePhase(session: OrchestratorSessionState, workingCount: number): string {
  if (session.status === "paused") return "pausado";
  if (session.status === "completed") return "concluído";
  return workingCount > 0 ? "delegando" : "planejando";
}

export function OrchestratorSidebarPane({
  serverId,
  workspaceKey,
  onOpenCreate,
  onOpenEdit,
}: OrchestratorSidebarPaneProps) {
  const client = useHostRuntimeClient(serverId);
  const session = useOrchestratorRuntimeStore((s) => s.sessionsByWorkspace[workspaceKey] ?? null);
  const setPaused = useOrchestratorRuntimeStore((s) => s.setPaused);
  const coordinatorAgent = useSessionStore((s) =>
    session ? s.sessions[serverId]?.agents.get(session.agentId) : undefined,
  );
  const openTab = useWorkspaceLayoutStore((s) => s.openTab);

  const { activeRoles, roleNames, roleStates } = useOrchestratorLive(serverId, session);
  const workers = useMemo<GraphWorker[]>(
    () =>
      activeRoles.map((role, index) => ({
        roleId: role.id,
        name: roleNames[index]?.name ?? role.id,
        modelLabel: role.modelId ? `${role.provider} · ${role.modelId}` : role.provider,
        runtime: roleStates[role.id],
      })),
    [activeRoles, roleNames, roleStates],
  );
  const activity = useMemo(
    () =>
      describeRecentActivity({
        roles: roleNames.map((role, index) => ({ ...role, cli: workers[index]?.modelLabel })),
        states: roleStates,
        limit: ACTIVITY_LIMIT,
      }),
    [roleNames, roleStates, workers],
  );
  const workingCount = workers.filter((worker) => worker.runtime?.status === "working").length;
  const isCoordinatorRunning =
    session?.status === "running" &&
    (coordinatorAgent?.status === "running" || coordinatorAgent === undefined);

  const handleFocusAgent = useCallback(
    (targetAgentId?: string) => {
      const agentId = targetAgentId ?? session?.agentId;
      if (!agentId) return;
      openTab({ workspaceKey, target: { kind: "agent", agentId }, intent: "reveal" });
    },
    [openTab, session?.agentId, workspaceKey],
  );
  const handleFocusCoordinator = useCallback(
    () => handleFocusAgent(session?.agentId),
    [handleFocusAgent, session?.agentId],
  );
  const handleTogglePause = useCallback(() => {
    if (!session) return;
    const nextPaused = session.status !== "paused";
    setPaused(workspaceKey, nextPaused);
    if (nextPaused && client && coordinatorAgent?.status === "running") {
      void client.cancelAgent(session.agentId).catch(() => undefined);
    }
  }, [client, coordinatorAgent?.status, session, setPaused, workspaceKey]);

  const statusDotStyle = useMemo(
    () => [styles.statusDot, isCoordinatorRunning ? styles.statusDotSend : styles.statusDotIdle],
    [isCoordinatorRunning],
  );

  if (!session) {
    return (
      <View style={styles.emptyContainer} testID="orchestrator-sidebar-empty">
        <Text style={styles.emptyTitle}>Nenhuma orquestração ativa</Text>
        <Text style={styles.emptyDesc}>
          Crie um Orquestrador para acompanhar aqui o trabalho de cada papel em tempo real.
        </Text>
        <Button variant="default" size="sm" onPress={onOpenCreate}>
          + Novo Orquestrador
        </Button>
      </View>
    );
  }

  const coordinatorLabel = session.config.coordinator.modelId
    ? `${session.config.coordinator.provider} · ${session.config.coordinator.modelId}`
    : session.config.coordinator.provider;
  const phase = resolvePhase(session, workingCount);

  return (
    <View style={styles.container} testID="orchestrator-sidebar-pane">
      <View style={styles.toolbar}>
        <View style={styles.toolbarLeft}>
          <View style={statusDotStyle} />
          <Text style={styles.toolbarStatus} numberOfLines={1}>
            {isCoordinatorRunning
              ? `Orquestrando · ${workingCount} de ${workers.length} ativos`
              : `Orquestrador ${phase}`}
          </Text>
        </View>
        <View style={styles.toolbarActions}>
          <Button variant="secondary" size="sm" onPress={handleTogglePause}>
            {session.status === "paused" ? "Retomar" : "Pausar"}
          </Button>
          <Button variant="secondary" size="sm" onPress={onOpenEdit}>
            Editar
          </Button>
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <OrchestratorGraph
          coordinatorLabel={coordinatorLabel}
          coordinatorPhase={phase}
          coordinatorActive={isCoordinatorRunning}
          workers={workers}
          onFocusCoordinator={handleFocusCoordinator}
          onFocusAgent={handleFocusAgent}
        />
        {activity.length > 0 ? (
          <View style={styles.logCard}>
            <Text style={styles.logTitle}>ÚLTIMAS TROCAS</Text>
            {activity.map((item) => (
              <ActivityRow key={item.id} line={item} />
            ))}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function logDotStyle(status: ActivityLine["status"]) {
  if (status === "working" || status === "returning") return styles.logDotLive;
  if (status === "done") return styles.logDotDone;
  return status === "failed" ? styles.logDotFailed : styles.logDotIdle;
}

function ActivityRow({ line }: { line: ActivityLine }) {
  const dot = [styles.logDot, logDotStyle(line.status)];
  return (
    <View style={styles.logRow}>
      <View style={dot} />
      <View style={styles.logTexts}>
        <Text style={styles.logItem} numberOfLines={1}>
          <Text style={styles.logRole}>{line.roleName}</Text> {line.verb}
          {line.durationMs ? ` · ${formatDuration(line.durationMs)}` : ""}
        </Text>
        {line.cli ? (
          <Text style={styles.logCli} numberOfLines={1}>
            {line.cli}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
    minHeight: 0,
    backgroundColor: theme.colors.surfaceSidebar,
  },
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing[6],
    gap: theme.spacing[3],
  },
  emptyTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
    textAlign: "center",
  },
  emptyDesc: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    textAlign: "center",
    maxWidth: 260,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  toolbarLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    flex: 1,
    minWidth: 0,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: theme.borderRadius.full,
  },
  statusDotSend: {
    backgroundColor: theme.colors.palette.blue[400],
  },
  statusDotReturn: {
    backgroundColor: theme.colors.statusSuccess,
  },
  statusDotIdle: {
    backgroundColor: theme.colors.foregroundExtraMuted,
  },
  toolbarStatus: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    flex: 1,
  },
  toolbarActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: theme.spacing[3],
    paddingBottom: theme.spacing[6],
  },
  logCard: {
    marginTop: theme.spacing[3],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[3],
    gap: theme.spacing[1.5],
  },
  logTitle: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 10,
    letterSpacing: 0.5,
    color: theme.colors.foregroundExtraMuted,
  },
  logRow: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[2] },
  logDot: { width: 8, height: 8, marginTop: 5, borderRadius: theme.borderRadius.full },
  logDotLive: { backgroundColor: LIVE_COLOR },
  logDotDone: { backgroundColor: theme.colors.statusSuccess },
  logDotFailed: { backgroundColor: theme.colors.statusDanger },
  logDotIdle: { backgroundColor: theme.colors.foregroundExtraMuted },
  logTexts: { flex: 1, minWidth: 0, gap: 1 },
  logItem: { fontSize: theme.fontSize.sm, color: theme.colors.foreground },
  logRole: { fontWeight: theme.fontWeight.semibold },
  logCli: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 11,
    color: theme.colors.foregroundMuted,
  },
}));
