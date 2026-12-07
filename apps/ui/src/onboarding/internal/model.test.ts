import { describe, expect, it } from "vitest";
import {
  createOnboardingModel,
  type OnboardingCompletionStorage,
  type OnboardingSetupHost,
} from "./model";

class MemoryCompletionStorage implements OnboardingCompletionStorage {
  completed: boolean;

  constructor(completed = false) {
    this.completed = completed;
  }

  async isCompleted(): Promise<boolean> {
    return this.completed;
  }

  async markCompleted(): Promise<void> {
    this.completed = true;
  }
}

const HOST: OnboardingSetupHost = {
  serverId: "local",
  isConnected: true,
  hasHydratedWorkspaces: true,
};

async function createReadyModel(storage = new MemoryCompletionStorage()) {
  const model = createOnboardingModel({ storage });
  await model.ready;
  return model;
}

describe("onboarding model", () => {
  it("opens only the provider step regardless of existing workspaces", async () => {
    const model = await createReadyModel();

    model.applySetupHost(HOST);

    expect(model.getState()).toMatchObject({
      status: "open",
      serverId: "local",
      steps: ["providers"],
      stepIndex: 0,
    });
  });

  it("waits for a connected host with hydrated workspaces", async () => {
    const model = await createReadyModel();

    model.applySetupHost(null);
    model.applySetupHost({ ...HOST, isConnected: false });
    model.applySetupHost({ ...HOST, hasHydratedWorkspaces: false });
    expect(model.getState()).toEqual({ status: "deciding" });

    model.applySetupHost(HOST);
    expect(model.getState().status).toBe("open");
  });

  it("stays hidden once setup was completed on this client", async () => {
    const model = await createReadyModel(new MemoryCompletionStorage(true));

    model.applySetupHost(HOST);

    expect(model.getState()).toEqual({ status: "hidden" });
  });

  it("reopens on the provider step for an existing user", async () => {
    const model = await createReadyModel(new MemoryCompletionStorage(true));

    model.reopen("local");

    expect(model.getState()).toMatchObject({ status: "open", steps: ["providers"], stepIndex: 0 });
  });

  it("records completion when the user skips setup", async () => {
    const storage = new MemoryCompletionStorage();
    const model = await createReadyModel(storage);
    model.applySetupHost(HOST);

    await model.complete();

    expect(model.getState()).toEqual({ status: "hidden" });
    expect(storage.completed).toBe(true);
  });
});
