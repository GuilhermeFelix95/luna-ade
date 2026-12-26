// The agent's live list of steps, read from the conversation.
interface Step {
  content: string;
  status: string;
}

// The newest plan among the items; undefined when none of them has one.
export function latestPlan<S extends Step>(
  items: { type: string; entries?: S[] | null }[],
): S[] | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    if (items[i].type === 'plan' && items[i].entries?.length) return items[i].entries!;
  }
  return undefined;
}

export const stepsDone = (steps: Step[]) => steps.filter((s) => s.status === 'completed').length;
