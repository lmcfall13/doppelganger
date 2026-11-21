import type { EdgeRef, FeatureKey } from '@doppelganger/extractor/schema';

// Citations: the agent points at part of the graph by writing a Markdown link with the
// dg:cite scheme in its message (vault/Specs/Agent Tools and Storage Spec.md):
//   [the ownership check](dg:cite?feature=<key>&nodes=<id>,<id>&edges=<from>><to>)
// or, inside a scope the agent set (set_scope), scope=<id> in place of feature=<key>.
// Each value is URL-encoded, so commas and `>` inside IDs never split them.
// The page parses them out of the text; nothing about them is stored.

/** What a citation points at, in a feature or in a scope. */
export type Citation = ({ feature: FeatureKey; scope?: undefined } | { scope: string; feature?: undefined }) & {
  nodes: string[];
  edges: EdgeRef[];
};

/** Reads a dg:cite link. Null when it isn't one, names neither a feature nor a scope (or both), or points at nothing. */
export function parseCitation(href: string): Citation | null {
  if (!href.startsWith('dg:cite?')) return null;
  const params = new Map<string, string>();
  for (const pair of href.slice('dg:cite?'.length).split('&')) {
    const at = pair.indexOf('=');
    if (at > 0) params.set(pair.slice(0, at), pair.slice(at + 1));
  }
  const decode = (value: string) => {
    try {
      return decodeURIComponent(value);
    } catch {
      return null;
    }
  };
  const feature = decode(params.get('feature') ?? '');
  const scope = decode(params.get('scope') ?? '');
  if (!feature === !scope) return null;
  const list = (value: string | undefined) => (value ? value.split(',').filter(Boolean) : []);
  const nodes = list(params.get('nodes')).map(decode);
  const edges = list(params.get('edges')).map((edge) => {
    // The `>` between the two IDs should be written as it is. If it was encoded with
    // them, split after decoding, as long as that leaves exactly one.
    const raw = edge.includes('>') ? edge.split('>') : (decode(edge) ?? '').split('>').map(encodeURIComponent);
    const [from, to, ...rest] = raw;
    const a = decode(from ?? '');
    const b = decode(to ?? '');
    return rest.length === 0 && a && b ? { from: a, to: b } : null;
  });
  if (nodes.some((node) => !node) || edges.some((edge) => !edge)) return null;
  if (nodes.length === 0 && edges.length === 0) return null;
  const at = feature ? { feature } : { scope: scope! };
  return { ...at, nodes: nodes as string[], edges: edges as EdgeRef[] };
}

/** A piece of a message, ready to draw. */
export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'strong'; text: string }
  | { kind: 'link'; text: string; href: string }
  | { kind: 'cite'; text: string; citation: Citation };

export type Block = { kind: 'paragraph'; inlines: Inline[] } | { kind: 'code'; text: string } | { kind: 'list'; items: Inline[][] };

/**
 * A small Markdown reader for the agent's messages: paragraphs, bullet lists, code
 * blocks, inline code, bold and links. Enough to read a reply; not a full renderer.
 */
export function parseMessage(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let paragraph: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', inlines: parseInline(paragraph.join(' ')) });
    if (list.length) blocks.push({ kind: 'list', items: list.map(parseInline) });
    paragraph = [];
    list = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trimStart().startsWith('```')) {
      flush();
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].trimStart().startsWith('```'); i++) code.push(lines[i]);
      blocks.push({ kind: 'code', text: code.join('\n') });
      continue;
    }
    const bullet = /^\s*(?:[-*]|\d+\.)\s+(.*)$/.exec(line);
    if (bullet) {
      if (paragraph.length) {
        blocks.push({ kind: 'paragraph', inlines: parseInline(paragraph.join(' ')) });
        paragraph = [];
      }
      list.push(bullet[1]);
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    if (list.length) {
      blocks.push({ kind: 'list', items: list.map(parseInline) });
      list = [];
    }
    paragraph.push(line.trim().replace(/^#+\s+/, ''));
  }
  flush();
  return blocks;
}

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (match.index > last) out.push({ kind: 'text', text: text.slice(last, match.index) });
    if (match[1] !== undefined) out.push({ kind: 'code', text: match[1] });
    else if (match[2] !== undefined) out.push({ kind: 'strong', text: match[2] });
    else {
      const citation = parseCitation(match[4]);
      // A dg: link that can't be read is shown as its text, never as a link the browser would follow.
      if (citation) out.push({ kind: 'cite', text: match[3], citation });
      else if (match[4].startsWith('dg:')) out.push({ kind: 'text', text: match[3] });
      else out.push({ kind: 'link', text: match[3], href: match[4] });
    }
    last = pattern.lastIndex;
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) });
  return out;
}
