import assert from 'node:assert/strict';
import test from 'node:test';
import { createAutosize } from './autosize.ts';

test('autosize avoids height=auto reset while typing forward and caps at maxHeight', () => {
  const resize = createAutosize(160);
  const writes: string[] = [];
  let currentScrollHeight = 44;
  const field = {
    style: {
      set height(value: string) {
        writes.push(value);
      },
      get height() {
        return writes.at(-1) ?? '';
      },
    },
    get scrollHeight() {
      return currentScrollHeight;
    },
  };

  resize(field, 'a');
  assert.deepEqual(writes, ['auto', '44px']);
  writes.length = 0;

  // Typing more on the same line should not reset height to 'auto' or rewrite style.
  resize(field, 'ab');
  resize(field, 'abc');
  assert.deepEqual(writes, []);

  // Growing to a new line updates height without resetting to 'auto'.
  currentScrollHeight = 80;
  resize(field, 'abc\ndef');
  assert.deepEqual(writes, ['80px']);
  writes.length = 0;

  // Deleting text allows shrinking via 'auto'.
  currentScrollHeight = 44;
  resize(field, 'abc');
  assert.deepEqual(writes, ['auto', '44px']);
  writes.length = 0;

  // Clearing resets height once.
  resize(field, '');
  resize(field, '');
  assert.deepEqual(writes, ['']);
});
test('deleting on the minimum line avoids layout writes', () => {
  let writes = 0;
  const field = {
    style: {
      set height(_value: string) {
        writes++;
      },
      get height() {
        return '44px';
      },
    },
    scrollHeight: 44,
  };
  const resize = createAutosize(160, 44);
  resize(field, 'abcd');
  writes = 0;
  resize(field, 'abc');
  resize(field, 'ab');
  assert.equal(writes, 0, 'redundant height changes');
});
