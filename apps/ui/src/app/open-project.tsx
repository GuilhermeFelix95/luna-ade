import { useCallback } from "react";
import { useRouter } from "expo-router";
import { AddProjectFlow } from "@/add-project-flow";
import { HostRouteBootstrapBoundary } from "@/components/host-route-bootstrap-boundary";
import { getIsElectron } from "@/constants/platform";
import { OpenProjectScreen } from "@/screens/open-project-screen";
import { useAddProjectFlowStore } from "@/stores/add-project-flow-store";

const DEFAULT_REQUEST = { id: 0 };

function DesktopProjectsPage() {
  const router = useRouter();
  const request = useAddProjectFlowStore((state) => state.request);
  const close = useAddProjectFlowStore((state) => state.close);
  const cancel = useCallback(() => {
    close();
    router.back();
  }, [close, router]);

  return (
    <AddProjectFlow
      key={request?.id ?? DEFAULT_REQUEST.id}
      request={request ?? DEFAULT_REQUEST}
      onClose={close}
      onCancel={request && router.canGoBack() ? cancel : undefined}
      page
    />
  );
}

export default function OpenProjectRoute() {
  return (
    <HostRouteBootstrapBoundary>
      {getIsElectron() ? <DesktopProjectsPage /> : <OpenProjectScreen />}
    </HostRouteBootstrapBoundary>
  );
}
