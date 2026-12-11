import type { StreamItem, TodoEntry } from "@/types/stream";
import { isTurnBoundary } from "./turn-membership";

/** Extract only explicit Markdown checklists outside fenced code and quoted examples. */
export function inferTasks(text: string): TodoEntry[] {
  const tasks: TodoEntry[] = [];
  const actions: TodoEntry[] = [];
  let fence: { marker: string; length: number } | undefined;
  let inPlan = false;
  for (const line of text.split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (!fence) fence = { marker: marker[0], length: marker.length };
      else if (marker[0] === fence.marker && marker.length >= fence.length) fence = undefined;
      continue;
    }
    if (fence) continue;
    const action = /^\s*(?:vou|irei|i will|i'll)\s+([^.!?\n]{5,})[.]\s*$/i.exec(line);
    if (action) actions.push({ text: action[1], completed: false, status: "pending" });
    if (/^\s*(?:#{1,6}\s*)?.*\b(?:etapas|passos|steps|tasks|plano|plan)\b[^\n]*:\s*$/i.test(line)) {
      inPlan = true;
      continue;
    }
    const match = /^ {0,3}(?:[-+*]|\d+[.)])\s+\[([ xX])\]\s+(.+?)\s*$/.exec(line);
    if (match) {
      const completed = match[1].toLowerCase() === "x";
      tasks.push({ text: match[2], completed, status: completed ? "completed" : "pending" });
      continue;
    }
    const numbered = inPlan ? /^ {0,3}\d+[.)]\s+(.+?)\s*$/.exec(line) : null;
    if (numbered) tasks.push({ text: numbered[1], completed: false, status: "pending" });
    else if (line.trim()) inPlan = false;
  }
  return tasks.length ? tasks : actions;
}

function markExplicitCompletions(tasks: TodoEntry[], text: string): void {
  const completed = new Set(
    text.split(/\r?\n/).flatMap((line) => {
      const match = /^\s*(?:conclu[ií]d[oa]|feito|completed|done)\s*:\s*(.+?)\s*$/i.exec(line);
      return match ? [match[1].replace(/[.!]$/, "").trim().toLocaleLowerCase()] : [];
    }),
  );
  for (const task of tasks) {
    if (completed.has(task.text.replace(/[.!]$/, "").trim().toLocaleLowerCase())) {
      task.completed = true;
      task.status = "completed";
    }
  }
}

/** Display one inferred list per turn unless the provider supplied a structured list. */
export function projectInferredTasks(rows: readonly StreamItem[]): Map<string, TodoEntry[]> {
  const result = new Map<string, TodoEntry[]>();
  let previous: StreamItem | null = null;
  let candidate: { id: string; tasks: TodoEntry[] } | undefined;
  let structured = false;
  const flush = () => {
    if (candidate && !structured) result.set(candidate.id, candidate.tasks);
    candidate = undefined;
    structured = false;
  };
  for (const item of rows) {
    if (isTurnBoundary(previous, item)) flush();
    if (item.kind === "todo_list") structured = true;
    if (item.kind === "assistant_message") {
      const tasks = inferTasks(item.text);
      if (tasks.length) candidate = { id: candidate?.id ?? item.id, tasks };
      else if (candidate) {
        markExplicitCompletions(candidate.tasks, item.text);
      }
    }
    previous = item;
  }
  flush();
  return result;
}
