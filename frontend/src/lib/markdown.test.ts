import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkify, markdown, spans, type Block, type Inline } from './markdown.ts';

// A compact form of the tree, to compare.
const flat = (nodes: Inline[]): string =>
  nodes
    .map((n) => {
      if (n.type === 'text') return n.text;
      if (n.type === 'code') return `code(${n.text})`;
      if (n.type === 'link') return `link:${n.url}(${flat(n.children)})`;
      return `${n.type}(${flat(n.children)})`;
    })
    .join('');
const show = (b: Block): string => {
  if (b.type === 'p') return `p[${flat(b.children)}]`;
  if (b.type === 'heading') return `h${b.level}[${flat(b.children)}]`;
  if (b.type === 'code') return `pre[${b.text}]`;
  if (b.type === 'quote') return `quote[${b.blocks.map(show).join()}]`;
  if (b.type === 'list') {
    return `${b.ordered ? 'ol' : 'ul'}[${b.items.map((i) => i.map(show).join()).join('|')}]`;
  }
  if (b.type === 'table') {
    return `table[${[b.head, ...b.rows].map((r) => r.map(flat).join(',')).join(';')}]`;
  }
  return 'hr';
};
const read = (text: string) => markdown(text).map(show).join(' ');

test('formats the marks instead of showing them', () => {
  assert.equal(
    read('**Aqui está o texto em negrito!**'),
    'p[strong(Aqui está o texto em negrito!)]',
  );
  assert.equal(
    flat(spans('*a* ~~b~~ `**c**` __d__ *e **f** g*')),
    'em(a) del(b) code(**c**) strong(d) em(e strong(f) g)',
  );
});

test('leaves alone what is not a mark', () => {
  for (const text of [
    'ainda ** aberto',
    'o nome_do_campo_aqui',
    '2 * 3 * 4',
    '<script>x</script>',
  ]) {
    assert.equal(flat(spans(text)), text);
    assert.equal(spans(text).length, 1);
  }
});

test('only makes web links, and loads no image', () => {
  assert.equal(
    flat(spans('[doc](https://a.test/x) veja https://b.test.')),
    'link:https://a.test/x(doc) veja link:https://b.test(https://b.test).',
  );
  for (const text of ['[x](javascript:alert(1))', '[x](file:///etc/passwd)']) {
    assert.equal(flat(spans(text)), text);
  }
  assert.equal(flat(spans('![logo](https://a.test/i.png)')), 'logo');
});

test('reads blocks', () => {
  assert.equal(
    read('## Título\ntexto:\n- um\n  - dois\n\n- três\n\n1. a\n2. b'),
    'h2[Título] p[texto:] ul[p[um],ul[p[dois]]|p[três]] ol[p[a]|p[b]]',
  );
  assert.equal(
    read('> nota\n\n---\n| a | b |\n|---|:-:|\n| 1 | `2` |'),
    'quote[p[nota]] hr table[a,b;1,code(2)]',
  );
  // A fence still being written is already a block.
  assert.equal(read('```go\nx := **1**'), 'pre[x := **1**]');
  const fenced = markdown('```typescript title\nconst x = 1;\n```')[0];
  assert.equal(fenced.type === 'code' ? fenced.lang : undefined, 'typescript');
  assert.equal(read('linha 1\nlinha 2'), 'p[linha 1\nlinha 2]');
});

test('does not exhaust the stack on deep nesting', () => {
  assert.ok(read('>'.repeat(20000) + ' x'));
});

test('makes every web address in the chat clickable', () => {
  assert.equal(
    flat(spans('abra `http://localhost:3000/x` e rode `curl http://a.test`')),
    'abra link:http://localhost:3000/x(code(http://localhost:3000/x)) e rode code(curl http://a.test)',
  );
  assert.equal(
    flat(linkify('veja **isso** em http://a.test/p?q=1.')),
    'veja **isso** em link:http://a.test/p?q=1(http://a.test/p?q=1).',
  );
});
