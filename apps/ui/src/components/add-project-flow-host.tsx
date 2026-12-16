import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "expo-router";
import { AddProjectFlow } from "@/add-project-flow";
import { getIsElectron } from "@/constants/platform";
import { useAddProjectFlowStore } from "@/stores/add-project-flow-store";
import { buildOpenProjectRoute } from "@/utils/host-routes";

export function AddProjectFlowHost() {
  const request = useAddProjectFlowStore((state) => state.request);
  const close = useAddProjectFlowStore((state) => state.close);
  const pathname = usePathname();
  const router = useRouter();
  const handledRequestId = useRef<number | null>(null);
  const desktop = getIsElectron();

  useEffect(() => {
    if (!desktop || !request || handledRequestId.current === request.id) return;
    handledRequestId.current = request.id;
    if (pathname !== "/open-project") router.push(buildOpenProjectRoute());
  }, [desktop, pathname, request, router]);

  if (desktop || !request) return null;

  return <AddProjectFlow key={request.id} request={request} onClose={close} />;
}
