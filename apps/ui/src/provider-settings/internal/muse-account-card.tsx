import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AppearanceText as Text } from "@/appearance/text";
import {
  AdaptiveModalSheet,
  SheetHeaderSubtitle,
  type SheetHeader,
} from "@/components/adaptive-modal-sheet";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { getDesktopHost, type DesktopMuseWebStatus } from "@/desktop/host";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { MuseConnectorModal } from "./muse-connector-modal";

const MUSE_MODAL_SNAP_POINTS = ["45%"];
const MUSE_MODAL_HEADER: SheetHeader = {
  title: "Conta Muse",
  subtitle: <SheetHeaderSubtitle text="Conecte sua conta em muse.ai pelo navegador da Luna" />,
};

interface FeedbackState {
  kind: "info" | "error";
  message: string;
}

function readStatusLabel(
  status: DesktopMuseWebStatus | null,
  loading: boolean,
  supported: boolean,
): string {
  if (!supported) return "Apenas Desktop";
  if (loading && !status) return "Verificando...";
  if (!status) return "Desconectado";
  return status.connected ? "Conectado" : "Desconectado";
}

function useMuseWebAccountActions(serverId: string) {
  const { refresh } = useProvidersSnapshot(serverId);
  const museWeb = getDesktopHost()?.museWeb;
  const supported = Boolean(museWeb);

  const [status, setStatus] = useState<DesktopMuseWebStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [openingLogin, setOpeningLogin] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const fetchStatus = useCallback(async () => {
    if (!museWeb) return;
    setLoadingStatus(true);
    try {
      const next = await museWeb.getStatus();
      setStatus(next);
      void refresh(["muse-web"]);
    } catch (error) {
      setFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : "Erro ao verificar sessão do Muse.",
      });
    } finally {
      setLoadingStatus(false);
    }
  }, [museWeb, refresh]);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  const openLogin = useCallback(async () => {
    if (!museWeb) return;
    setOpeningLogin(true);
    setFeedback(null);
    try {
      await museWeb.openLogin();
      setFeedback({
        kind: "info",
        message: "Janela de login aberta em muse.ai. Após entrar, clique em Atualizar status.",
      });
    } catch (error) {
      setFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : "Erro ao abrir janela do Muse.",
      });
    } finally {
      setOpeningLogin(false);
    }
  }, [museWeb]);

  const logout = useCallback(async () => {
    if (!museWeb) return;
    setLoggingOut(true);
    setFeedback(null);
    try {
      await museWeb.logout();
      await fetchStatus();
      setFeedback({ kind: "info", message: "Sessão do Muse encerrada." });
    } catch (error) {
      setFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : "Erro ao encerrar sessão do Muse.",
      });
    } finally {
      setLoggingOut(false);
    }
  }, [fetchStatus, museWeb]);

  return {
    supported,
    status,
    loadingStatus,
    openingLogin,
    loggingOut,
    feedback,
    fetchStatus,
    openLogin,
    logout,
  };
}

function readSubtitle(supported: boolean, isConnected: boolean): string {
  if (!supported) return "O login web do Muse requer o aplicativo Luna Desktop.";
  if (isConnected) {
    return "Sessão autenticada no navegador da Luna. Pronta para usar o provedor Muse Web.";
  }
  return "Entre com sua conta Meta em muse.ai para usar os modelos do Muse no chat.";
}

function MuseStatusHeader({
  status,
  loadingStatus,
  supported,
}: {
  status: DesktopMuseWebStatus | null;
  loadingStatus: boolean;
  supported: boolean;
}) {
  const statusLabel = readStatusLabel(status, loadingStatus, supported);
  const isConnected = Boolean(status?.connected);

  return (
    <View style={styles.headerRow}>
      <View style={styles.statusGroup}>
        <Text style={styles.title}>Autenticação (muse.ai)</Text>
        <Text style={styles.subtitle}>{readSubtitle(supported, isConnected)}</Text>
      </View>
      <View style={styles.badge}>
        <Text style={[styles.badgeText, isConnected ? styles.badgeTextOk : styles.badgeTextWarn]}>
          {statusLabel}
        </Text>
      </View>
    </View>
  );
}

function MuseAccountContent({ serverId }: { serverId: string }) {
  const actions = useMuseWebAccountActions(serverId);
  const isConnected = Boolean(actions.status?.connected);
  const [connectorOpen, setConnectorOpen] = useState(false);
  const openConnector = useCallback(() => setConnectorOpen(true), []);
  const closeConnector = useCallback(() => setConnectorOpen(false), []);

  return (
    <View style={styles.container} testID="muse-account-card">
      <MuseStatusHeader
        status={actions.status}
        loadingStatus={actions.loadingStatus}
        supported={actions.supported}
      />

      <View style={styles.buttonRow}>
        <Button
          variant="default"
          size="sm"
          loading={actions.openingLogin}
          disabled={!actions.supported || actions.openingLogin}
          onPress={actions.openLogin}
          testID="muse-login-button"
        >
          {isConnected ? "Abrir muse.ai" : "Entrar com conta Muse"}
        </Button>
        <Button
          variant="outline"
          size="sm"
          loading={actions.loadingStatus}
          disabled={!actions.supported || actions.loadingStatus}
          onPress={actions.fetchStatus}
          testID="muse-refresh-status-button"
        >
          Atualizar status
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onPress={openConnector}
          testID="muse-connector-open-button"
        >
          Conector API
        </Button>
        {isConnected ? (
          <Button
            variant="outline"
            size="sm"
            loading={actions.loggingOut}
            disabled={!actions.supported || actions.loggingOut}
            onPress={actions.logout}
            testID="muse-logout-button"
          >
            Sair
          </Button>
        ) : null}
      </View>

      <MuseConnectorModal visible={connectorOpen} serverId={serverId} onClose={closeConnector} />

      {actions.feedback ? (
        <Alert
          variant={actions.feedback.kind === "error" ? "error" : "info"}
          title={actions.feedback.kind === "error" ? "Erro" : "Muse"}
          description={actions.feedback.message}
          testID="muse-account-feedback"
        />
      ) : null}
    </View>
  );
}

/** Displays Muse Web (`muse.ai`) account status and login controls in Provider Settings. */
export function MuseAccountCard({ serverId }: { serverId: string }) {
  return (
    <SettingsSection title="Conta Muse">
      <SettingsCard>
        <MuseAccountContent serverId={serverId} />
      </SettingsCard>
    </SettingsSection>
  );
}

/** Quick modal for authenticating with `muse.ai` from the sidebar. */
export function MuseAccountModal({
  visible,
  serverId,
  onClose,
}: {
  visible: boolean;
  serverId: string;
  onClose: () => void;
}) {
  return (
    <AdaptiveModalSheet
      header={MUSE_MODAL_HEADER}
      visible={visible}
      onClose={onClose}
      desktopMaxWidth={440}
      snapPoints={MUSE_MODAL_SNAP_POINTS}
      testID="muse-account-modal"
    >
      <View style={styles.modalBody}>
        <MuseAccountContent serverId={serverId} />
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  modalBody: {
    paddingBottom: theme.spacing[4],
  },
  container: {
    padding: theme.spacing[4],
    gap: theme.spacing[3],
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  statusGroup: {
    flex: 1,
    gap: theme.spacing[1],
  },
  title: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
  },
  subtitle: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  badge: {
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface2,
  },
  badgeText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foregroundMuted,
  },
  badgeTextOk: {
    color: theme.colors.statusSuccess,
  },
  badgeTextWarn: {
    color: theme.colors.statusWarning,
  },
  buttonRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
}));
