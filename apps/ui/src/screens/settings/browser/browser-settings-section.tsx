import { useMutation } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Trash2, Upload } from "lucide-react-native";
import type { MutableDaemonConfigPatch } from "@getluna/protocol/messages";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/contexts/toast-context";
import { BrowserDataSection } from "@/desktop/browser/settings/browser-data-section";
import { getDesktopHost, isElectronRuntime } from "@/desktop/host";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { createAgentToolGroupPatch, resolveAgentToolsState } from "../agent-tools-config";

function BrowserAgentAutomationCard({ serverId }: { serverId: string }): ReactElement {
  const { i18n } = useTranslation();
  const isPt = i18n.language.toLowerCase().startsWith("pt");
  const isConnected = useHostRuntimeIsConnected(serverId);
  const supportsToolsConfig = useHostFeature(serverId, "daemonToolsConfig");
  const { config, patchConfig, isLoading } = useDaemonConfig(serverId);
  const state = useMemo(
    () => resolveAgentToolsState({ config, supportsToolsConfig }),
    [config, supportsToolsConfig],
  );
  const browserEnabled = state.enabled && state.groups.browser;

  const patchMutation = useMutation({
    mutationFn: (patch: MutableDaemonConfigPatch) => patchConfig(patch),
  });

  const handleToggleBrowserTools = useCallback(
    (next: boolean) => {
      if (!isConnected || isLoading) return;
      const patch = createAgentToolGroupPatch({
        group: "browser",
        enabled: next,
        supportsToolsConfig,
      });
      if (!patch) return;
      patchMutation.mutate(patch);
    },
    [isConnected, isLoading, patchMutation, supportsToolsConfig],
  );

  return (
    <SettingsCard>
      <SettingsRow
        label={
          isPt
            ? "Usar navegador interno da Luna por padrão"
            : "Use Luna's embedded browser by default"
        }
        hint={
          isPt
            ? "Permite que agentes controlem o navegador embutido com cursor virtual próprio da Luna (sem roubar seu mouse físico). Se desativado, você ainda pode usar /luna-browser."
            : "Allows agents to control Luna's embedded browser with Luna's own virtual mouse cursor (without taking your physical pointer). When disabled, you can still invoke /luna-browser."
        }
      >
        <Switch
          value={browserEnabled}
          onValueChange={handleToggleBrowserTools}
          disabled={!isConnected || isLoading || patchMutation.isPending}
          testID="settings-browser-tools-toggle"
        />
      </SettingsRow>
    </SettingsCard>
  );
}

function getBrowserSettingsCopy(isPt: boolean) {
  return isPt
    ? {
        automationTitle: "Automação do Navegador",
        connectHost: "Conecte-se a um host Luna para configurar a automação do navegador.",
        dataTitle: "Favoritos, Senhas e Histórico",
        bookmarksTitle: "Favoritos",
        bookmarksSubtitle: (n: number) => `${n} salvo(s) — importe HTML do Chrome, Edge ou Brave`,
        importHtml: "Importar HTML",
        passwordsTitle: "Senhas salvas",
        passwordsSubtitle: (n: number) =>
          `${n} credencial(is) criptografadas (safeStorage) — nunca acessíveis para agentes`,
        importCsv: "Importar CSV",
        historyTitle: "Histórico de navegação",
        historySubtitle: (n: number) => `${n} visita(s) registrada(s)`,
        clear: "Limpar",
        importedBookmarks: (n: number) => `${n} favorito(s) importado(s)`,
        importedPasswords: (n: number) => `${n} senha(s) importada(s)`,
        historyCleared: "Histórico limpo",
      }
    : {
        automationTitle: "Browser Automation",
        connectHost: "Connect to a Luna host to configure browser automation.",
        dataTitle: "Bookmarks, Passwords & History",
        bookmarksTitle: "Bookmarks",
        bookmarksSubtitle: (n: number) => `${n} saved — import HTML from Chrome, Edge, or Brave`,
        importHtml: "Import HTML",
        passwordsTitle: "Saved passwords",
        passwordsSubtitle: (n: number) =>
          `${n} credential(s) encrypted via OS safeStorage — never exposed to agents`,
        importCsv: "Import CSV",
        historyTitle: "Browsing history",
        historySubtitle: (n: number) => `${n} recorded visit(s)`,
        clear: "Clear",
        importedBookmarks: (n: number) => `Imported ${n} bookmark(s)`,
        importedPasswords: (n: number) => `Imported ${n} password(s)`,
        historyCleared: "History cleared",
      };
}

export function BrowserSettingsSection(): ReactElement {
  const { i18n } = useTranslation();
  const copy = getBrowserSettingsCopy(i18n.language.toLowerCase().startsWith("pt"));
  const toast = useToast();
  const hosts = useHosts();
  const localServerId = useLocalDaemonServerId();
  const activeServerId = localServerId ?? hosts[0]?.serverId ?? null;
  const isDesktop = isElectronRuntime();

  const [counts, setCounts] = useState({ bookmarks: 0, passwords: 0, history: 0 });

  const reloadCounts = useCallback(async () => {
    const bridge = getDesktopHost()?.browser;
    if (!bridge) return;
    const [bms, pws, hist] = await Promise.all([
      bridge.listBookmarks?.() ?? [],
      bridge.listPasswords?.() ?? [],
      bridge.listHistory?.() ?? [],
    ]);
    setCounts({ bookmarks: bms.length, passwords: pws.length, history: hist.length });
  }, []);

  useEffect(() => {
    if (isDesktop) {
      void reloadCounts();
    }
  }, [isDesktop, reloadCounts]);

  const handleImportBookmarks = useCallback(() => {
    void (async () => {
      const bridge = getDesktopHost()?.browser;
      if (!bridge?.pickImportFile || !bridge.importBookmarksHtml) return;
      const picked = await bridge.pickImportFile("bookmarks");
      if (!picked) return;
      const res = await bridge.importBookmarksHtml(picked.content);
      toast.show(copy.importedBookmarks(res.imported), { variant: "success" });
      await reloadCounts();
    })();
  }, [copy, reloadCounts, toast]);

  const handleImportPasswords = useCallback(() => {
    void (async () => {
      const bridge = getDesktopHost()?.browser;
      if (!bridge?.pickImportFile || !bridge.importPasswordsCsv) return;
      const picked = await bridge.pickImportFile("passwords");
      if (!picked) return;
      const res = await bridge.importPasswordsCsv(picked.content);
      toast.show(copy.importedPasswords(res.imported), { variant: "success" });
      await reloadCounts();
    })();
  }, [copy, reloadCounts, toast]);

  const handleClearHistory = useCallback(() => {
    void (async () => {
      await getDesktopHost()?.browser?.clearHistory?.();
      toast.show(copy.historyCleared, { variant: "success" });
      await reloadCounts();
    })();
  }, [copy, reloadCounts, toast]);

  return (
    <>
      <SettingsSection title={copy.automationTitle}>
        {activeServerId ? (
          <BrowserAgentAutomationCard serverId={activeServerId} />
        ) : (
          <Text style={styles.mutedNote}>{copy.connectHost}</Text>
        )}
      </SettingsSection>

      {isDesktop ? (
        <SettingsSection title={copy.dataTitle}>
          <SettingsCard>
            <SettingsRow
              label={copy.bookmarksTitle}
              hint={copy.bookmarksSubtitle(counts.bookmarks)}
            >
              <Button variant="outline" size="sm" leftIcon={Upload} onPress={handleImportBookmarks}>
                {copy.importHtml}
              </Button>
            </SettingsRow>
            <SettingsRow
              label={copy.passwordsTitle}
              hint={copy.passwordsSubtitle(counts.passwords)}
            >
              <Button variant="outline" size="sm" leftIcon={Upload} onPress={handleImportPasswords}>
                {copy.importCsv}
              </Button>
            </SettingsRow>
            <SettingsRow label={copy.historyTitle} hint={copy.historySubtitle(counts.history)}>
              <Button variant="secondary" size="sm" leftIcon={Trash2} onPress={handleClearHistory}>
                {copy.clear}
              </Button>
            </SettingsRow>
          </SettingsCard>
        </SettingsSection>
      ) : null}

      {isDesktop ? (
        <View style={styles.dataSectionWrap}>
          <BrowserDataSection />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  mutedNote: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  dataSectionWrap: {
    marginTop: theme.spacing[2],
  },
}));
