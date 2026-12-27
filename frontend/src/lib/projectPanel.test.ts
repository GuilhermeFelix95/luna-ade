import { test } from 'node:test';
import assert from 'node:assert/strict';
import { switchPanel, type PanelState } from './projectPanel.ts';

test('o painel direito aberto num projeto não abre no outro', () => {
  const saved: Record<string, PanelState> = {};
  const visuals = { collapsed: false, tab: 'visuals' };
  const other = switchPanel(saved, 'a', 'b', visuals);
  assert.equal(other.collapsed, true);
  assert.deepEqual(switchPanel(saved, 'b', 'a', other), visuals);
});
