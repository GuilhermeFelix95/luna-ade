import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsInput, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { isMuseApiKeyConfigured, museApiKeyPatch, museApiKeyRemovalPatch } from "./muse-api-key";

const ignoreText = () => {};

/**
 * Lets the Muse provider authenticate with `META_API_KEY` instead of `muse login`. The key is
 * written to the provider's `env` and never read back into the screen.
 */
export function MuseApiKeySection({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { config, patchConfig } = useDaemonConfig(serverId);
  const input = useRef<EditingTextInputHandle>(null);
  const [replacing, setReplacing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const configured = isMuseApiKeyConfigured(config);
  const editing = !configured || replacing;

  const write = useCallback(
    async (patch: Parameters<typeof patchConfig>[0], onDone: () => void) => {
      setSaving(true);
      setError(null);
      try {
        await patchConfig(patch);
        onDone();
      } catch (failure) {
        setError(
          failure instanceof Error ? failure.message : t("settings.providers.apiKey.saveFailed"),
        );
      } finally {
        setSaving(false);
      }
    },
    [patchConfig, t],
  );
  const save = useCallback(() => {
    const key = input.current?.getText().trim() ?? "";
    if (!key) {
      setError(t("settings.providers.apiKey.empty"));
      return;
    }
    void write(museApiKeyPatch(key), () => {
      input.current?.replaceText("");
      setReplacing(false);
    });
  }, [t, write]);
  const remove = useCallback(() => {
    void write(museApiKeyRemovalPatch(), () => setReplacing(false));
  }, [write]);
  const startReplacing = useCallback(() => setReplacing(true), []);
  const cancelReplacing = useCallback(() => {
    setReplacing(false);
    setError(null);
  }, []);

  return (
    <SettingsSection title={t("settings.providers.apiKey.title")} testID="muse-api-key">
      <SettingsCard>
        {editing ? (
          <SettingsInput
            ref={input}
            label={t("settings.providers.apiKey.rowTitle")}
            hint={t("settings.providers.apiKey.hint")}
            placeholder={t("settings.providers.apiKey.placeholder")}
            onChangeText={ignoreText}
            secureTextEntry
            disabled={saving}
            error={error ?? undefined}
          />
        ) : (
          <SettingsRow
            label={t("settings.providers.apiKey.configured")}
            hint={t("settings.providers.apiKey.configuredHint")}
            error={error ?? undefined}
          />
        )}
        <View style={styles.buttons}>
          {editing ? (
            <>
              {replacing ? (
                <Button variant="outline" onPress={cancelReplacing} disabled={saving}>
                  {t("settings.providers.apiKey.cancel")}
                </Button>
              ) : null}
              <Button variant="outline" onPress={save} loading={saving} testID="muse-api-key-save">
                {t("settings.providers.apiKey.save")}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onPress={startReplacing} disabled={saving}>
                {t("settings.providers.apiKey.replace")}
              </Button>
              <Button
                variant="outline"
                onPress={remove}
                loading={saving}
                testID="muse-api-key-remove"
              >
                {t("settings.providers.apiKey.remove")}
              </Button>
            </>
          )}
        </View>
      </SettingsCard>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  buttons: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
    padding: theme.spacing[3],
  },
}));
