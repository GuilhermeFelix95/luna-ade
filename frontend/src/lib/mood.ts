// What the panther shows of the conversation.
export type Mood = 'idle' | 'think' | 'work' | 'wait' | 'done' | 'error';

export function moodOf(status: string, items: readonly { type: string }[]): Mood {
  const last = items.at(-1)?.type;
  if (status === 'waiting_approval') return 'wait';
  if (status === 'starting') return 'think';
  if (status === 'running') {
    // Nothing of its answer to show yet.
    return !last || last === 'user' || last === 'thought' ? 'think' : 'work';
  }
  return status === 'error' || last === 'error' ? 'error' : 'idle';
}
