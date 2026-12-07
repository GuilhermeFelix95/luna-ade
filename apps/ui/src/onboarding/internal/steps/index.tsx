import type { OnboardingStepId } from "../model";
import { ProvidersStep } from "./providers-step";

export function OnboardingStepContent({
  step,
  serverId,
}: {
  step: OnboardingStepId;
  serverId: string;
}) {
  switch (step) {
    case "providers":
      return <ProvidersStep serverId={serverId} />;
  }
}
