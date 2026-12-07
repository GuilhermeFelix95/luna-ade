import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { TailscaleRow } from "./tailscale-row";

export interface WaysToConnectProps {
  serverId: string;
}

/** Direct network connection options for a desktop host. */
export function WaysToConnect({ serverId }: WaysToConnectProps) {
  const { t } = useTranslation();
  const docsLink = useMemo(
    () => ({
      href: "https://docs.luna.sh/connected-hosts",
      label: t("devices.docs"),
      accessibilityLabel: t("devices.docsAccessibility"),
    }),
    [t],
  );

  return (
    <SettingsSection title={t("devices.waysToConnect")} link={docsLink}>
      <SettingsCard>
        <TailscaleRow serverId={serverId} />
      </SettingsCard>
    </SettingsSection>
  );
}
