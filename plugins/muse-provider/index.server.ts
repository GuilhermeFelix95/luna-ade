import type { PluginServerContext } from "@getluna/plugin/server";
import { readMuseAccountStatus, runMuseLogin, runMuseLogout } from "./server/auth.js";
import { createMuseProvider } from "./server/provider.js";
import { Usage } from "./server/usage.js";
import { museAccountStatusRpc, museLoginRpc, museLogoutRpc } from "./shared/contracts.js";

export default function contribute(
  server: Pick<PluginServerContext, "registerProvider" | "registerUsageSource"> &
    Partial<Pick<PluginServerContext, "handle">>,
) {
  const usage = new Usage();
  server.registerUsageSource(usage.registration());
  server.registerProvider(createMuseProvider(usage));
  server.handle?.(museAccountStatusRpc, () => readMuseAccountStatus(usage.latestLaunch()));
  server.handle?.(museLoginRpc, () => runMuseLogin(usage.latestLaunch()));
  server.handle?.(museLogoutRpc, () => runMuseLogout(usage.latestLaunch()));
  return () => {};
}
