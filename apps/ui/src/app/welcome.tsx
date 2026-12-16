import { WelcomeScreen } from "@/components/welcome-screen";
import { useHostRuntimeBootstrapState } from "@/app/_layout";
import { useEarliestOnlineHostServerId } from "@/runtime/use-earliest-online-host";

export default function WelcomeRoute() {
  const { startupBlocker, isWaitingForHost, retry } =
    useHostRuntimeBootstrapState();
  const onlineHost = useEarliestOnlineHostServerId();
  const connection =
    startupBlocker.kind === "managed-daemon-error"
      ? "failed"
      : !onlineHost &&
        (isWaitingForHost || startupBlocker.kind === "managed-daemon-starting")
      ? "waiting"
      : "ready";
  return <WelcomeScreen connection={connection} retryConnection={retry} />;
}
