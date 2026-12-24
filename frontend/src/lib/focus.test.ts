import assert from 'node:assert/strict';
import test from 'node:test';

import { dropPointerFocus } from './focus.ts';

test('a dialog closed with the mouse leaves no button marked; with the keyboard it does', () => {
  let blurred = 0;
  const page = Object.assign(new EventTarget(), {
    activeElement: { blur: () => blurred++ },
  });
  dropPointerFocus(page);
  const close = () => page.dispatchEvent(new Event('close'));

  page.dispatchEvent(new Event('pointerdown'));
  close();
  assert.equal(blurred, 1);

  page.dispatchEvent(new Event('keydown'));
  close();
  assert.equal(blurred, 1);
});
