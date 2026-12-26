import { markdown, splitStableMarkdown } from '../frontend/src/lib/markdown.ts';
import { parseVisual } from '../frontend/src/lib/visuals.ts';
import { turnActivity } from '../frontend/src/lib/activity.ts';
import { answerFooters } from '../frontend/src/lib/turns.ts';

const bench = (name, fn) => {
  let runs = 0;
  const start = performance.now();
  do {
    fn();
    runs++;
  } while (performance.now() - start < 400);
  console.log(name.padEnd(52), ((performance.now() - start) / runs).toFixed(3), 'ms');
};

const para =
  'O serviço `Sessions` chama **consume** e grava em internal/services/conversation.go, veja https://exemplo.dev/a e a função do_algo_aqui. ';

for (const kb of [2, 10, 40]) {
  const input = para.repeat(((kb * 1024) / para.length) | 0);
  bench(`paragraph ${kb}KB`, () => markdown(input, false));
}

for (const kb of [1, 2, 4]) {
  const input = '**a '.repeat(kb * 256);
  bench(`unclosed "**a " ${kb}KB`, () => markdown(input, false));
}

const doc = Array.from(
  { length: 60 },
  (_, i) => `## Seção ${i}\n\n${para.repeat(3)}\n\n- item um\n- item dois\n\n`,
).join('');

bench(`split doc ${(doc.length / 1024) | 0}KB`, () => splitStableMarkdown(doc));

function benchStream(txt, label) {
  let head = '';
  const start = performance.now();
  let ticks = 0;
  let bytes = 0;
  for (let i = 0; i < txt.length; i += 60) {
    const partial = txt.slice(0, i + 60);
    bytes += partial.length;
    ticks++;
    const [stable, tail] = splitStableMarkdown(partial);
    if (stable !== head) {
      head = stable;
      markdown(stable, true);
    }
    if (tail) markdown(tail, false);
  }
  const dur = performance.now() - start;
  console.log(
    label.padEnd(52),
    `${dur.toFixed(0)}ms total, ${(dur / ticks).toFixed(2)}ms/tick, ${ticks} ticks, ${(bytes / 1048576).toFixed(1)}MB for ${(txt.length / 1024).toFixed(0)}KB`,
  );
}

benchStream(doc, 'stream doc');
benchStream(
  Array.from({ length: 150 }, (_, i) => `- item ${i} ${para}`).join('\n'),
  'stream long list',
);

const vis =
  '```luna-visual\n' +
  JSON.stringify({
    title: 'x',
    screens: [{ name: 'a', width: 390, height: 800, html: '<div>' + 'x'.repeat(60000) }],
  }) +
  '\n```';
bench('parseVisual 5x60KB', () => {
  for (let i = 0; i < 5; i++) parseVisual(vis, i);
});

const items = Array.from({ length: 1000 }, (_, i) => ({
  seq: i,
  rev: 1,
  type: i % 20 ? 'tool' : 'user',
  text: 'x',
}));
bench('turnActivity+footers 1000 items', () => {
  turnActivity(items, true);
  answerFooters(items, true);
});
