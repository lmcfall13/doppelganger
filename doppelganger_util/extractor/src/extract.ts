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
  /** For a library: the files whose exports are its public API, relative to root. */
  api?: string[];
  /** For a JavaScript library: extract its .js and .jsx files too. */
  js?: boolean;
}

export function extract(options: ExtractOptions): Graph {
  const appRoot = path.resolve(options.repoRoot, options.root);
  const ids = new Set<string>();
  const api = new Set(options.api ?? []);
  const apiFound = new Set<string>();
  const graph: Graph = {
    root: options.root.split(path.sep).join('/'),
    packages: [...options.packages],
    nodes: {},
    calls: {},
    next: {},
    unresolved: {},
  };

  for (const pkg of options.packages) {
    const found = new PackageExtractor(appRoot, pkg, ids, api, options.js ?? false).run();
    for (const file of found.apiFiles) apiFound.add(file);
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
    }
    copyEdges(found.calls, graph.calls);
    copyEdges(found.next, graph.next);
    for (const [id, items] of found.unresolved) {
      graph.unresolved[id] = [...items].sort((a, b) => a.line - b.line || compare(a.code, b.code));
    }
  }

  const missing = [...api].filter((file) => !apiFound.has(file));
  if (missing.length > 0) throw new Error(`API files not found in any package: ${missing.join(', ')}`);

  assignPhases(graph);
  return graph;
}

const VERBS = new Set(['get', 'post', 'put', 'patch', 'delete']);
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
  | { kind: 'unresolved'; why: string };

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
  readonly apiFiles: string[] = [];

  private readonly byNode = new Map<ts.Node, Proc>();
  private readonly modules = new Map<SourceFile, Proc>();
  private readonly routers = new Map<ts.Node, RouterInfo>();
  private readonly checker: ts.TypeChecker;
  private readonly files: SourceFile[];

  constructor(
    private readonly appRoot: string,
    private readonly pkg: string,
    private readonly ids: Set<string>,
    private readonly api: Set<string>,
    js: boolean,
  ) {
    const tsConfigFilePath = path.join(appRoot, pkg, 'tsconfig.json');
    const project = new Project({ tsConfigFilePath, compilerOptions: js ? { allowJs: true } : {} });
    // A package split into project references, as docusaurus splits server and client code,
    // keeps its src in the referenced tsconfigs, so load their files into the same program.
    for (const ref of referencedConfigs(tsConfigFilePath)) project.addSourceFilesFromTsConfig(ref);
    if (js) {
      // A JS library with hand-written .d.ts files beside its .js: TypeScript loads the
      // .d.ts and drops the .js, so add the implementations explicitly, without the
      // tests and stories its tsconfig would leave out.
      project.addSourceFilesAtPaths(path.join(appRoot, pkg, 'src/**/*.{js,jsx}'));
      for (const sf of project.getSourceFiles()) {
        if (/__tests__|\.stories\./.test(sf.getFilePath())) project.removeSourceFile(sf);
      }
    }
    this.checker = project.getTypeChecker().compilerObject;
    const src = path.join(appRoot, pkg, 'src');
    this.files = project
      .getSourceFiles()
      .filter((sf) => !sf.isDeclarationFile() && isUnder(sf.getFilePath(), src))
      .sort((a, b) => compare(this.relative(a), this.relative(b)));
  }

  run(): this {
    this.findProcesses();
    this.findCalls();
    this.readRoutes();
    this.readExports();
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

    const parent = node.getParentOrThrow();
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
      const index = args.indexOf(node);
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
      if (target.kind === 'unresolved') this.addUnresolved(from(), call, target.why);

      // A process handed to other code as a value: whether it runs is not knowable.
      if (Node.isCallExpression(call) && !expressCall(call)) {
        for (const arg of call.getArguments()) {
          const passed = Node.isIdentifier(arg) ? this.procForIdentifier(arg) : undefined;
          if (passed) this.addUnresolved(from(), arg, `${passed.qualified} is passed as a value`);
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
    return { kind: 'unresolved', why: 'the callee is not a process in this package' };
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
      return init ? this.byNode.get(init.compilerNode) : undefined;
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

  // Pass 4: for a library, what its API files export. An exported function, a
  // public method of an exported class, or a function property of an exported
  // object becomes an entry, named by how a caller reaches it.
  private readExports() {
    const found = new Map<Proc, string[]>();
    for (const sf of this.files) {
      if (!this.api.has(this.relative(sf))) continue;
      this.apiFiles.push(this.relative(sf));
      this.exportsOf(sf, '', new Set(), found);
    }
    for (const [proc, names] of found) {
      // Exported under several names: the shortest, then the first by code point.
      proc.entry ??= names.sort((a, b) => a.length - b.length || compare(a, b))[0];
      if (proc.role === 'plain') proc.role = 'api';
    }
  }

  private exportsOf(module: SourceFile, prefix: string, seen: Set<SourceFile>, found: Map<Proc, string[]>) {
    if (seen.has(module) || isExternal(module.compilerNode)) return;
    seen.add(module);
    for (const [name, declarations] of module.getExportedDeclarations()) {
      const exported = `${prefix}${name}`;
      for (const declaration of declarations) {
        // A namespace export: `import * as plugins from …; export { plugins }`.
        if (Node.isSourceFile(declaration)) {
          this.exportsOf(declaration, `${exported}.`, seen, found);
          continue;
        }
        for (const [proc, member] of this.exportedProcs(declaration)) {
          const entry = member === undefined ? exported : member === 'constructor' ? `new ${exported}` : `${exported}.${member}`;
          found.set(proc, [...(found.get(proc) ?? []), entry]);
        }
      }
    }
  }

  /** The processes an exported value makes callable, with the member a caller reaches each by. */
  private exportedProcs(declaration: Node, depth = 0): [Proc, string?][] {
    const value = Node.isVariableDeclaration(declaration) ? declaration.getInitializer() : declaration;
    if (!value) return [];
    const proc = this.byNode.get(value.compilerNode);
    if (proc) return [[proc]];
    if (Node.isIdentifier(value) && depth < 5) {
      const target = resolvedDeclaration(value);
      return target ? this.exportedProcs(target, depth + 1) : [];
    }
    const members: Node[] =
      Node.isClassDeclaration(value) || Node.isClassExpression(value)
        ? value.getMembers().filter(isPublic)
        : Node.isObjectLiteralExpression(value)
          ? value.getProperties().map((p) => (Node.isPropertyAssignment(p) ? p.getInitializerOrThrow() : p))
          : [];
    return members.flatMap((m): [Proc, string?][] => {
      const member = this.byNode.get(m.compilerNode);
      return member ? [[member, Node.isConstructorDeclaration(m) ? 'constructor' : memberKey(m)]] : [];
    });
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

  private addUnresolved(from: Proc, node: Node, why: string) {
    const code = node.getText().replace(/\s+/g, ' ');
    const item = { line: node.getStartLineNumber(), code: code.length > 80 ? `${code.slice(0, 79)}…` : code, why };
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

// Pass 5: `request` if a handler, middleware or API entry reaches it, `setup`
// if only module-level code does, `unreached` otherwise.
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
  const request = reach(
    ids.filter((id) => ['handler', 'middleware', 'api'].includes(graph.nodes[id].role) || graph.nodes[id].entry),
  );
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

/** Not `private`, `protected` or `#private`. In JavaScript, JSDoc `@private` and `@protected` count. */
function isPublic(member: Node): boolean {
  const flags = ts.getCombinedModifierFlags(member.compilerNode as ts.Declaration);
  const name = (member.compilerNode as ts.ClassElement).name;
  return !(flags & (ts.ModifierFlags.Private | ts.ModifierFlags.Protected)) && !(name && ts.isPrivateIdentifier(name));
}

/** The property name a class or object member is reached by. */
function memberKey(member: Node): string {
  const holder = Node.isPropertyAssignment(member.getParent()) ? member.getParentOrThrow() : member;
  const name = (holder.compilerNode as ts.ClassElement | ts.ObjectLiteralElement).name;
  return name ? name.getText() : '?';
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

// The tsconfig files a tsconfig names in `references`. A reference may name a folder, which
// means the tsconfig.json inside it.
function referencedConfigs(configFile: string): string[] {
  const { config } = ts.readConfigFile(configFile, ts.sys.readFile);
  const refs: { path: string }[] = config?.references ?? [];
  return refs.map((ref) => {
    const target = path.resolve(path.dirname(configFile), ref.path);
    return ts.sys.directoryExists(target) ? path.join(target, 'tsconfig.json') : target;
  });
}

function copyEdges(from: Map<string, Set<string>>, to: Record<string, string[]>) {
  for (const [id, targets] of from) to[id] = [...targets].sort(compare);
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
