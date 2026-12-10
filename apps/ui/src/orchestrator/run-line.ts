import type { OrchestratorRoleRuntimeState } from "./runtime-store";

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** The one line the orchestrator's chat shows while it runs, from its workers' real states. */
export function describeRunLine(states: Record<string, OrchestratorRoleRuntimeState>): string {
  const all = Object.values(states);
  const started = all.filter((state) => state.status !== "idle");
  const working = started.filter(
    (state) => state.status === "working" || state.status === "returning",
  );
  const failed = started.filter((state) => state.status === "failed");
  const done = started.filter((state) => state.status === "done");

  if (started.length === 0) return "Planejando";
  if (failed.length > 0) {
    const failedText = `${plural(failed.length, "worker falhou", "workers falharam")}`;
    return working.length > 0
      ? `${failedText} · ${plural(working.length, "ativo", "ativos")}`
      : failedText;
  }
  if (working.length > 0) {
    return `Delegando · ${working.length} de ${plural(started.length, "worker", "workers")}`;
  }
  return `Verificando · ${plural(done.length, "worker concluído", "workers concluídos")}`;
}
