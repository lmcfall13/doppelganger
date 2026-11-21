import { describe, expect, it } from 'vitest';
import { parseCitation, parseInline, parseMessage } from '../../src/workstation/chat/citations';

const FEATURE = 'mobile/src/components/TodoItem.tsx#TodoItem/Pressable[Delete]/onPress';
const HANDLER = "server/src/routes/todoRoutes.ts#todoRoutes.delete('/:id')";
const SERVICE = 'server/src/services/todoService.ts#deleteTodo';
const enc = encodeURIComponent;

describe('citations', () => {
  it('read a feature, nodes and edges from a dg:cite link, with every value encoded', () => {
    const href = `dg:cite?feature=${enc(FEATURE)}&nodes=${enc(HANDLER)},${enc(SERVICE)}&edges=${enc(HANDLER)}>${enc(SERVICE)}`;
    expect(parseCitation(href)).toEqual({ feature: FEATURE, nodes: [HANDLER, SERVICE], edges: [{ from: HANDLER, to: SERVICE }] });
  });

  it('keep commas and arrows inside an ID, because they are encoded', () => {
    const odd = 'server/a.ts#f(a,b)>c';
    expect(parseCitation(`dg:cite?feature=${enc(FEATURE)}&nodes=${enc(odd)}`)?.nodes).toEqual([odd]);
  });

  it('can point inside a scope the agent set, in place of a feature', () => {
    expect(parseCitation(`dg:cite?scope=sc1&nodes=${enc(SERVICE)}`)).toEqual({ scope: 'sc1', nodes: [SERVICE], edges: [] });
    expect(parseCitation(`dg:cite?feature=${enc(FEATURE)}&scope=sc1&nodes=${enc(SERVICE)}`)).toBeNull();
  });

  it('are not citations without a feature, without anything to point at, or with a broken value', () => {
    expect(parseCitation(`dg:cite?nodes=${enc(SERVICE)}`)).toBeNull();
    expect(parseCitation(`dg:cite?feature=${enc(FEATURE)}`)).toBeNull();
    expect(parseCitation(`dg:cite?feature=${enc(FEATURE)}&edges=a>b>c`)).toBeNull();
    expect(parseCitation(`dg:cite?feature=${enc(FEATURE)}&nodes=%E0%A4%A`)).toBeNull();
    expect(parseCitation('https://example.com')).toBeNull();
  });
});

describe('reading a message', () => {
  it('finds citations, links, code and bold inside a sentence', () => {
    const text = `The [ownership check](dg:cite?feature=${enc(FEATURE)}&nodes=${enc(SERVICE)}) runs in \`deleteTodo\`, **always**. See [docs](https://example.com).`;
    expect(parseInline(text)).toEqual([
      { kind: 'text', text: 'The ' },
      { kind: 'cite', text: 'ownership check', citation: { feature: FEATURE, nodes: [SERVICE], edges: [] } },
      { kind: 'text', text: ' runs in ' },
      { kind: 'code', text: 'deleteTodo' },
      { kind: 'text', text: ', ' },
      { kind: 'strong', text: 'always' },
      { kind: 'text', text: '. See ' },
      { kind: 'link', text: 'docs', href: 'https://example.com' },
      { kind: 'text', text: '.' },
    ]);
  });

  it('splits paragraphs, bullet lists and code blocks', () => {
    const blocks = parseMessage('First line\ncontinues.\n\n- one\n- two\n\n```\nconst a = 1;\n```\nLast.');
    expect(blocks).toEqual([
      { kind: 'paragraph', inlines: [{ kind: 'text', text: 'First line continues.' }] },
      { kind: 'list', items: [[{ kind: 'text', text: 'one' }], [{ kind: 'text', text: 'two' }]] },
      { kind: 'code', text: 'const a = 1;' },
      { kind: 'paragraph', inlines: [{ kind: 'text', text: 'Last.' }] },
    ]);
  });
});

describe('citations as the agent writes them', () => {
  it('still read an edge whose > was encoded along with the IDs', () => {
    const href = `dg:cite?feature=${enc(FEATURE)}&edges=${enc(`${HANDLER}>${SERVICE}`)}`;
    expect(parseCitation(href)?.edges).toEqual([{ from: HANDLER, to: SERVICE }]);
  });

  it('show a dg: link that cannot be read as plain text, not as a link', () => {
    expect(parseInline('see [this](dg:cite?nodes=x)')).toEqual([
      { kind: 'text', text: 'see ' },
      { kind: 'text', text: 'this' },
    ]);
  });
});
