import { describe, expect, it } from "vitest";
import { describeRunLine } from "./run-line";
import type { OrchestratorRoleRuntimeState } from "./runtime-store";

const state = (status: OrchestratorRoleRuntimeState["status"]): OrchestratorRoleRuntimeState => ({
  status,
  taskText: "",
});

describe("describeRunLine", () => {
  it("says planning before any worker exists", () => {
    expect(describeRunLine({ executor: state("idle"), qa: state("idle") })).toBe("Planejando");
  });

  it("counts the working workers out of the ones started", () => {
    expect(
      describeRunLine({
        executor: state("working"),
        qa: state("done"),
        reviewer: state("working"),
        security: state("idle"),
      }),
    ).toBe("Delegando · 2 de 3 workers");
  });

  it("uses the singular for one worker", () => {
    expect(describeRunLine({ executor: state("working") })).toBe("Delegando · 1 de 1 worker");
  });

  it("says verifying when workers are done and none is working", () => {
    expect(describeRunLine({ executor: state("done"), qa: state("done") })).toBe(
      "Verificando · 2 workers concluídos",
    );
  });

  it("reports failures first", () => {
    expect(describeRunLine({ executor: state("failed"), qa: state("working") })).toBe(
      "1 worker falhou · 1 ativo",
    );
  });
});
