// What the agent thought and did is not a block of the thread: it is a line by
// the panther while the turn runs, and a link under the answer afterwards.
export function turnActivity<T extends { seq: number; type: string }>(items: T[], busy: boolean) {
  const done = new Map<number, { steps: T[]; end: number }>(); // by the item it hangs from
  let live: T[] = [];
  let request: number | undefined;
  let turn: T[] = [];

  function close(running: boolean) {
    const steps = turn.filter(isStep);
    if (running) live = steps;
    else if (turn.length) {
      const anchor = turn.findLast((i) => !isStep(i) && i.type !== 'plan')?.seq ?? request;
      if (anchor !== undefined) done.set(anchor, { steps, end: turn.at(-1)!.seq });
    }
    turn = [];
  }

  for (const item of items) {
    if (item.type !== 'user') turn.push(item);
    else {
      close(false);
      request = item.seq;
    }
  }
  close(busy);
  return { done, live };
}

export const isStep = (item: { type: string }) => item.type === 'thought' || item.type === 'tool';
