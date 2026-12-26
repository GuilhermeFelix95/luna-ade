import type { Version } from './visuals.ts';
import { showPanel } from './state.svelte.ts';
type Board = {
  versions: Version[];
  active?: number;
  picture?: string;
  local?: string;
  opened?: number;
  selection?: string;
  approve?: (version: Version) => Promise<void>;
};
export const boards = $state<Record<string, Board>>({});
export function openVisual(id: string, seq?: number, picture?: string, local?: string) {
  const board = boards[id];
  if (board) {
    board.local = local;
    board.picture = picture;
    board.opened = (board.opened ?? 0) + 1;
    if (seq !== undefined) board.active = seq;
    showPanel('visuals');
  }
}
