import { Redirect } from "expo-router";
import { WelcomeScreen } from "@/components/welcome-screen";
import { isElectronRuntime } from "@/desktop/host";
import { buildOpenProjectRoute } from "@/utils/host-routes";

export default function WelcomeRoute() {
  return isElectronRuntime() ? <Redirect href={buildOpenProjectRoute()} /> : <WelcomeScreen />;
}
