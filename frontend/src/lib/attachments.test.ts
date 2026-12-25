import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addFiles, giveBack, marked, parts } from './attachments.ts';

const picture = { id: 'a1', name: 'p.png', image: true };
const log = { id: 'a2', name: 'x.log' };

test('marks files where the caret is with spaces and keeps the order', () => {
  const one = addFiles('antes depois', [], 6, [picture]);
  assert.equal(one.text, 'antes [img1] depois');
  const two = addFiles(one.text, one.files, one.text.length, [log, picture]);
  assert.equal(two.text, 'antes [img1] depois [arq1] [img2] ');
  assert.deepEqual(
    parts(two.text, two.files).map((p) => ('text' in p ? p.text : p.file.mark)),
    ['antes ', 'img1', ' depois ', 'arq1', 'img2'],
  );
  assert.equal(marked('só [arq1]', two.files).length, 1);
});

test('refuses the eleventh and never repeats a mark handed back', () => {
  const many = addFiles('', [], 0, Array(11).fill(picture));
  assert.equal(many.files.length, 10);
  assert.equal(many.refused.length, 1);
  const back = giveBack(
    'a [img1]',
    [{ ...picture, mark: 'img1' }],
    [
      {
        text: 'b [img2] c [img1]',
        files: [
          { ...picture, mark: 'img1' },
          { ...picture, mark: 'img2' },
        ],
      },
    ],
  );
  assert.equal(back.text, 'a [img1]\n\nb [img3] c [img2]');
});
