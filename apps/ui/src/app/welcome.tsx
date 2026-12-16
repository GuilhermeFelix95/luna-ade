import { Redirect } from "expo-router";
import { useHostRuntimeBootstrapState } from "@/app/_layout";
import { WelcomeScreen } from "@/components/welcome-screen";
import { isElectronRuntime } from "@/desktop/host";
import { useEarliestOnlineHostServerId } from "@/runtime/use-earliest-online-host";
import { buildOpenProjectRoute } from "@/utils/host-routes";

function WelcomeWithConnection() {
  const { startupBlocker, isWaitingForHost, retry } = useHostRuntimeBootstrapState();
  const onlineHost = useEarliestOnlineHostServerId();
  const waiting =
    !onlineHost && (isWaitingForHost || startupBlocker.kind === "managed-daemon-starting");
  let connection: "failed" | "waiting" | "ready" = waiting ? "waiting" : "ready";
  if (startupBlocker.kind === "managed-daemon-error") connection = "failed";
  return <WelcomeScreen connection={connection} retryConnection={retry} />;
}

export default function WelcomeRoute() {
  return isElectronRuntime() ? (
    <Redirect href={buildOpenProjectRoute()} />
  ) : (
    <WelcomeWithConnection />
  );
}
