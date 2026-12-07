import { useCallback, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { AppearanceText as Text } from "@/appearance/text";
import {
  AdaptiveModalSheet,
  AdaptiveTextInput,
  SheetHeaderSubtitle,
  type SheetHeader,
} from "@/components/adaptive-modal-sheet";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { readDesktopManagedLocalCredential } from "@/desktop/daemon/local-credential";
import { getDesktopHost, type DesktopTailscaleStatus } from "@/desktop/host";
import { useHosts } from "@/runtime/host-runtime";
import type { Theme } from "@/styles/theme";
import { hostConnectionUri, type HostConnection, type HostProfile } from "@/types/host-connection";
import { copyToClipboard } from "@/utils/copy-to-clipboard";

const CONNECTOR_MODAL_SNAP_POINTS = ["78%"];
const CONNECTOR_MODAL_HEADER: SheetHeader = {
  title: "Conector Pessoal do Muse",
  subtitle: (
    <SheetHeaderSubtitle text="Permite que o seu muse.ai controle agentes, Orquestrador e UI da Luna" />
  ),
};

const ThemedTextInput = withUnistyles(AdaptiveTextInput, (theme: Theme) => ({
  placeholderTextColor: theme.colors.foregroundMuted,
}));

interface MuseConnectorAdminStatus {
  enabled: boolean;
  token: string;
  tokenPreview: string;
  openApiPath: string;
  openApiUrl: string | null;
  customPublicUrl: string | null;
  tunnel: {
    active: boolean;
    status: string;
    url: string | null;
    providerId: string | null;
    error: string | null;
    availableProviders: Array<{ id: string; label: string }>;
  };
}

function resolveHttpEndpoint(
  connection: HostConnection,
  serverId: string,
): {
  baseUrl: string;
  basicAuthHeader: string | null;
} | null {
  if (connection.type !== "directTcp") return null;
  const uri = hostConnectionUri(connection, serverId);
  if (!uri) return null;
  const parsed = new URL(uri);
  if (parsed.protocol === "ws:") parsed.protocol = "http:";
  else if (parsed.protocol === "wss:") parsed.protocol = "https:";

  let basicAuthHeader: string | null = null;
  if (parsed.username || parsed.password) {
    basicAuthHeader = `Basic ${btoa(`${decodeURIComponent(parsed.username)}:${decodeURIComponent(parsed.password)}`)}`;
    parsed.username = "";
    parsed.password = "";
  }
  return { baseUrl: parsed.origin, basicAuthHeader };
}

async function resolveDesktopDaemonEndpoint(): Promise<{
  baseUrl: string;
  bearerToken: string | null;
} | null> {
  const invoke = getDesktopHost()?.invoke;
  if (typeof invoke !== "function") return null;
  const status = (await invoke("desktop_daemon_status")) as { listen?: string | null } | null;
  const listen = typeof status?.listen === "string" ? status.listen.trim() : "";
  if (!listen || !listen.includes(":")) return null;
  const credential = await invoke("desktop_local_credential", { listen });
  return {
    baseUrl: `http://${listen}`,
    bearerToken: typeof credential === "string" ? credential : null,
  };
}

async function resolveConnectorTarget(hostProfile: HostProfile | null): Promise<{
  baseUrl: string;
  authHeader: string | null;
}> {
  const tcpConnection = hostProfile?.connections.find((conn) => conn.type === "directTcp") ?? null;
  const tcpEndpoint =
    hostProfile && tcpConnection ? resolveHttpEndpoint(tcpConnection, hostProfile.serverId) : null;

  if (hostProfile && tcpConnection && tcpEndpoint) {
    const localCredential = await readDesktopManagedLocalCredential({
      serverId: hostProfile.serverId,
      connection: tcpConnection,
    });
    return {
      baseUrl: tcpEndpoint.baseUrl,
      authHeader: localCredential ? `Bearer ${localCredential}` : tcpEndpoint.basicAuthHeader,
    };
  }

  const desktopEndpoint = await resolveDesktopDaemonEndpoint();
  if (desktopEndpoint) {
    return {
      baseUrl: desktopEndpoint.baseUrl,
      authHeader: desktopEndpoint.bearerToken ? `Bearer ${desktopEndpoint.bearerToken}` : null,
    };
  }

  throw new Error("Host local TCP indisponível.");
}

async function fetchConnectorAdmin<T>(
  hostProfile: HostProfile | null,
  path: string,
  method: "GET" | "POST" = "GET",
  body?: unknown,
): Promise<T> {
  const desktopConnector = getDesktopHost()?.museConnector;
  if (desktopConnector) {
    if (path === "/api/muse-connector/admin/status") {
      return (await desktopConnector.getStatus()) as T;
    }
    if (path === "/api/muse-connector/admin/enable") {
      return (await desktopConnector.setEnabled(
        body as {
          enabled: boolean;
          startTunnel?: boolean;
          providerId?: string;
          customPublicUrl?: string | null;
        },
      )) as T;
    }
    if (path === "/api/muse-connector/admin/regenerate-token") {
      return (await desktopConnector.regenerateToken()) as T;
    }
    if (path === "/api/muse-connector/admin/tunnel") {
      return (await desktopConnector.controlTunnel(
        body as { action: "start" | "stop"; providerId?: string },
      )) as T;
    }
  }

  const { baseUrl, authHeader } = await resolveConnectorTarget(hostProfile);
  const headers: Record<string, string> = {};
  if (authHeader) {
    headers.Authorization = authHeader;
  }
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const payload = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok) {
    throw new Error(payload?.error || `Erro HTTP ${response.status}`);
  }
  if (!payload || typeof payload !== "object" || !("enabled" in payload)) {
    throw new Error(
      "O daemon atual não possui a rota do Conector Muse. Reinicie o daemon local e tente novamente.",
    );
  }
  return payload;
}

function useMuseConnectorAdmin(serverId: string, active: boolean) {
  const hosts = useHosts();
  const hostProfile = useMemo(
    () => hosts.find((entry) => entry.serverId === serverId) ?? hosts[0] ?? null,
    [hosts, serverId],
  );
  const desktopConnector = getDesktopHost()?.museConnector;
  const hasDesktopBridge =
    typeof getDesktopHost()?.invoke === "function" || Boolean(desktopConnector);

  const [status, setStatus] = useState<MuseConnectorAdminStatus | null>(null);
  const [tailscaleStatus, setTailscaleStatus] = useState<DesktopTailscaleStatus | null>(null);
  const [needsFunnelEnable, setNeedsFunnelEnable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "info" | "error"; message: string } | null>(
    null,
  );

  const refreshTailscale = useCallback(async () => {
    if (!desktopConnector?.getTailscaleStatus) return;
    try {
      const ts = await desktopConnector.getTailscaleStatus();
      setTailscaleStatus(ts);
    } catch {
      // ignore
    }
  }, [desktopConnector]);

  const refresh = useCallback(async () => {
    if (!hostProfile && !hasDesktopBridge) return;
    setLoading(true);
    try {
      const [next] = await Promise.all([
        fetchConnectorAdmin<MuseConnectorAdminStatus>(
          hostProfile,
          "/api/muse-connector/admin/status",
        ),
        refreshTailscale(),
      ]);
      setStatus(next);
      setFeedback(null);
    } catch (error) {
      setFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : "Erro ao carregar status do conector.",
      });
    } finally {
      setLoading(false);
    }
  }, [hasDesktopBridge, hostProfile, refreshTailscale]);

  useEffect(() => {
    if (active) void refresh();
  }, [active, refresh]);

  const toggleEnabled = useCallback(async () => {
    if ((!hostProfile && !hasDesktopBridge) || !status) return;
    setBusy(true);
    setFeedback(null);
    try {
      const next = await fetchConnectorAdmin<MuseConnectorAdminStatus>(
        hostProfile,
        "/api/muse-connector/admin/enable",
        "POST",
        { enabled: !status.enabled },
      );
      setStatus(next);
      setFeedback({
        kind: "info",
        message: next.enabled
          ? "Conector ativado apenas para o seu token pessoal."
          : "Conector desativado e túnel fechado.",
      });
    } catch (error) {
      setFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : "Erro ao alterar conector.",
      });
    } finally {
      setBusy(false);
    }
  }, [hasDesktopBridge, hostProfile, status]);

  const toggleTunnel = useCallback(async () => {
    if ((!hostProfile && !hasDesktopBridge) || !status) return;
    setBusy(true);
    setFeedback(null);
    setNeedsFunnelEnable(false);
    try {
      const action = status.tunnel.active ? "stop" : "start";
      const next = await fetchConnectorAdmin<MuseConnectorAdminStatus>(
        hostProfile,
        "/api/muse-connector/admin/tunnel",
        "POST",
        { action, providerId: "tailscale" },
      );
      setStatus(next);
      await refreshTailscale();
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Erro ao gerenciar túnel Tailscale.";
      if (msg.toLowerCase().includes("not enabled")) {
        setNeedsFunnelEnable(true);
      }
      setFeedback({ kind: "error", message: msg });
    } finally {
      setBusy(false);
    }
  }, [hasDesktopBridge, hostProfile, refreshTailscale, status]);

  const installTailscale = useCallback(async () => {
    if (!desktopConnector?.installTailscale) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await desktopConnector.installTailscale();
      await refreshTailscale();
      setFeedback({ kind: "info", message: res.message });
    } catch (error) {
      setFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : "Erro ao instalar Tailscale.",
      });
    } finally {
      setBusy(false);
    }
  }, [desktopConnector, refreshTailscale]);

  const setupTailscaleFunnel = useCallback(async () => {
    if (!desktopConnector?.openTailscaleFunnelSetup) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await desktopConnector.openTailscaleFunnelSetup();
      await refreshTailscale();
      setNeedsFunnelEnable(false);
      setFeedback({ kind: "info", message: res.message });
    } catch (error) {
      setFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : "Erro ao configurar Tailscale Funnel.",
      });
    } finally {
      setBusy(false);
    }
  }, [desktopConnector, refreshTailscale]);

  const saveCustomUrl = useCallback(
    async (rawUrl: string) => {
      if ((!hostProfile && !hasDesktopBridge) || !status) return;
      setBusy(true);
      setFeedback(null);
      try {
        const trimmed = rawUrl.trim();
        const next = await fetchConnectorAdmin<MuseConnectorAdminStatus>(
          hostProfile,
          "/api/muse-connector/admin/enable",
          "POST",
          { enabled: status.enabled, customPublicUrl: trimmed || null },
        );
        setStatus(next);
        setFeedback({
          kind: "info",
          message: trimmed ? "URL externa salva." : "URL externa removida.",
        });
      } catch (error) {
        setFeedback({
          kind: "error",
          message: error instanceof Error ? error.message : "Erro ao salvar URL externa.",
        });
      } finally {
        setBusy(false);
      }
    },
    [hasDesktopBridge, hostProfile, status],
  );

  const regenerateToken = useCallback(async () => {
    if (!hostProfile && !hasDesktopBridge) return;
    setBusy(true);
    setFeedback(null);
    try {
      const next = await fetchConnectorAdmin<MuseConnectorAdminStatus>(
        hostProfile,
        "/api/muse-connector/admin/regenerate-token",
        "POST",
      );
      setStatus(next);
      setFeedback({ kind: "info", message: "Novo token gerado. O anterior foi invalidado." });
    } catch (error) {
      setFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : "Erro ao regenerar token.",
      });
    } finally {
      setBusy(false);
    }
  }, [hasDesktopBridge, hostProfile]);

  return {
    hasHost: Boolean(hostProfile || hasDesktopBridge),
    status,
    tailscaleStatus,
    needsFunnelEnable,
    loading,
    busy,
    showToken,
    setShowToken,
    feedback,
    setFeedback,
    refresh,
    toggleEnabled,
    toggleTunnel,
    installTailscale,
    setupTailscaleFunnel,
    saveCustomUrl,
    regenerateToken,
  };
}

function readTailscaleSubtitle(
  status: MuseConnectorAdminStatus,
  tailscaleStatus: DesktopTailscaleStatus | null,
): string {
  if (status.tunnel.active) {
    return `Online via Tailscale Funnel (${status.tunnel.url ?? "ativo"})`;
  }
  if (tailscaleStatus && !tailscaleStatus.installed) {
    return "Tailscale não instalado. Instale com 1 clique para gerar sua URL HTTPS fixa.";
  }
  if (tailscaleStatus && !tailscaleStatus.loggedIn) {
    return "Tailscale instalado. Entre com sua conta Tailscale para continuar.";
  }
  return "URL HTTPS fixa via Tailscale Funnel (recomendado para o muse.ai).";
}

function TailscaleActionButton({
  notInstalled,
  notLoggedIn,
  active,
  busy,
  onInstallTailscale,
  onSetupFunnel,
  onToggleTunnel,
}: {
  notInstalled: boolean;
  notLoggedIn: boolean;
  active: boolean;
  busy: boolean;
  onInstallTailscale: () => void;
  onSetupFunnel: () => void;
  onToggleTunnel: () => void;
}) {
  if (notInstalled) {
    return (
      <Button
        variant="default"
        size="sm"
        loading={busy}
        disabled={busy}
        onPress={onInstallTailscale}
      >
        Instalar Tailscale
      </Button>
    );
  }
  if (notLoggedIn) {
    return (
      <Button variant="default" size="sm" loading={busy} disabled={busy} onPress={onSetupFunnel}>
        Entrar no Tailscale
      </Button>
    );
  }
  return (
    <Button
      variant={active ? "outline" : "default"}
      size="sm"
      loading={busy}
      disabled={busy}
      onPress={onToggleTunnel}
    >
      {active ? "Parar túnel" : "Iniciar túnel"}
    </Button>
  );
}

function TailscaleSection({
  status,
  tailscaleStatus,
  needsFunnelEnable,
  busy,
  onToggleTunnel,
  onInstallTailscale,
  onSetupFunnel,
  onRefresh,
}: {
  status: MuseConnectorAdminStatus;
  tailscaleStatus: DesktopTailscaleStatus | null;
  needsFunnelEnable: boolean;
  busy: boolean;
  onToggleTunnel: () => void;
  onInstallTailscale: () => void;
  onSetupFunnel: () => void;
  onRefresh: () => void;
}) {
  const notInstalled = Boolean(tailscaleStatus && !tailscaleStatus.installed);
  const notLoggedIn = Boolean(
    tailscaleStatus && tailscaleStatus.installed && !tailscaleStatus.loggedIn,
  );

  return (
    <View style={styles.section}>
      <View style={styles.statusRow}>
        <View style={styles.statusTextGroup}>
          <Text style={styles.fieldLabel}>Tailscale Funnel (HTTPS fixo)</Text>
          <Text style={styles.subtitle}>{readTailscaleSubtitle(status, tailscaleStatus)}</Text>
        </View>

        <TailscaleActionButton
          notInstalled={notInstalled}
          notLoggedIn={notLoggedIn}
          active={status.tunnel.active}
          busy={busy}
          onInstallTailscale={onInstallTailscale}
          onSetupFunnel={onSetupFunnel}
          onToggleTunnel={onToggleTunnel}
        />
      </View>

      {needsFunnelEnable || notLoggedIn || notInstalled ? (
        <View style={styles.rowButtons}>
          {needsFunnelEnable ? (
            <Button variant="secondary" size="sm" disabled={busy} onPress={onSetupFunnel}>
              Habilitar Funnel no navegador
            </Button>
          ) : null}
          <Button variant="outline" size="sm" disabled={busy} onPress={onRefresh}>
            Verificar novamente
          </Button>
        </View>
      ) : null}
    </View>
  );
}

function CustomUrlSection({
  savedUrl,
  busy,
  onSave,
}: {
  savedUrl: string | null;
  busy: boolean;
  onSave: (url: string) => Promise<void>;
}) {
  const [urlInput, setUrlInput] = useState(savedUrl ?? "");
  const [resetCount, setResetCount] = useState(0);

  useEffect(() => {
    setUrlInput(savedUrl ?? "");
    setResetCount((c) => c + 1);
  }, [savedUrl]);

  const handleSave = useCallback(() => {
    void onSave(urlInput);
  }, [onSave, urlInput]);

  return (
    <View style={styles.fieldBlock}>
      <Text style={styles.fieldLabel}>URL externa opcional (ngrok ou domínio próprio)</Text>
      <View style={styles.inputRow}>
        <View style={styles.inputWrap}>
          <ThemedTextInput
            initialValue={urlInput}
            resetKey={`muse-custom-url-${resetCount}`}
            onChangeText={setUrlInput}
            placeholder="https://seu-tunel.ngrok-free.app"
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.input}
          />
        </View>
        <Button variant="secondary" size="sm" disabled={busy} onPress={handleSave}>
          Salvar URL
        </Button>
      </View>
    </View>
  );
}

function ConnectorSecretsSection({
  status,
  showToken,
  busy,
  onToggleShowToken,
  onRegenerateToken,
  onCopy,
  onSaveCustomUrl,
}: {
  status: MuseConnectorAdminStatus;
  showToken: boolean;
  busy: boolean;
  onToggleShowToken: () => void;
  onRegenerateToken: () => void;
  onCopy: (label: string, value: string) => void;
  onSaveCustomUrl: (url: string) => Promise<void>;
}) {
  const handleCopyOpenApi = useCallback(() => {
    if (status.openApiUrl) onCopy("URL do OpenAPI", status.openApiUrl);
  }, [onCopy, status.openApiUrl]);

  const handleCopyToken = useCallback(() => {
    onCopy("Bearer Token", status.token);
  }, [onCopy, status.token]);

  return (
    <View style={styles.section}>
      <CustomUrlSection savedUrl={status.customPublicUrl} busy={busy} onSave={onSaveCustomUrl} />

      <View style={styles.fieldBlock}>
        <Text style={styles.fieldLabel}>URL do OpenAPI (colar no Conector do muse.ai)</Text>
        <Text style={styles.monoBox} selectable>
          {status.openApiUrl ?? "Inicie o Tailscale Funnel acima ou informe uma URL externa."}
        </Text>
        {status.openApiUrl ? (
          <View style={styles.rowButtons}>
            <Button variant="secondary" size="sm" onPress={handleCopyOpenApi}>
              Copiar URL OpenAPI
            </Button>
          </View>
        ) : null}
      </View>

      <View style={styles.fieldBlock}>
        <Text style={styles.fieldLabel}>Bearer Token pessoal (mantenha em segredo)</Text>
        <Text style={styles.monoBox} selectable>
          {showToken ? status.token : status.tokenPreview}
        </Text>
        <View style={styles.rowButtons}>
          <Button variant="secondary" size="sm" onPress={handleCopyToken}>
            Copiar Token
          </Button>
          <Button variant="outline" size="sm" onPress={onToggleShowToken}>
            {showToken ? "Ocultar" : "Mostrar"}
          </Button>
          <Button variant="outline" size="sm" disabled={busy} onPress={onRegenerateToken}>
            Regenerar
          </Button>
        </View>
      </View>
    </View>
  );
}

/** Modal for managing the personal Muse Custom Connector and Tailscale Funnel. */
export function MuseConnectorModal({
  visible,
  serverId,
  onClose,
}: {
  visible: boolean;
  serverId: string;
  onClose: () => void;
}) {
  const admin = useMuseConnectorAdmin(serverId, visible);

  const handleCopy = useCallback(
    (label: string, value: string) => {
      void copyToClipboard(value).then(() => {
        admin.setFeedback({ kind: "info", message: `${label} copiado.` });
        return undefined;
      });
    },
    [admin],
  );

  const handleToggleShowToken = useCallback(() => {
    admin.setShowToken((prev) => !prev);
  }, [admin]);

  const handleRefresh = useCallback(() => {
    void admin.refresh();
  }, [admin]);

  return (
    <AdaptiveModalSheet
      header={CONNECTOR_MODAL_HEADER}
      visible={visible}
      onClose={onClose}
      desktopMaxWidth={540}
      snapPoints={CONNECTOR_MODAL_SNAP_POINTS}
      testID="muse-connector-modal"
    >
      <View style={styles.body}>
        <View style={styles.statusRow}>
          <View style={styles.statusTextGroup}>
            <Text style={styles.title}>
              {admin.status?.enabled ? "Conector ativo" : "Conector desativado"}
            </Text>
            <Text style={styles.subtitle}>
              Cada usuário possui token único local. Desative ou regenere o token quando quiser.
            </Text>
          </View>
          <Button
            variant={admin.status?.enabled ? "outline" : "default"}
            size="sm"
            loading={admin.busy || admin.loading}
            disabled={!admin.hasHost || admin.busy}
            onPress={admin.toggleEnabled}
          >
            {admin.status?.enabled ? "Desativar" : "Ativar"}
          </Button>
        </View>

        {admin.status?.enabled ? (
          <>
            <TailscaleSection
              status={admin.status}
              tailscaleStatus={admin.tailscaleStatus}
              needsFunnelEnable={admin.needsFunnelEnable}
              busy={admin.busy}
              onToggleTunnel={admin.toggleTunnel}
              onInstallTailscale={admin.installTailscale}
              onSetupFunnel={admin.setupTailscaleFunnel}
              onRefresh={handleRefresh}
            />

            <ConnectorSecretsSection
              status={admin.status}
              showToken={admin.showToken}
              busy={admin.busy}
              onToggleShowToken={handleToggleShowToken}
              onRegenerateToken={admin.regenerateToken}
              onCopy={handleCopy}
              onSaveCustomUrl={admin.saveCustomUrl}
            />
          </>
        ) : null}

        {admin.feedback ? (
          <Alert
            variant={admin.feedback.kind === "error" ? "error" : "info"}
            title={admin.feedback.kind === "error" ? "Erro" : "Conector Muse"}
            description={admin.feedback.message}
          />
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: {
    padding: theme.spacing[4],
    gap: theme.spacing[4],
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  statusTextGroup: {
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
  section: {
    gap: theme.spacing[3],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  fieldBlock: {
    gap: theme.spacing[2],
  },
  fieldLabel: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  inputWrap: {
    flex: 1,
  },
  input: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface2,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  monoBox: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[2],
  },
  rowButtons: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
}));
