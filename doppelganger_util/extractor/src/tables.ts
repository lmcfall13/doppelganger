import { realpathSync } from 'node:fs';
import path from 'node:path';
import { Node, Project, SyntaxKind, type SourceFile } from 'ts-morph';
import type { Graph, RouteProblem } from './schema';

// Which database tables each function touches, read from the SQL written in the code.
// Computed each time, never stored.
//
// A piece of text counts as SQL only if it starts like a statement. SQL is credited to the
// function that uses it: a statement kept in a constant (`const SELECT = 'SELECT … FROM products'`)
// and used as `db.prepare(`${SELECT} WHERE id = ?`)` belongs to the function that runs it, not
// to where the constant is written. A part of a statement that is only known at run time
// (`${where}`, `${col}`) is reported in `unresolved`, never guessed.

export interface TableOptions {
  /** Absolute path of the repository. */
  repoRoot: string;
  /** The app's folder, relative to repoRoot. */
  root: string;
  /** Package folders under root to read. */
  packages: string[];
  /** The process graph. Tables are credited to its nodes. */
  graph: Graph;
}

export interface TableUse {
  /** Node ID to the tables its SQL names, sorted. Nodes that run no SQL are left out. */
  tables: Record<string, string[]>;
  /** Node ID to the tables its SQL changes (INSERT, UPDATE, DELETE, or the table's shape), sorted. A subset of `tables`. */
  writes: Record<string, string[]>;
  /**
   * Node ID to what its SQL does to each table: `select`, `insert`, `update` or `delete`, sorted. A change to a
   * table's shape (CREATE, ALTER, DROP) is none of these, so such a table is in `writes` and not here.
   */
  operations: Record<string, Record<string, TableOperation[]>>;
  /** SQL with a part built at run time, so its tables may not all be listed. */
  unresolved: RouteProblem[];
}

/** What a statement does to a table's rows. */
export type TableOperation = 'select' | 'insert' | 'update' | 'delete';

const STATEMENT = /^\s*(SELECT|INSERT|UPDATE|DELETE|REPLACE|WITH|ALTER\s+TABLE|CREATE\s+(TEMP\w*\s+)?TABLE|DROP\s+TABLE)\b/i;
/** Stands for a part of the SQL that is only known at run time. */
const UNKNOWN = '\u0000';

/** Node ID to the tables its SQL names, sorted. Nodes that run no SQL are left out. */
export function findTables(options: TableOptions): Record<string, string[]> {
  return findTableUse(options).tables;
}

export function findTableUse(options: TableOptions): TableUse {
  // The file search is case-sensitive, and a shell can spell a folder in another case.
  const appRoot = realpathSync.native(path.resolve(options.repoRoot, options.root));
  const project = new Project({ skipAddingFilesFromTsConfig: true });
  for (const pkg of options.packages) {
    project.addSourceFilesAtPaths(`${posix(path.join(appRoot, pkg))}/src/**/*.{ts,tsx}`);
  }

  const nodesByFile = new Map<string, { id: string; from: number; to: number }[]>();
  for (const [id, node] of Object.entries(options.graph.nodes)) {
    nodesByFile.set(node.file, [...(nodesByFile.get(node.file) ?? []), { id, from: node.lines[0], to: node.lines[1] }]);
  }
  const relative = (sourceFile: SourceFile) => posix(path.relative(appRoot, sourceFile.getFilePath()));
  /** The innermost node around a place in the code, so a factory doesn't collect its methods' tables. */
  const ownerOf = (node: Node): string | undefined => {
    const line = node.getStartLineNumber();
    const around = (nodesByFile.get(relative(node.getSourceFile())) ?? [])
      .filter((candidate) => candidate.from <= line && line <= candidate.to)
      .sort((a, b) => a.to - a.from - (b.to - b.from) || a.id.length - b.id.length);
    const smallest = around.filter((candidate) => candidate.from === around[0].from && candidate.to === around[0].to);
    if (smallest.length < 2) return smallest[0]?.id;
    // Functions written one inside the other on the very same lines, such as
    // `const requireAuth = (db) => (req, res, next) => { … }`: count how many of them are around this place.
    const depth = node.getAncestors().filter((ancestor) => isFunction(ancestor) && ancestor.getStartLineNumber() === around[0].from && ancestor.getEndLineNumber() === around[0].to).length;
    return smallest[Math.min(Math.max(depth, 1), smallest.length) - 1].id;
  };

  const found = new Map<string, Set<string>>();
  const changed = new Map<string, Set<string>>();
  const done = new Map<string, Map<string, Set<TableOperation>>>();
  const unresolved: RouteProblem[] = [];
  const credit = (site: Node, sql: string, unknown: Node[]) => {
    if (!STATEMENT.test(sql)) return;
    const owner = ownerOf(site);
    if (!owner) return;
    const tables = tablesIn(sql);
    if (tables.length) {
      const set = found.get(owner) ?? new Set<string>();
      for (const table of tables) set.add(table);
      found.set(owner, set);
    }
    const written = tablesChangedIn(sql);
    if (written.length) {
      const set = changed.get(owner) ?? new Set<string>();
      for (const table of written) set.add(table);
      changed.set(owner, set);
    }
    for (const [table, kinds] of Object.entries(operationsIn(sql))) {
      const mine = done.get(owner) ?? new Map<string, Set<TableOperation>>();
      const set = mine.get(table) ?? new Set<TableOperation>();
      for (const kind of kinds) set.add(kind);
      mine.set(table, set);
      done.set(owner, mine);
    }
    for (const part of unknown) {
      const code = part.getText().replace(/\s+/g, ' ');
      unresolved.push({ file: relative(site.getSourceFile()), line: part.getStartLineNumber(), code: code.length > 80 ? `${code.slice(0, 79)}…` : code, why: 'this part of the SQL is built at run time, so a table it names would not be listed' });
    }
  };

  for (const sourceFile of project.getSourceFiles()) {
    if (!nodesByFile.has(relative(sourceFile))) continue;
    sourceFile.forEachDescendant((node) => {
      if (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node) || Node.isTemplateExpression(node)) {
        // Text kept in a constant is credited where the constant is used, below.
        if (isConstantText(node)) return;
        // Text that is itself a part of a larger template is read with that template.
        if (node.getParentIfKind(SyntaxKind.TemplateSpan)) return;
        const text = textOf(node, 0);
        credit(node, text.sql, text.unknown);
      } else if (Node.isIdentifier(node)) {
        // A constant holding a whole statement, used by name: db.prepare(SELECT).
        const parent = node.getParent();
        if (!parent || !Node.isCallExpression(parent) || !parent.getArguments().includes(node)) return;
        const constant = constantOf(node);
        if (!constant) return;
        const text = textOf(constant, 0);
        credit(node, text.sql, text.unknown);
      }
    });
  }

  const tables: Record<string, string[]> = {};
  for (const id of [...found.keys()].sort()) tables[id] = [...found.get(id)!].sort();
  const writes: Record<string, string[]> = {};
  for (const id of [...changed.keys()].sort()) writes[id] = [...changed.get(id)!].sort();
  const operations: Record<string, Record<string, TableOperation[]>> = {};
  for (const id of [...done.keys()].sort()) {
    operations[id] = {};
    for (const table of [...done.get(id)!.keys()].sort()) operations[id][table] = [...done.get(id)!.get(table)!].sort();
  }
  return { tables, writes, operations, unresolved };
}

type TextNode = Node;

function isFunction(node: Node): boolean {
  return Node.isArrowFunction(node) || Node.isFunctionExpression(node) || Node.isFunctionDeclaration(node) || Node.isMethodDeclaration(node);
}

/** True when the text is what a `const` is set to, so it is read where the constant is used. */
function isConstantText(node: Node): boolean {
  const parent = node.getParent();
  return !!parent && Node.isVariableDeclaration(parent) && parent.getInitializer() === node && parent.getVariableStatement()?.getDeclarationKind() === 'const';
}

/** The text a name stands for, when it is a `const` set to text written in the code. */
function constantOf(name: Node): TextNode | undefined {
  if (!Node.isIdentifier(name)) return undefined;
  const symbol = name.getSymbol();
  const target = symbol?.isAlias() ? symbol.getAliasedSymbol() : symbol;
  const declaration = target?.getValueDeclaration();
  if (!declaration || !Node.isVariableDeclaration(declaration) || declaration.getVariableStatement()?.getDeclarationKind() !== 'const') return undefined;
  const initializer = declaration.getInitializer();
  if (!initializer) return undefined;
  if (Node.isStringLiteral(initializer) || Node.isNoSubstitutionTemplateLiteral(initializer) || Node.isTemplateExpression(initializer)) return initializer;
  return undefined;
}

/**
 * The text of a piece of SQL as far as the code says it. Constants are written out; a
 * constant with one word swapped (`ITEMS.replace('WHERE', 'JOIN x WHERE')`) is too. Anything
 * else inside `${…}` is only known at run time: it becomes a gap, and is listed in `unknown`.
 */
function textOf(node: Node, depth: number): { sql: string; unknown: Node[] } {
  if (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) return { sql: node.getLiteralText(), unknown: [] };
  if (depth > 6) return { sql: UNKNOWN, unknown: [node] };
  if (Node.isTemplateExpression(node)) {
    let sql = node.getHead().getLiteralText();
    const unknown: Node[] = [];
    for (const span of node.getTemplateSpans()) {
      const part = textOf(span.getExpression(), depth + 1);
      sql += part.sql + span.getLiteral().getLiteralText();
      unknown.push(...part.unknown);
    }
    return { sql, unknown };
  }
  if (Node.isIdentifier(node)) {
    const constant = constantOf(node);
    if (constant) return textOf(constant, depth + 1);
  }
  // CONSTANT.replace('a', 'b'), both written out.
  if (Node.isCallExpression(node)) {
    const callee = node.getExpression();
    const [from, to] = node.getArguments();
    if (Node.isPropertyAccessExpression(callee) && callee.getName() === 'replace' && node.getArguments().length === 2 && isPlain(from) && isPlain(to)) {
      const base = textOf(callee.getExpression(), depth + 1);
      if (base.unknown.length === 0) return { sql: base.sql.replace(from.getLiteralText(), to.getLiteralText()), unknown: [] };
    }
  }
  return { sql: UNKNOWN, unknown: [node] };
}

function isPlain(node: Node | undefined): node is Node & { getLiteralText(): string } {
  return !!node && (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node));
}

const KEYWORD = /^(SELECT|SET|WHERE|VALUES|DEFAULT|ON|USING|AS|AND|OR|NOT|NULL|LEFT|RIGHT|INNER|OUTER|CROSS|NATURAL|JOIN|GROUP|ORDER|LIMIT|HAVING|UNION|EXCEPT|INTERSECT|RETURNING|IGNORE|ABORT|FAIL|REPLACE|ROLLBACK)$/i;

/**
 * The tables one statement names: after FROM, JOIN, INTO and UPDATE, and after a comma in a
 * FROM list. Not a table: text in quotes, a comment, a named parameter (`@from`), the SET of
 * `ON CONFLICT … DO UPDATE SET`, a name the statement itself defines with `WITH name AS (…)`,
 * a function used as a table (`json_each(…)`), and a subquery. A schema prefix (`main.`) is dropped.
 */
export function tablesIn(sql: string): string[] {
  return readTables(sql).all;
}

/** The tables one statement changes: the target of INSERT, UPDATE, DELETE and REPLACE, and of a change to a table's shape. */
export function tablesChangedIn(sql: string): string[] {
  return readTables(sql).changed;
}

/** What one statement does to each table it names: `select`, `insert`, `update` or `delete`, sorted. */
export function operationsIn(sql: string): Record<string, TableOperation[]> {
  const out: Record<string, TableOperation[]> = {};
  for (const [table, kinds] of readTables(sql).operations) out[table] = [...kinds].sort();
  return out;
}

type How = TableOperation | 'define';

function readTables(sql: string): { all: string[]; changed: string[]; operations: Map<string, Set<TableOperation>> } {
  // Quoted text and comments can hold any words; they are blanked so they are never read as SQL.
  const text = sql
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/'(?:[^']|'')*'/g, "''");
  const tokens = text.match(/"[^"]*"|`[^`]*`|\[[^\]]*\]|[A-Za-z_][\w$]*|[@:$][A-Za-z_]\w*|\u0000|[(),.;]/g) ?? [];
  const word = (index: number) => tokens[index] ?? '';
  const isName = (token: string) => /^["`[]/.test(token) || (/^[A-Za-z_]/.test(token) && !KEYWORD.test(token));
  const bare = (token: string) => token.replace(/^["`[]|["`\]]$/g, '');
  const upper = (index: number) => word(index).toUpperCase();

  // Names the statement defines for itself: WITH a AS (…), b AS (…).
  const defined = new Set<string>();
  for (let i = 0; i < tokens.length; i++) {
    if ((upper(i) === 'WITH' || upper(i) === 'RECURSIVE' || word(i) === ',') && isName(word(i + 1)) && upper(i + 2) === 'AS' && word(i + 3) === '(') defined.add(bare(word(i + 1)).toLowerCase());
  }

  const found: string[] = [];
  const changed: string[] = [];
  const operations = new Map<string, Set<TableOperation>>();
  /** Reads a table name at `index` (with an optional schema before it); returns the index after it. */
  const readTable = (index: number, columnsFollow = false, how: How = 'select'): number => {
    let at = index;
    if (!isName(word(at))) return at;
    // schema.<a table only known at run time>: nothing to name. It is already in `unresolved`.
    if (word(at + 1) === '.' && word(at + 2) === UNKNOWN) return at + 3;
    // schema.table
    if (word(at + 1) === '.' && isName(word(at + 2))) at += 2;
    // name( … ) is a function used as a table, except where a column list follows the name (INSERT INTO x (…), CREATE TABLE x (…)).
    if (word(at + 1) === '(' && !columnsFollow) return at + 1;
    const name = bare(word(at));
    if (!defined.has(name.toLowerCase())) {
      found.push(name);
      if (how !== 'select') changed.push(name);
      if (how !== 'define') operations.set(name, (operations.get(name) ?? new Set<TableOperation>()).add(how));
    }
    return at + 1;
  };

  for (let i = 0; i < tokens.length; i++) {
    const token = upper(i);
    if (token === 'TABLE' && /^(ALTER|CREATE|DROP|TEMP|TEMPORARY)$/.test(upper(i - 1))) {
      // ALTER TABLE x, CREATE TABLE [IF NOT EXISTS] x, DROP TABLE [IF EXISTS] x
      let at = i + 1;
      if (upper(at) === 'IF') at += upper(at + 1) === 'NOT' ? 3 : 2;
      readTable(at, true, 'define');
    } else if (token === 'UPDATE') {
      // DO UPDATE SET …: an upsert's second half names no table.
      if (upper(i - 1) === 'DO') continue;
      let at = i + 1;
      if (upper(at) === 'OR') at += 2;
      readTable(at, false, 'update');
    } else if (token === 'INTO') {
      readTable(i + 1, true, 'insert');
    } else if (token === 'JOIN') {
      readTable(i + 1);
    } else if (token === 'FROM') {
      // FROM a [AS x], b [y] …   (DELETE FROM a changes a)
      let at = i + 1;
      const deleting = upper(i - 1) === 'DELETE';
      for (;;) {
        const before = at;
        at = readTable(at, false, deleting ? 'delete' : 'select');
        if (at === before) break;
        if (upper(at) === 'AS') at++;
        if (isName(word(at)) && word(at + 1) !== '(' && word(at) !== ',') at++;
        if (word(at) !== ',') break;
        at++;
      }
    }
  }
  return { all: [...new Set(found)], changed: [...new Set(changed)], operations };
}

function posix(file: string): string {
  return file.replace(/\\/g, '/');
}
