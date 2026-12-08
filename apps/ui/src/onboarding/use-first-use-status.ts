import { useEffect, useState } from "react";
import { asyncStorageOnboardingCompletion } from "./internal/completion-storage";

export type FirstUseOnboardingStatus = "loading" | "pending" | "completed";

/**
 * Whether this client has finished or skipped the first-use chat. Shares the record the setup
 * modal keeps, so a client that already finished setup is not asked again. An unreadable record
 * counts as completed, so a stored-data fault cannot trap a user in onboarding.
 */
export function useFirstUseOnboardingStatus(): FirstUseOnboardingStatus {
  const [status, setStatus] = useState<FirstUseOnboardingStatus>("loading");
  useEffect(() => {
    let active = true;
    async function readRecord() {
      try {
        const completed = await asyncStorageOnboardingCompletion.isCompleted();
        if (active) setStatus(completed ? "completed" : "pending");
      } catch {
        if (active) setStatus("completed");
      }
    }
    void readRecord();
    return () => {
      active = false;
    };
  }, []);
  return status;
}

export function markFirstUseOnboardingCompleted(): Promise<void> {
  return asyncStorageOnboardingCompletion.markCompleted();
}
