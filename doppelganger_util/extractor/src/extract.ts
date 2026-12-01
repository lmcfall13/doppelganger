import { createHash } from 'node:crypto';
import path from 'node:path';
import {
  Node,
  Project,
  SyntaxKind,
  ts,
  type CallExpression,
  type NewExpression,
  type SourceFile,
  type Type,
  type VariableDeclaration,
} from 'ts-morph';
import type { Graph, GraphNode, Phase, Role, Unresolved } from './schema';

// Builds the process graph from TypeScript source, deterministically.
// The rules are in vault/Specs/Graph and Feature Spec.md. Code outside the
// supported patterns becomes an `unresolved` entry. It is never guessed.

export interface ExtractOptions {
  /** Absolute path of the repository. */
  repoRoot: string;
  /** The app's folder, relative to repoRoot. Node files are relative to it. */
  root: string;
  /** Package folders under root to extract, each with its own tsconfig.json. */
  packages: string[];
  /**
   * Names of the project's functions that take a handler and hand back a wrapped one, such as
   * `asyncHandler(fn)` or `route(fn)`. A handler written inside one is read as the handler itself:
   * `router.get('/x', route((req, res) => …))`, or `export const getTodos = asyncHandler(async …)`.
   */
  wrappers?: string[];
}

/** A test file by its name or folder. Tests kept beside the code are not the server's functions. */
const TEST_FILE = /(\.(test|spec)\.[cm]?[jt]sx?$)|([\\/](__tests__|__mocks__)[\\/])/;

/** A route as the extractor read it: the handler, and the middleware that runs before it, in order. */
export interface ExtractedRoute {
  method: string;
  path: string;
  handler: string;
  before: string[];
}

/** The graph, plus a fingerprint of each process's code, which is never written to graph.json. */
export interface Extraction {
  graph: Graph;
  fingerprints: Record<string, string>;
  /** Every route registered, in the order read. */
  routes: ExtractedRoute[];
}

export function extract(options: ExtractOptions): Graph {
  return extractWithFingerprints(options).graph;
}

export function extractWithFingerprints(options: ExtractOptions): Extraction {
  const appRoot = path.resolve(options.repoRoot, options.root);
  const ids = new Set<string>();
  const fingerprints: Record<string, string> = {};
  const routes: ExtractedRoute[] = [];
  const graph: Graph = {
    root: options.root.split(path.sep).join('/'),
    packages: [...options.packages],
    nodes: {},
    calls: {},
    next: {},
    unresolved: {},
  };

  // Where each function is written (file and position), for calls from one package into another.
  const places = new Map<string, string>();
  const crossing: { from: string; place: string }[] = [];
  for (const pkg of options.packages) {
    const found = new PackageExtractor(appRoot, pkg, ids, new Set(options.wrappers ?? []), places, crossing).run();
    for (const proc of found.procs) {
      const node: GraphNode = {
        package: pkg,
        file: proc.file,
        lines: proc.lines,
        owner: proc.owner,
        role: proc.role,
        phase: 'unreached',
      };
      if (proc.entry !== undefined) node.entry = proc.entry;
      graph.nodes[proc.id] = node;
      fingerprints[proc.id] = fingerprint(proc.node);
    }
    routes.push(...found.routes);
    copyEdges(found.calls, graph.calls);
    copyEdges(found.next, graph.next);
    for (const [id, items] of found.unresolved) {
      graph.unresolved[id] = [...items].sort((a, b) => a.line - b.line || compare(a.code, b.code));
    }
  }

  // A call into another package that was read too becomes an edge; otherwise it stays unresolved.
  for (const { from, place } of crossing) {
    const to = places.get(place);
    if (!to || !graph.nodes[from]) continue;
    graph.calls[from] = [...new Set([...(graph.calls[from] ?? []), to])].sort(compare);
    const left = (graph.unresolved[from] ?? []).filter((item) => (item as Unresolved & { place?: string }).place !== place);
    if (left.length) graph.unresolved[from] = left;
    else delete graph.unresolved[from];
  }
  for (const items of Object.values(graph.unresolved)) for (const item of items) delete (item as Unresolved & { place?: string }).place;

  assignPhases(graph);
  return { graph, fingerprints, routes };
}

/**
 * A short hash of a process's parameters and body, with whitespace collapsed. The name
 * is left out, so a function renamed or moved without other changes keeps its
 * fingerprint, and any edit to its code changes it. Module-level code hashes its file.
 */
export function fingerprint(node: Node): string {
  let text: string;
  if (Node.isSourceFile(node)) {
    text = node.getFullText();
  } else {
    const params = Node.isParametered(node) ? node.getParameters().map((param) => param.getText()).join(',') : '';
    const body = Node.isBodied(node) || Node.isBodyable(node) ? node.getBody() : undefined;
    text = `(${params})${(body ?? node).getText()}`;
  }
  return createHash('sha256').update(text.replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 16);
}

const VERBS = new Set(['get', 'post', 'put', 'patch', 'delete']);
/** Methods of JavaScript's own lists that call the function they are given, while they run. */
const LIST_METHODS = new Set(['map', 'filter', 'forEach', 'some', 'every', 'find', 'findIndex', 'findLast', 'findLastIndex', 'flatMap', 'reduce', 'reduceRight', 'sort', 'toSorted']);

/** Where a declaration is written: its file and where it starts. The same in every package's reading of the file. */
function placeOf(node: ts.Node): string {
  return `${node.getSourceFile().fileName.replace(/\\/g, '/').toLowerCase()}:${node.getStart()}`;
}
const EXPRESS_TYPES = /[\\/]@types[\\/]express(-serve-static-core)?[\\/]/;

interface Proc {
  id: string;
  /** The function, or the source file for module-level code. */
  node: Node;
  file: string;
  lines: [number, number];
  qualified: string;
  owner: string | null;
  role: Role;
  entry?: string;
  /** For `implements` processes: the interface and the member they fill. */
  iface?: ts.Node;
  member?: string;
}

type Target =
  | { kind: 'proc'; proc: Proc }
  | { kind: 'external' }
  | { kind: 'unresolved'; why: string; place?: string };

type ArgTarget = Target | { kind: 'router'; router: RouterInfo };

interface RouterInfo {
  isApp: boolean;
  regs: { call: CallExpression; method: string }[];
  middleware: { proc: Proc; prefix: string; order: number }[];
  mounts: { parent: RouterInfo; prefix: string; order: number }[];
}

class PackageExtractor {
  readonly procs: Proc[] = [];
  readonly calls = new Map<string, Set<string>>();
  readonly next = new Map<string, Set<string>>();
  readonly unresolved = new Map<string, Unresolved[]>();
  readonly routes: ExtractedRoute[] = [];

  private readonly byNode = new Map<ts.Node, Proc>();
  private readonly modules = new Map<SourceFile, Proc>();
  private readonly routers = new Map<ts.Node, RouterInfo>();
  private readonly checker: ts.TypeChecker;
  private readonly files: SourceFile[];

  constructor(
    private readonly appRoot: string,
    private readonly pkg: string,
    private readonly ids: Set<string>,
    private readonly wrappers: ReadonlySet<string> = new Set(),
    private readonly places: Map<string, string> = new Map(),
    private readonly crossing: { from: string; place: string }[] = [],
  ) {
    const project = new Project({ tsConfigFilePath: path.join(appRoot, pkg, 'tsconfig.json') });
    this.checker = project.getTypeChecker().compilerObject;
    const src = path.join(appRoot, pkg, 'src');
    this.files = project
      .getSourceFiles()
      .filter((sf) => !sf.isDeclarationFile() && isUnder(sf.getFilePath(), src) && !TEST_FILE.test(sf.getFilePath()))
      .sort((a, b) => compare(this.relative(a), this.relative(b)));
  }

  run(): this {
    this.findProcesses();
    this.findCalls();
    this.readRoutes();
    return this;
  }

  // Pass 1: every function that is a unit of work becomes a process.
  private findProcesses() {
    for (const sf of this.files) {
      sf.forEachDescendant((node) => {
        const name = this.processName(node);
        if (name) this.addProc(sf, node, name);
      });
    }
  }

  private processName(node: Node): { local: string; closure?: boolean; recv?: string } | undefined {
    if (Node.isFunctionDeclaration(node) || Node.isMethodDeclaration(node)) {
      const name = node.getName();
      return node.hasBody() && name ? { local: name } : undefined;
    }
    if (Node.isConstructorDeclaration(node)) return node.hasBody() ? { local: 'constructor' } : undefined;
    if (!Node.isArrowFunction(node) && !Node.isFunctionExpression(node)) return undefined;

    let parent = node.getParentOrThrow();
    // A handler written inside a wrapper, `route((req, res) => …)`: it stands where the wrapper call stands.
    let site: Node = node;
    if (this.isWrapperCall(parent) && parent.getArguments()[0] === node) {
      site = parent;
      parent = parent.getParentOrThrow();
    }
    if (Node.isVariableDeclaration(parent) && Node.isIdentifier(parent.getNameNode())) {
      return { local: parent.getName() };
    }
    if (Node.isPropertyAssignment(parent) && Node.isObjectLiteralExpression(parent.getParent())) {
      return { local: parent.getName() };
    }
    // A closure returned by a function process, such as requireAuth's middleware.
    const returnedFrom = Node.isReturnStatement(parent)
      ? parent.getFirstAncestor(isFunctionLike)
      : Node.isArrowFunction(parent) && parent.getBody() === node
        ? parent
        : undefined;
    if (returnedFrom && this.byNode.has(returnedFrom.compilerNode)) return { local: '›fn', closure: true };

    // An inline function passed to an Express route or use() call.
    if (Node.isCallExpression(parent)) {
      const reg = expressCall(parent);
      if (!reg) return undefined;
      const args = parent.getArguments();
      const recv = reg.recv.getText();
      if (reg.method === 'use') return { local: `use#${this.useOrdinal(parent, recv)}`, recv };
      const route = `${reg.method}(${literal(args[0]) !== undefined ? `'${literal(args[0])}'` : '?'})`;
      const index = args.indexOf(site);
      return { local: index === args.length - 1 ? route : `${route}›mw${index}`, recv };
    }
    return undefined;
  }

  private addProc(sf: SourceFile, node: Node, name: { local: string; closure?: boolean; recv?: string }) {
    const owner = this.ownerOf(node);
    const qualified = name.closure
      ? `${owner}${name.local}`
      : owner
        ? `${owner}.${name.local}`
        : name.recv
          ? `${name.recv}.${name.local}`
          : name.local;
    const proc: Proc = {
      id: this.uniqueId(`${this.relative(sf)}#${qualified}`),
      node,
      file: this.relative(sf),
      lines: [node.getStartLineNumber(), node.getEndLineNumber()],
      qualified,
      owner,
      role: 'plain',
    };
    const iface = this.interfaceFilled(node, name.local);
    if (iface) {
      proc.role = `implements ${iface.getName()}`;
      proc.iface = iface.compilerNode;
      proc.member = name.local;
    }
    this.procs.push(proc);
    this.byNode.set(node.compilerNode, proc);
    this.places.set(placeOf(node.compilerNode), proc.id);
    // `const f = () => …` and `const f = wrap(() => …)`: other packages reach it through the variable.
    for (let up = node.getParent(); up && (Node.isCallExpression(up) || Node.isVariableDeclaration(up)); up = up.getParent()) {
      if (Node.isVariableDeclaration(up)) this.places.set(placeOf(up.compilerNode), proc.id);
    }
  }

  /** The nearest enclosing class or function process. */
  private ownerOf(node: Node): string | null {
    for (let up = node.getParent(); up; up = up.getParent()) {
      if (Node.isClassDeclaration(up) || Node.isClassExpression(up)) return up.getName() ?? null;
      const proc = this.byNode.get(up.compilerNode);
      if (proc) return proc.qualified;
    }
    return null;
  }

  /** The repo interface a function fills, as an object literal property or a class method. */
  private interfaceFilled(node: Node, member: string) {
    const parent = node.getParentOrThrow();
    const holder = Node.isPropertyAssignment(parent) ? parent.getParent() : parent;
    const candidates: (Type | undefined)[] = [];
    if (Node.isObjectLiteralExpression(holder)) candidates.push(holder.getContextualType());
    if (Node.isMethodDeclaration(node) && Node.isClassDeclaration(parent)) {
      candidates.push(...parent.getImplements().map((clause) => clause.getType()));
    }
    for (const type of candidates) {
      const iface = type
        ?.getSymbol()
        ?.getDeclarations()
        .find((d) => Node.isInterfaceDeclaration(d) && !isExternal(d.getSourceFile().compilerNode));
      if (Node.isInterfaceDeclaration(iface) && iface.getMembers().some((m) => memberName(m) === member)) {
        return iface;
      }
    }
    return undefined;
  }

  /** `route(fn)` or `asyncHandler(fn)`: a call to one of the project's handler wrappers. */
  private isWrapperCall(node: Node | undefined): node is CallExpression {
    if (!node || !Node.isCallExpression(node) || this.wrappers.size === 0) return false;
    const callee = node.getExpression();
    return Node.isIdentifier(callee) && this.wrappers.has(callee.getText());
  }

  private useOrdinal(call: CallExpression, recv: string): number {
    const scope = call.getFirstAncestor(isFunctionLike) ?? call.getSourceFile();
    return scope
      .getDescendantsOfKind(SyntaxKind.CallExpression)
      .filter((c) => expressCall(c)?.method === 'use' && expressCall(c)?.recv.getText() === recv)
      .indexOf(call);
  }

  // Pass 2: calls inside each process, resolved with the type checker.
  private findCalls() {
    for (const proc of [...this.procs]) this.followCalls(proc.node, () => proc);
    // Module-level code becomes a process only when it calls something of ours.
    for (const sf of this.files) this.followCalls(sf, () => this.moduleProc(sf));
  }

  private followCalls(root: Node, from: () => Proc) {
    const found: (CallExpression | NewExpression)[] = [];
    root.forEachDescendant((d, traversal) => {
      if (this.byNode.has(d.compilerNode)) {
        traversal.skip();
        return;
      }
      if (Node.isCallExpression(d) || Node.isNewExpression(d)) found.push(d);
    });

    for (const call of found) {
      const target = this.resolveCall(call);
      if (target.kind === 'proc') this.addEdge(this.calls, from().id, target.proc.id);
      if (target.kind === 'unresolved') {
        this.addUnresolved(from(), call, target.why, target.place);
        // The function may be in another package of this project: settled once every package is read.
        if (target.place) this.crossing.push({ from: from().id, place: target.place });
      }

      if (Node.isCallExpression(call) && !expressCall(call)) {
        for (const arg of call.getArguments()) {
          const passed = Node.isIdentifier(arg) ? this.procForIdentifier(arg) : undefined;
          if (!passed) continue;
          // rows.map(view): a list's own methods call what they are given, so this is a call.
          if (this.isListMethod(call)) this.addEdge(this.calls, from().id, passed.id);
          // Handed to anything else (a timer, an event), whether and when it runs is not knowable.
          else this.addUnresolved(from(), arg, `${passed.qualified} is passed as a value`);
        }
      }
    }
  }

  private resolveCall(call: CallExpression | NewExpression): Target {
    const declaration = this.checker.getResolvedSignature(call.compilerNode)?.getDeclaration();
    if (!declaration) return { kind: 'unresolved', why: 'the callee has no known signature' };
    if (isExternal(declaration.getSourceFile())) return { kind: 'external' };

    const proc = this.byNode.get(this.implementationOf(declaration));
    if (proc) return { kind: 'proc', proc };

    const member = interfaceMember(declaration);
    if (member) {
      const impls = this.procs.filter((p) => p.iface === member.iface && p.member === member.name);
      if (impls.length === 1) return { kind: 'proc', proc: impls[0] };
      return {
        kind: 'unresolved',
        why: `${impls.length} implementations of ${member.iface.name.text}.${member.name}`,
      };
    }
    return { kind: 'unresolved', why: 'the callee is not a process in this package', place: placeOf(this.implementationOf(declaration)) };
  }

  /** `list.map(f)`, `list.filter(f)` and the like: a method of JavaScript's own lists that calls the function it is given. */
  private isListMethod(call: CallExpression): boolean {
    const callee = call.getExpression();
    if (!Node.isPropertyAccessExpression(callee) || !LIST_METHODS.has(callee.getName())) return false;
    const declarations = callee.getNameNode().getSymbol()?.getDeclarations() ?? [];
    return declarations.length > 0 && declarations.every((d) => /[\\/]typescript[\\/]lib[\\/]lib\.[^\\/]*\.d\.ts$/.test(d.getSourceFile().getFilePath()));
  }

  /** For an overload signature, the declaration that has the body. */
  private implementationOf(declaration: ts.Node): ts.Node {
    if (!ts.isFunctionDeclaration(declaration) || declaration.body || !declaration.name) return declaration;
    const symbol = this.checker.getSymbolAtLocation(declaration.name);
    return symbol?.declarations?.find((d) => ts.isFunctionDeclaration(d) && d.body) ?? declaration;
  }

  private procForIdentifier(id: Node): Proc | undefined {
    const declaration = resolvedDeclaration(id);
    if (Node.isVariableDeclaration(declaration)) {
      const init = declaration.getInitializer();
      // const getTodos = asyncHandler(async (req, res) => …): the variable names the function inside.
      const inner = this.isWrapperCall(init) ? init.getArguments()[0] : init;
      return inner ? this.byNode.get(inner.compilerNode) : undefined;
    }
    return declaration ? this.byNode.get(declaration.compilerNode) : undefined;
  }

  // Pass 3: read Express registrations in order, for full paths and `next` edges.
  private readRoutes() {
    for (const sf of this.files) {
      for (const call of sf.getDescendantsOfKind(SyntaxKind.CallExpression)) {
        const reg = expressCall(call);
        if (!reg) continue;
        const router = this.routerOf(reg.recv);
        if (router) router.regs.push({ call, method: reg.method });
        else this.addUnresolved(this.enclosingProc(call), call, 'routes registered on something other than a router variable');
      }
    }

    const routes: { router: RouterInfo; order: number; method: string; path: string; chain: Proc[]; call: CallExpression }[] = [];
    for (const router of this.routers.values()) {
      router.regs.sort((a, b) => a.call.getStart() - b.call.getStart());
      router.regs.forEach(({ call, method }, order) => {
        const args = call.getArguments();
        const routePath = literal(args[0]);
        // use() takes an optional path first; a route method always does.
        const handlers = method === 'use' && routePath === undefined ? args : args.slice(1);
        const procs: Proc[] = [];
        for (const arg of handlers) {
          const target = this.argTarget(arg);
          if (target.kind === 'router' && method === 'use') {
            target.router.mounts.push({ parent: router, prefix: routePath ?? '', order });
          } else if (target.kind === 'proc') {
            procs.push(target.proc);
          } else if (target.kind !== 'external') {
            const why = target.kind === 'unresolved' ? target.why : 'a router passed to a route method';
            this.addUnresolved(this.enclosingProc(call), arg, why);
          }
        }

        if (method === 'use') {
          for (const proc of procs) {
            proc.role = 'middleware';
            router.middleware.push({ proc, prefix: routePath ?? '', order });
          }
          return;
        }
        const handler = procs.at(-1);
        if (!handler) return;
        handler.role = 'handler';
        for (const proc of procs.slice(0, -1)) proc.role = 'middleware';
        if (routePath === undefined) {
          this.addUnresolved(this.enclosingProc(call), call, 'the route path is not a literal string');
          return;
        }
        routes.push({ router, order, method, path: routePath, chain: procs, call });
      });
    }

    for (const route of routes) {
      const context = this.contextOf(route.router, route.order, route.path, 0);
      if (typeof context === 'string') {
        this.addUnresolved(this.enclosingProc(route.call), route.call, context);
        continue;
      }
      const chain = [...context.middleware, ...route.chain];
      chain.at(-1)!.entry = `${route.method.toUpperCase()} ${joinPath(context.prefix, route.path)}`;
      this.routes.push({ method: route.method.toUpperCase(), path: joinPath(context.prefix, route.path), handler: chain.at(-1)!.id, before: chain.slice(0, -1).map((proc) => proc.id) });
      for (let i = 1; i < chain.length; i++) this.addEdge(this.next, chain[i - 1].id, chain[i].id);
    }
  }

  /** The path prefix of a router and the middleware that runs before its registration `order`. */
  private contextOf(
    router: RouterInfo,
    order: number,
    rel: string,
    depth: number,
  ): { prefix: string; middleware: Proc[] } | string {
    const own = router.middleware.filter((m) => m.order < order && pathMatches(m.prefix, rel)).map((m) => m.proc);
    if (router.mounts.length === 0) {
      return router.isApp ? { prefix: '', middleware: own } : 'the router is never mounted';
    }
    if (router.mounts.length > 1) return 'the router is mounted more than once';
    if (depth > 20) return 'routers are mounted in a cycle';
    const mount = router.mounts[0];
    const up = this.contextOf(mount.parent, mount.order, joinPath(mount.prefix, rel), depth + 1);
    if (typeof up === 'string') return up;
    return { prefix: joinPath(up.prefix, mount.prefix), middleware: [...up.middleware, ...own] };
  }

  private argTarget(arg: Node): ArgTarget {
    if (Node.isArrowFunction(arg) || Node.isFunctionExpression(arg)) {
      const proc = this.byNode.get(arg.compilerNode);
      return proc ? { kind: 'proc', proc } : { kind: 'unresolved', why: 'an unnamed function' };
    }
    if (Node.isIdentifier(arg)) {
      const declaration = resolvedDeclaration(arg);
      const router = Node.isVariableDeclaration(declaration) ? this.routerFor(declaration) : undefined;
      if (router) return { kind: 'router', router };
      const proc = this.procForIdentifier(arg);
      return proc ? { kind: 'proc', proc } : { kind: 'unresolved', why: 'not a function or router of ours' };
    }
    if (Node.isCallExpression(arg)) {
      // route(handler): the handler is what is wrapped, not what the wrapper hands back.
      if (this.isWrapperCall(arg) && arg.getArguments()[0]) return this.argTarget(arg.getArguments()[0]);
      const target = this.resolveCall(arg);
      return target.kind === 'proc' ? this.returnedBy(target.proc) : target;
    }
    return { kind: 'unresolved', why: 'an expression the extractor does not follow' };
  }

  /** What a factory returns: a router variable, or a closure process. */
  private returnedBy(factory: Proc): ArgTarget {
    const fn = factory.node;
    const returned: Node[] = [];
    if (Node.isArrowFunction(fn) && !Node.isBlock(fn.getBody())) returned.push(fn.getBody());
    fn.forEachDescendant((d, traversal) => {
      if (isFunctionLike(d)) traversal.skip();
      else if (Node.isReturnStatement(d) && d.getExpression()) returned.push(d.getExpression()!);
    });

    const targets = returned.map((expr): ArgTarget => {
      if (Node.isArrowFunction(expr) || Node.isFunctionExpression(expr)) return this.argTarget(expr);
      if (Node.isIdentifier(expr)) return this.argTarget(expr);
      return { kind: 'unresolved', why: `${factory.qualified} returns an expression the extractor does not follow` };
    });
    const first = targets[0];
    if (!first) return { kind: 'unresolved', why: `${factory.qualified} returns nothing` };
    const same = targets.every(
      (t) =>
        t.kind === first.kind &&
        (t.kind !== 'proc' || first.kind !== 'proc' || t.proc === first.proc) &&
        (t.kind !== 'router' || first.kind !== 'router' || t.router === first.router),
    );
    return same ? first : { kind: 'unresolved', why: `${factory.qualified} returns different things` };
  }

  private routerOf(recv: Node): RouterInfo | undefined {
    if (!Node.isIdentifier(recv)) return undefined;
    const declaration = resolvedDeclaration(recv);
    return Node.isVariableDeclaration(declaration) ? this.routerFor(declaration) : undefined;
  }

  /** The router a variable holds, if its type is an Express Router or app. */
  private routerFor(declaration: VariableDeclaration): RouterInfo | undefined {
    const known = this.routers.get(declaration.compilerNode);
    if (known) return known;
    const symbol = declaration.getType().getSymbol();
    const name = symbol?.getName();
    const fromExpress = symbol?.getDeclarations().some((d) => EXPRESS_TYPES.test(d.getSourceFile().getFilePath()));
    if (!fromExpress || (name !== 'Router' && name !== 'Express')) return undefined;
    const router: RouterInfo = { isApp: name === 'Express', regs: [], middleware: [], mounts: [] };
    this.routers.set(declaration.compilerNode, router);
    return router;
  }

  private enclosingProc(node: Node): Proc {
    for (let up = node.getParent(); up; up = up.getParent()) {
      const proc = this.byNode.get(up.compilerNode);
      if (proc) return proc;
    }
    return this.moduleProc(node.getSourceFile());
  }

  private moduleProc(sf: SourceFile): Proc {
    let proc = this.modules.get(sf);
    if (!proc) {
      proc = {
        id: this.uniqueId(`${this.relative(sf)}#‹module›`),
        node: sf,
        file: this.relative(sf),
        lines: [1, sf.getEndLineNumber()],
        qualified: '‹module›',
        owner: null,
        role: 'plain',
      };
      this.modules.set(sf, proc);
      this.procs.push(proc);
    }
    return proc;
  }

  private addEdge(edges: Map<string, Set<string>>, from: string, to: string) {
    let targets = edges.get(from);
    if (!targets) edges.set(from, (targets = new Set()));
    targets.add(to);
  }

  private addUnresolved(from: Proc, node: Node, why: string, place?: string) {
    const code = node.getText().replace(/\s+/g, ' ');
    const item = { line: node.getStartLineNumber(), code: code.length > 80 ? `${code.slice(0, 79)}…` : code, why, ...(place ? { place } : {}) };
    let items = this.unresolved.get(from.id);
    if (!items) this.unresolved.set(from.id, (items = []));
    items.push(item);
  }

  private uniqueId(id: string): string {
    let unique = id;
    for (let n = 2; this.ids.has(unique); n++) unique = `${id}~${n}`;
    this.ids.add(unique);
    return unique;
  }

  private relative(sf: SourceFile): string {
    return path.relative(this.appRoot, sf.getFilePath()).split(path.sep).join('/');
  }
}

// Pass 4: `request` if a handler or middleware reaches it, `setup` if only
// module-level code does, `unreached` otherwise.
function assignPhases(graph: Graph) {
  const out = new Map<string, string[]>();
  for (const edges of [graph.calls, graph.next]) {
    for (const [from, targets] of Object.entries(edges)) out.set(from, [...(out.get(from) ?? []), ...targets]);
  }
  const reach = (roots: string[]) => {
    const seen = new Set(roots);
    const queue = [...roots];
    while (queue.length > 0) {
      for (const to of out.get(queue.pop()!) ?? []) {
        if (!seen.has(to)) {
          seen.add(to);
          queue.push(to);
        }
      }
    }
    return seen;
  };
  const ids = Object.keys(graph.nodes);
  const request = reach(ids.filter((id) => ['handler', 'middleware'].includes(graph.nodes[id].role)));
  const setup = reach(ids.filter((id) => id.endsWith('#‹module›')));
  for (const id of ids) {
    const phase: Phase = request.has(id) ? 'request' : setup.has(id) ? 'setup' : 'unreached';
    graph.nodes[id].phase = phase;
  }
}

/** An Express `.get/.post/.put/.patch/.delete/.use` call, recognised by where the method is declared. */
function expressCall(call: CallExpression): { method: string; recv: Node } | undefined {
  const callee = call.getExpression();
  if (!Node.isPropertyAccessExpression(callee)) return undefined;
  const method = callee.getName();
  if (method !== 'use' && !VERBS.has(method)) return undefined;
  const declarations = callee.getNameNode().getSymbol()?.getDeclarations() ?? [];
  if (declarations.length === 0) return undefined;
  if (!declarations.every((d) => EXPRESS_TYPES.test(d.getSourceFile().getFilePath()))) return undefined;
  return { method, recv: callee.getExpression() };
}

/** A call through an interface member: `store.findTodo(id)` where `store: Store`. */
function interfaceMember(declaration: ts.Node): { iface: ts.InterfaceDeclaration; name: string } | undefined {
  const signature = ts.isFunctionTypeNode(declaration) ? declaration.parent : declaration;
  if (!(ts.isMethodSignature(signature) || ts.isPropertySignature(signature))) return undefined;
  if (!ts.isInterfaceDeclaration(signature.parent)) return undefined;
  return { iface: signature.parent, name: signature.name.getText() };
}

function resolvedDeclaration(id: Node): Node | undefined {
  const symbol = id.getSymbol();
  const target = symbol?.isAlias() ? symbol.getAliasedSymbol() : symbol;
  return target?.getValueDeclaration() ?? target?.getDeclarations()[0];
}

function memberName(member: Node): string | undefined {
  return Node.isMethodSignature(member) || Node.isPropertySignature(member) ? member.getName() : undefined;
}

function isFunctionLike(node: Node): boolean {
  return (
    Node.isFunctionDeclaration(node) ||
    Node.isArrowFunction(node) ||
    Node.isFunctionExpression(node) ||
    Node.isMethodDeclaration(node) ||
    Node.isConstructorDeclaration(node) ||
    Node.isGetAccessorDeclaration(node) ||
    Node.isSetAccessorDeclaration(node)
  );
}

function isExternal(sf: ts.SourceFile): boolean {
  return sf.isDeclarationFile || /[\\/]node_modules[\\/]/.test(sf.fileName);
}

function literal(node: Node | undefined): string | undefined {
  return Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node) ? node.getLiteralText() : undefined;
}

function joinPath(a: string, b: string): string {
  const joined = `/${a}/${b}`.replace(/\/+/g, '/');
  return joined.length > 1 ? joined.replace(/\/$/, '') : joined;
}

function pathMatches(prefix: string, rel: string): boolean {
  const p = joinPath(prefix, '');
  return p === '/' || joinPath(rel, '') === p || joinPath(rel, '').startsWith(`${p}/`);
}

function isUnder(file: string, dir: string): boolean {
  const rel = path.relative(dir, file);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function copyEdges(from: Map<string, Set<string>>, to: Record<string, string[]>) {
  for (const [id, targets] of from) to[id] = [...targets].sort(compare);
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
