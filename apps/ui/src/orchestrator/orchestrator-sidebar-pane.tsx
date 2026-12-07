import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { getActiveOrchestratorRoles, getRoleMetaById, type OrchestratorRoleConfig } from "./model";
import {
  useOrchestratorRuntimeStore,
  type OrchestratorHandoffDirection,
  type OrchestratorRoleRuntimeState,
  type OrchestratorSessionState,
} from "./runtime-store";

export interface OrchestratorSidebarPaneProps {
  serverId: string;
  workspaceKey: string;
  onOpenCreate: () => void;
  onOpenEdit: () => void;
}

function resolveWireLabel(isActive: boolean, direction: OrchestratorHandoffDirection): string {
  if (!isActive) return "contexto isolado";
  return direction === "send" ? "↓ enviando tarefa" : "↑ retornando handoff";
}

function resolveRoleBadgeLabel(
  isSending: boolean,
  isReturning: boolean,
  status: OrchestratorRoleRuntimeState["status"],
): string {
  if (isSending) return "trabalhando";
  if (isReturning) return "devolvendo ↑";
  if (status === "done") return "concluído";
  return "aguardando";
}

function resolveToolbarLabel(
  session: OrchestratorSessionState,
  activeRoleName: string | null,
): string {
  if (session.status === "paused") return "Orquestrador pausado";
  if (session.status === "completed") return "Orquestração concluída";
  if (!activeRoleName) return "Orquestrador ativo";
  return session.direction === "send"
    ? `Orquestrador → ${activeRoleName}`
    : `${activeRoleName} → Orquestrador`;
}

const HandoffWireBridge = memo(function HandoffWireBridge({
  isActive,
  direction,
}: {
  isActive: boolean;
  direction: OrchestratorHandoffDirection;
}) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!isActive) {
      progress.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 1050,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: false,
      }),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [isActive, progress]);

  const translateY = useMemo(
    () =>
      progress.interpolate({
        inputRange: [0, 1],
        outputRange: direction === "send" ? [0, 34] : [34, 0],
      }),
    [direction, progress],
  );

  const wireLineStyle = useMemo(() => {
    if (!isActive) return [styles.wireVertical];
    return [
      styles.wireVertical,
      direction === "send" ? styles.wireVerticalSend : styles.wireVerticalReturn,
    ];
  }, [direction, isActive]);

  const packetStyle = useMemo(
    () => [
      styles.wirePacket,
      direction === "send" ? styles.wirePacketSend : styles.wirePacketReturn,
      { transform: [{ translateY }] },
    ],
    [direction, translateY],
  );

  const pillTextStyle = useMemo(() => {
    if (!isActive) return [styles.wirePillText];
    return [
      styles.wirePillText,
      direction === "send" ? styles.wireTextSend : styles.wireTextReturn,
    ];
  }, [direction, isActive]);

  return (
    <View style={styles.wiresBox}>
      <View style={wireLineStyle}>{isActive ? <Animated.View style={packetStyle} /> : null}</View>
      <View style={styles.wireBranchRow}>
        <View style={styles.wireBranchLeft} />
        <View style={styles.wireBranchRight} />
      </View>
      <View style={styles.wirePill}>
        <Text style={pillTextStyle}>{resolveWireLabel(isActive, direction)}</Text>
      </View>
    </View>
  );
});

interface RoleSpokeCardProps {
  role: OrchestratorRoleConfig;
  name: string;
  runtime: OrchestratorRoleRuntimeState | undefined;
  isActive: boolean;
  direction: OrchestratorHandoffDirection;
  onFocusAgent: (agentId?: string) => void;
}

const RoleSpokeCard = memo(function RoleSpokeCard({
  role,
  name,
  runtime,
  isActive,
  direction,
  onFocusAgent,
}: RoleSpokeCardProps) {
  const [expanded, setExpanded] = useState(false);
  const status = runtime?.status ?? "idle";
  const isSending = isActive && direction === "send";
  const isReturning = isActive && direction === "return";
  const badgeLabel = resolveRoleBadgeLabel(isSending, isReturning, status);

  const cardStyle = useMemo(
    () => [
      styles.roleCard,
      isSending ? styles.roleCardSending : null,
      isReturning ? styles.roleCardReturning : null,
      !isActive && status === "idle" ? styles.roleCardIdle : null,
    ],
    [isActive, isReturning, isSending, status],
  );

  const badgeStyle = useMemo(
    () => [
      styles.roleBadge,
      isSending ? styles.roleBadgeSend : null,
      isReturning || status === "done" ? styles.roleBadgeReturn : null,
    ],
    [isReturning, isSending, status],
  );

  const handleToggleExpand = useCallback(() => setExpanded((prev) => !prev), []);
  const handleOpenAgent = useCallback(
    () => onFocusAgent(runtime?.agentId),
    [onFocusAgent, runtime?.agentId],
  );

  const modelText = role.modelId ? `${role.provider} · ${role.modelId}` : role.provider;

  return (
    <Pressable style={cardStyle} onPress={handleToggleExpand}>
      <View style={styles.roleCardHead}>
        <Text style={styles.roleCardName} numberOfLines={1}>
          {name}
        </Text>
        <View style={badgeStyle}>
          <Text style={styles.roleBadgeText}>{badgeLabel}</Text>
        </View>
      </View>
      <Text style={styles.roleCardModel} numberOfLines={1}>
        {modelText} · {role.effort}
      </Text>
      <Text style={styles.roleCardTask} numberOfLines={expanded ? 4 : 2}>
        {runtime?.taskText ?? "Aguardando tarefa do Orquestrador..."}
      </Text>
      <View style={styles.roleCardFooter}>
        <Text style={styles.roleFooterHint}>{expanded ? "▾ ocultar" : "▸ handoff"}</Text>
        <Pressable onPress={handleOpenAgent} hitSlop={6}>
          <Text style={styles.roleOpenLink}>Abrir aba →</Text>
        </Pressable>
      </View>
    </Pressable>
  );
});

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

  const isCoordinatorRunning =
    session?.status === "running" &&
    (coordinatorAgent?.status === "running" || coordinatorAgent === undefined);

  const activeRoles = useMemo(
    () => (session ? getActiveOrchestratorRoles(session.config, session.customRoles) : []),
    [session],
  );

  const handleFocusAgent = useCallback(
    (targetAgentId?: string) => {
      const agentId = targetAgentId ?? session?.agentId;
      if (!agentId) return;
      openTab({
        workspaceKey,
        target: { kind: "agent", agentId },
        intent: "reveal",
      });
    },
    [openTab, session?.agentId, workspaceKey],
  );

  const handleTogglePause = useCallback(() => {
    if (!session) return;
    const nextPaused = session.status !== "paused";
    setPaused(workspaceKey, nextPaused);
    if (nextPaused && client && coordinatorAgent?.status === "running") {
      void client.cancelAgent(session.agentId).catch(() => undefined);
    }
  }, [client, coordinatorAgent?.status, session, setPaused, workspaceKey]);

  const handleFocusCoordinator = useCallback(() => {
    handleFocusAgent(session?.agentId);
  }, [handleFocusAgent, session?.agentId]);

  const isSending = session?.direction === "send";

  const statusDotStyle = useMemo(() => {
    if (!isCoordinatorRunning) return [styles.statusDot, styles.statusDotIdle];
    return [styles.statusDot, isSending ? styles.statusDotSend : styles.statusDotReturn];
  }, [isCoordinatorRunning, isSending]);

  const hubCardStyle = useMemo(() => {
    if (!isCoordinatorRunning) return [styles.hubCard];
    return [styles.hubCard, isSending ? styles.hubCardSend : styles.hubCardReturn];
  }, [isCoordinatorRunning, isSending]);

  const directionPillStyle = useMemo(
    () => [styles.directionPill, isSending ? styles.directionPillSend : styles.directionPillReturn],
    [isSending],
  );

  if (!session) {
    return (
      <View style={styles.emptyContainer} testID="orchestrator-sidebar-empty">
        <Text style={styles.emptyTitle}>Nenhuma orquestração ativa</Text>
        <Text style={styles.emptyDesc}>
          Crie um Orquestrador para acompanhar aqui os envios e retornos de handoff em tempo real.
        </Text>
        <Button variant="default" size="sm" onPress={onOpenCreate}>
          + Novo Orquestrador
        </Button>
      </View>
    );
  }

  const coordModelText = session.config.coordinator.modelId
    ? `${session.config.coordinator.provider} · ${session.config.coordinator.modelId}`
    : session.config.coordinator.provider;

  const activeRoleName = session.activeRoleId
    ? (getRoleMetaById(session.activeRoleId, session.customRoles)?.name ?? session.activeRoleId)
    : null;

  const toolbarLabel = resolveToolbarLabel(session, activeRoleName);

  return (
    <View style={styles.container} testID="orchestrator-sidebar-pane">
      <View style={styles.toolbar}>
        <View style={styles.toolbarLeft}>
          <View style={statusDotStyle} />
          <Text style={styles.toolbarStatus} numberOfLines={1}>
            {toolbarLabel}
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
        <Pressable style={hubCardStyle} onPress={handleFocusCoordinator}>
          <View style={styles.hubTop}>
            <Text style={styles.hubTitle}>Orquestrador</Text>
            <View style={directionPillStyle}>
              <Text style={styles.directionPillText}>
                {isSending ? "↓ enviando" : "↑ recebendo"}
              </Text>
            </View>
          </View>
          <Text style={styles.hubSub}>
            {coordModelText} · {session.config.coordinator.effort}
          </Text>
          <View style={styles.hubMsgBox}>
            <Text style={styles.hubMsgText}>{session.hubMessage}</Text>
          </View>
        </Pressable>

        <HandoffWireBridge
          isActive={isCoordinatorRunning && session.activeRoleId !== null}
          direction={session.direction}
        />

        <View style={styles.rolesGrid}>
          {activeRoles.map((role) => {
            const meta = getRoleMetaById(role.id, session.customRoles);
            return (
              <View key={role.id} style={styles.roleCell}>
                <RoleSpokeCard
                  role={role}
                  name={meta?.name ?? role.id}
                  runtime={session.roleStates[role.id]}
                  isActive={isCoordinatorRunning && session.activeRoleId === role.id}
                  direction={session.direction}
                  onFocusAgent={handleFocusAgent}
                />
              </View>
            );
          })}
        </View>

        {session.handoffLogs.length > 0 ? (
          <View style={styles.logCard}>
            <Text style={styles.logTitle}>ÚLTIMAS TROCAS DE HANDOFF</Text>
            {session.handoffLogs.slice(0, 5).map((item) => (
              <Text key={item.id} style={styles.logItem}>
                {item.text}
              </Text>
            ))}
          </View>
        ) : null}
      </ScrollView>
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
  hubCard: {
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[3],
    gap: theme.spacing[1.5],
  },
  hubCardSend: {
    borderColor: theme.colors.palette.blue[400],
  },
  hubCardReturn: {
    borderColor: theme.colors.statusSuccess,
  },
  hubTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  hubTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.foreground,
  },
  directionPill: {
    borderWidth: theme.borderWidth[1],
    borderRadius: theme.borderRadius.full,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: 2,
  },
  directionPillSend: {
    borderColor: theme.colors.palette.blue[400],
  },
  directionPillReturn: {
    borderColor: theme.colors.statusSuccess,
  },
  directionPillText: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 10,
    color: theme.colors.foreground,
  },
  hubSub: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 10.5,
    color: theme.colors.foregroundMuted,
  },
  hubMsgBox: {
    backgroundColor: theme.colors.surface1,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1.5],
    marginTop: 2,
  },
  hubMsgText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
  },
  wiresBox: {
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  wireVertical: {
    width: 2,
    height: 46,
    backgroundColor: theme.colors.border,
    alignItems: "center",
    position: "relative",
  },
  wireVerticalSend: {
    backgroundColor: theme.colors.palette.blue[400],
  },
  wireVerticalReturn: {
    backgroundColor: theme.colors.statusSuccess,
  },
  wirePacket: {
    width: 8,
    height: 8,
    borderRadius: theme.borderRadius.full,
    position: "absolute",
    top: 2,
  },
  wirePacketSend: {
    backgroundColor: theme.colors.palette.blue[300],
  },
  wirePacketReturn: {
    backgroundColor: theme.colors.statusSuccess,
  },
  wireBranchRow: {
    position: "absolute",
    bottom: 0,
    left: "24%",
    right: "24%",
    height: 10,
    flexDirection: "row",
    borderTopWidth: theme.borderWidth[1],
    borderLeftWidth: theme.borderWidth[1],
    borderRightWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  wireBranchLeft: {
    flex: 1,
  },
  wireBranchRight: {
    flex: 1,
  },
  wirePill: {
    position: "absolute",
    backgroundColor: theme.colors.surfaceSidebar,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.sm,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: 1,
  },
  wirePillText: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 9.5,
    color: theme.colors.foregroundExtraMuted,
  },
  wireTextSend: {
    color: theme.colors.palette.blue[300],
  },
  wireTextReturn: {
    color: theme.colors.statusSuccess,
  },
  rolesGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  roleCell: {
    width: "48.5%",
    minWidth: 140,
    flexGrow: 1,
  },
  roleCard: {
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[2],
    gap: theme.spacing[1],
  },
  roleCardSending: {
    borderColor: theme.colors.palette.blue[400],
  },
  roleCardReturning: {
    borderColor: theme.colors.statusSuccess,
  },
  roleCardIdle: {
    opacity: 0.65,
  },
  roleCardHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[1],
  },
  roleCardName: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
    flex: 1,
  },
  roleBadge: {
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.full,
    paddingHorizontal: theme.spacing[1.5],
    paddingVertical: 1,
  },
  roleBadgeSend: {
    borderColor: theme.colors.palette.blue[400],
  },
  roleBadgeReturn: {
    borderColor: theme.colors.statusSuccess,
  },
  roleBadgeText: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 9,
    color: theme.colors.foregroundMuted,
  },
  roleCardModel: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 10,
    color: theme.colors.foregroundMuted,
  },
  roleCardTask: {
    fontSize: 11,
    color: theme.colors.foreground,
    minHeight: 28,
  },
  roleCardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[1],
    marginTop: 2,
  },
  roleFooterHint: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 9.5,
    color: theme.colors.foregroundExtraMuted,
  },
  roleOpenLink: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 9.5,
    color: theme.colors.foregroundMuted,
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
  logItem: {
    fontSize: 11,
    color: theme.colors.foregroundMuted,
  },
}));
