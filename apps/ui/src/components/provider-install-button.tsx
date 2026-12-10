import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { ProviderInstallation } from "@getluna/protocol/messages";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/utils/confirm-dialog";
import { openExternalUrl } from "@/utils/open-external-url";

/**
 * Install for a provider that is not installed. Luna runs the vendor's installer after the user
 * has read the exact command and where it comes from; without that, it opens the install guide.
 */
export function ProviderInstallButton({
  installer,
  installUrl,
  startInstall,
  installing,
}: {
  installer: ProviderInstallation["install"];
  installUrl: string | undefined;
  startInstall: (() => void) | undefined;
  installing: boolean;
}) {
  const { t } = useTranslation();
  const handlePress = useCallback(async () => {
    if (installer && startInstall) {
      const confirmed = await confirmDialog({
        title: t("settings.providers.installation.installConfirmTitle"),
        message: t("settings.providers.installation.installConfirmMessage", {
          command: installer.command,
          host: installer.host,
        }),
        confirmLabel: t("settings.providers.installation.install"),
        cancelLabel: t("common.actions.cancel"),
      });
      if (confirmed) startInstall();
      return;
    }
    if (installUrl) void openExternalUrl(installUrl);
  }, [installUrl, installer, startInstall, t]);
  if (!installUrl && !installer) return null;
  return (
    <Button
      variant="outline"
      onPress={handlePress}
      loading={installing}
      testID="provider-install-start"
    >
      {installing
        ? t("settings.providers.installation.installing")
        : t("settings.providers.installation.install")}
    </Button>
  );
}
