import { describe, expect, it } from "vitest";
import { inferTasks, projectInferredTasks } from "./inferred-tasks";
import type { StreamItem } from "@/types/stream";

describe("inferTasks", () => {
  it("identifies explicit checklist tasks and their stated completion", () => {
    expect(
      inferTasks("Vou seguir estas etapas:\n- [x] Ler o código\n- [ ] Executar os testes"),
    ).toEqual([
      { text: "Ler o código", completed: true, status: "completed" },
      { text: "Executar os testes", completed: false, status: "pending" },
    ]);
  });

  it("does not infer tasks from prose, code blocks or ordinary lists", () => {
    expect(
      inferTasks("Encontrei dois arquivos:\n- arquivo A\n- arquivo B\n```md\n- [ ] Exemplo\n```"),
    ).toEqual([]);
  });

  it("recognizes a numbered plan introduced explicitly as steps", () => {
    expect(inferTasks("Vou seguir estas etapas:\n1. Ler o código\n2. Executar os testes")).toEqual([
      { text: "Ler o código", completed: false, status: "pending" },
      { text: "Executar os testes", completed: false, status: "pending" },
    ]);
  });

  it("recognizes an explicit future action in ordinary text", () => {
    expect(inferTasks("Vou executar os testes.")).toEqual([
      { text: "executar os testes", completed: false, status: "pending" },
    ]);
  });
});

describe("projectInferredTasks", () => {
  const time = new Date("2026-01-01T00:00:00Z");
  const user = (id: string): StreamItem => ({
    kind: "user_message",
    id,
    timestamp: time,
    text: "Faça",
  });
  const assistant = (id: string, text: string): StreamItem => ({
    kind: "assistant_message",
    id,
    timestamp: time,
    text,
  });
  const structured: StreamItem = {
    kind: "todo_list",
    id: "plan",
    timestamp: time,
    provider: "codex",
    items: [{ text: "Teste", completed: false }],
    activity: { type: "created", count: 1 },
  };

  it("uses the latest inferred list once per turn and suppresses it when a structured plan arrives", () => {
    const first = assistant("a", "- [ ] Ler\n- [ ] Testar");
    const update = assistant("b", "- [x] Ler\n- [ ] Testar");
    expect([...projectInferredTasks([user("u"), first, update]).keys()]).toEqual(["a"]);
    expect(projectInferredTasks([user("u"), first, update, structured]).size).toBe(0);
  });

  it("keeps the previous turn separate from a later structured plan", () => {
    const rows = [user("u"), assistant("a", "- [ ] Ler"), user("v"), structured];
    expect([...projectInferredTasks(rows).keys()]).toEqual(["a"]);
  });

  it("only completes a task when a later message explicitly identifies it as completed", () => {
    const rows = [
      user("u"),
      assistant("a", "- [ ] Ler o código\n- [ ] Testar"),
      assistant("b", "Concluído: Ler o código"),
    ];
    const tasks = projectInferredTasks(rows).get("a");
    expect(tasks?.map((task) => task.status)).toEqual(["completed", "pending"]);
  });
});
