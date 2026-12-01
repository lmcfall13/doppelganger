import { Node, SyntaxKind, type CallExpression, type Expression, type JsxAttribute, type Project } from 'ts-morph';
import { handlerProps, loadClient, scanInteractions, type HandlerProps, type InteractionOptions } from './interactions';
import { findEntryNode } from './queries';
import type { Graph, InteractionRoutes, RouteProblem } from './schema';

// Finds which server routes an interaction can reach, and which named function it
// runs, from the source alone. Interactions that run the same named function are
// one feature, keyed by that function: file#Owner.name.
// From the element's handler it follows calls, props passed by a parent, values
// shared through a context or a store, and state: setting state runs the effects that
// depend on it. It stops at a request to the server.
//
// Variables are tracked by what they refer to, never by name. Anything it can't read
// comes back in `unresolved`, and is never guessed. When a value can't be determined,
// the route counts: a subgraph is everything an interaction can reach.

/** A call in the client's code that asks the server for something: its method, and the code that gives its path. */
export interface RequestRead {
  method: string;
  /** The path as written: a string, or a template such as `/todos/${id}`. */
  path: Node | undefined;
}

export interface RouteOptions extends InteractionOptions {
  /**
   * The process graph. When given, a request has to match a handler's `entry`, and is
   * reported as that entry. Left out, a request is reported as it is written in the client
   * (`DELETE /todos/:id`), and whoever has the server's routes matches them.
   */
  graph?: Graph;
  /**
   * Says whether a call is a request to the server, for a project that asks in its own way
   * (`api.get('/todos')`, say). Return what it asks for, or null when the call is not a request.
   * Left out: `request('METHOD', path)`, the to-do app's way.
   */
  request?: (call: CallExpression) => RequestRead | null;
}

const VERBS = /^(GET|POST|PUT|PATCH|DELETE)$/;

export function findRoutes(options: RouteOptions): InteractionRoutes[] {
  const { project, appRoot } = loadClient(options);
  const flows = options.components === 'usage' ? handlerProps(project) : undefined;
  const finder = new RouteFinder(project, appRoot, options, flows);
  return scanInteractions(project, appRoot, options).map(({ interaction, attribute, usage }) => {
    const initializer = attribute.getInitializer();
    const handler = initializer && Node.isJsxExpression(initializer) ? initializer.getExpression() : undefined;
    const found = handler ? finder.from(handler, usage ? { ...usage, attribute } : undefined) : { routes: [], unresolved: [] };
    return { ...interaction, handler: handler ? finder.handlerKey(handler) : null, ...found };
  });
}

class RouteFinder {
  // A variable's reference to everything that depends on it.
  private readonly hooks = new Map<Node, CallExpression[]>();
  // A member of a type written in the project, such as AuthState.signIn, to the values given to it:
  // by a context's provider, by a store, or by an object passed as a prop.
  private readonly memberValues = new Map<Node, Node[]>();
  // A variable placed in a provider's value to the member it becomes.
  private readonly exposedAs = new Map<Node, Node>();
  // A context's member to the variables that read it: const { token } = useAuth().
  private readonly consumers = new Map<Node, Node[]>();
  // A component to the places it is rendered.
  private readonly renders = new Map<Node, Node[]>();
  // While one place a component is used is being followed: that component's props, as given there.
  private readonly given = new Map<Node, Map<string, Node>>();

  private routes = new Set<string>();
  private unresolved = new Map<string, RouteProblem>();
  private seen = new Set<string>();
  private readonly nulls = new Set<Node>();
  private readonly graph: Graph | undefined;
  private readonly readRequest: ((call: CallExpression) => RequestRead | null) | undefined;

  constructor(
    private readonly project: Project,
    private readonly appRoot: string,
    options: Pick<RouteOptions, 'graph' | 'request'>,
    private readonly flows?: HandlerProps,
  ) {
    this.graph = options.graph;
    this.readRequest = options.request;
    for (const sourceFile of project.getSourceFiles()) {
      for (const call of sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)) this.indexHook(call);
      for (const attribute of sourceFile.getDescendantsOfKind(SyntaxKind.JsxAttribute)) this.indexProvider(attribute);
      for (const object of sourceFile.getDescendantsOfKind(SyntaxKind.ObjectLiteralExpression)) this.indexObject(object);
      for (const binding of sourceFile.getDescendantsOfKind(SyntaxKind.BindingElement)) this.indexConsumer(binding);
      for (const element of [
        ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement),
        ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement),
      ]) {
        const component = declarationOf(element.getTagNameNode());
        if (component) this.renders.set(component, [...(this.renders.get(component) ?? []), element]);
      }
    }
  }

  /**
   * Everything a handler can reach. For a component used with a handler (`<AppButton onPress={pay} />`),
   * `usage` says where: the handler is followed, and so is what the component itself does around it,
   * with its props as given at that place.
   */
  from(handler: Expression, usage?: { component: Node; element: Node; attribute: JsxAttribute }) {
    this.routes = new Set();
    this.unresolved = new Map();
    this.seen = new Set();
    this.nulls.clear();
    this.given.clear();
    this.value(handler);
    if (usage) this.insideUsage(usage.component, usage.element, usage.attribute.getNameNode().getText(), 0);
    this.given.clear();
    return { routes: [...this.routes].sort(), unresolved: [...this.unresolved.values()] };
  }

  /** Follows the handlers inside a component that use the prop `name`, with the component's props as this place gives them. */
  private insideUsage(component: Node, element: Node, name: string, depth: number) {
    if (!this.flows || depth > 8 || !(Node.isJsxOpeningElement(element) || Node.isJsxSelfClosingElement(element))) return;
    const props = new Map<string, Node>();
    for (const attribute of element.getAttributes()) {
      if (!Node.isJsxAttribute(attribute)) continue;
      const initializer = attribute.getInitializer();
      const value = initializer && Node.isJsxExpression(initializer) ? initializer.getExpression() : initializer;
      if (value) props.set(attribute.getNameNode().getText(), value);
    }
    const before = this.given.get(component);
    this.given.set(component, props);
    for (const inner of this.flows.inside(component, name)) {
      const initializer = inner.getInitializer();
      const handler = initializer && Node.isJsxExpression(initializer) ? initializer.getExpression() : undefined;
      if (handler) this.value(handler);
      // The handler may itself sit on another of the project's components, which does more around it.
      const owner = inner.getParent()?.getParent();
      const nested = owner && (Node.isJsxOpeningElement(owner) || Node.isJsxSelfClosingElement(owner)) ? declarationOf(owner.getTagNameNode()) : undefined;
      if (owner && nested && nested !== component && !nested.getSourceFile().isInNodeModules()) this.insideUsage(nested, owner, inner.getNameNode().getText(), depth + 1);
    }
    if (before) this.given.set(component, before);
    else this.given.delete(component);
  }

  /**
   * The named function a handler runs, as `file#Owner.name`. Null when it runs an
   * inline function, or when more than one function can arrive (a prop rendered
   * with different functions), or when it can't be followed.
   */
  handlerKey(handler: Expression): string | null {
    const found = new Set<Node>();
    this.functionsOf(handler, found, new Set());
    if (found.size !== 1) return null;
    return this.qualifiedName([...found][0]);
  }

  private functionsOf(node: Node | undefined, out: Set<Node>, seen: Set<Node>) {
    if (!node || seen.has(node)) return;
    seen.add(node);
    if (Node.isArrowFunction(node) || Node.isFunctionExpression(node)) {
      const holder = node.getParent();
      out.add(Node.isVariableDeclaration(holder) ? holder : node);
    } else if (Node.isFunctionDeclaration(node) || Node.isMethodDeclaration(node)) {
      out.add(node);
    } else if (Node.isVariableDeclaration(node)) {
      const initializer = node.getInitializer();
      // const f = () => ..., or const f = useCallback(...): the variable names the function.
      if (initializer && (Node.isArrowFunction(initializer) || Node.isFunctionExpression(initializer) || Node.isCallExpression(initializer))) out.add(node);
      else this.functionsOf(initializer, out, seen);
    } else if (Node.isBindingElement(node)) {
      const pattern = node.getParent();
      if (!Node.isObjectBindingPattern(pattern)) return void out.add(node);
      const name = node.getPropertyNameNode()?.getText() ?? node.getName();
      const owner = pattern.getParent();
      if (Node.isParameterDeclaration(owner)) {
        for (const value of this.propValues(owner.getParent(), name)) this.functionsOf(value, out, seen);
      } else if (Node.isVariableDeclaration(owner)) {
        const member = owner.getInitializer()?.getType().getNonNullableType().getProperty(name)?.getDeclarations()[0];
        const values = member ? (this.memberValues.get(member) ?? []) : [];
        if (values.length) for (const value of values) this.functionsOf(value, out, seen);
        else out.add(node);
      }
    } else if (Node.isMethodSignature(node) || Node.isPropertySignature(node)) {
      const values = this.memberValues.get(node) ?? [];
      if (values.length) for (const value of values) this.functionsOf(value, out, seen);
      else out.add(node);
    } else if (Node.isPropertyAssignment(node)) {
      this.functionsOf(node.getInitializer(), out, seen);
    } else if (Node.isPropertyAccessExpression(node)) {
      const object = declarationOf(node.getExpression());
      if (object && Node.isParameterDeclaration(object)) {
        for (const value of this.propValues(object.getParent(), node.getName())) this.functionsOf(value, out, seen);
        return;
      }
      this.followName(node.getNameNode(), out, seen);
    } else if (Node.isIdentifier(node)) {
      this.followName(node, out, seen);
    } else {
      // A call such as makeHandler(): the function it returns has no name of its own here.
      out.add(node);
    }
  }

  private followName(name: Node, out: Set<Node>, seen: Set<Node>) {
    const declaration = declarationOf(name);
    if (!declaration || declaration.getSourceFile().isInNodeModules()) out.add(name);
    else this.functionsOf(declaration, out, seen);
  }

  /** The values a component's prop is given: at the one place being followed, or else wherever the component is rendered. */
  private propValues(fn: Node, name: string): Node[] {
    const component = Node.isArrowFunction(fn) || Node.isFunctionExpression(fn) ? fn.getParent() : fn;
    const here = this.given.get(component);
    if (here) return here.has(name) ? [here.get(name)!] : [];
    const values: Node[] = [];
    for (const element of this.renders.get(component) ?? []) {
      if (!Node.isJsxOpeningElement(element) && !Node.isJsxSelfClosingElement(element)) continue;
      const attribute = element.getAttribute(name);
      if (!attribute || !Node.isJsxAttribute(attribute)) continue;
      const initializer = attribute.getInitializer();
      const value = initializer && Node.isJsxExpression(initializer) ? initializer.getExpression() : undefined;
      if (value) values.push(value);
    }
    return values;
  }

  /** `file#Outer.inner` for a named function; null for an unnamed one. */
  private qualifiedName(fn: Node): string | null {
    const nameOf = (node: Node): string | undefined => {
      if (Node.isFunctionDeclaration(node) || Node.isClassDeclaration(node) || Node.isMethodDeclaration(node)) return node.getName();
      if (Node.isVariableDeclaration(node)) return node.getName();
      return undefined;
    };
    const own = nameOf(fn);
    if (!own) return null;
    const owners = fn
      .getAncestors()
      .filter((ancestor) => Node.isFunctionDeclaration(ancestor) || Node.isClassDeclaration(ancestor) || Node.isMethodDeclaration(ancestor) || (Node.isVariableDeclaration(ancestor) && !!ancestor.getInitializer()))
      .map(nameOf)
      .filter((name): name is string => !!name)
      .reverse();
    const file = fn.getSourceFile().getFilePath().slice(this.appRoot.replace(/\\/g, '/').length + 1);
    return `${file}#${[...owners, own].join('.')}`;
  }

  private indexHook(call: CallExpression) {
    if (!/^(React\.)?(useEffect|useLayoutEffect|useCallback|useMemo)$/.test(call.getExpression().getText())) return;
    const deps = call.getArguments()[1];
    if (!deps || !Node.isArrayLiteralExpression(deps)) return;
    for (const dep of deps.getElements()) {
      const variable = declarationOf(dep);
      if (variable) this.hooks.set(variable, [...(this.hooks.get(variable) ?? []), call]);
    }
  }

  private addMemberValue(member: Node, value: Node) {
    const values = this.memberValues.get(member) ?? [];
    if (!values.includes(value)) this.memberValues.set(member, [...values, value]);
  }

  private indexProvider(attribute: Node) {
    if (!Node.isJsxAttribute(attribute) || attribute.getNameNode().getText() !== 'value') return;
    const initializer = attribute.getInitializer();
    const object = initializer && Node.isJsxExpression(initializer) ? initializer.getExpression() : undefined;
    if (!object || !Node.isObjectLiteralExpression(object)) return;
    const type = object.getContextualType()?.getNonNullableType();
    if (!type) return;
    for (const property of object.getProperties()) {
      if (!Node.isShorthandPropertyAssignment(property) && !Node.isPropertyAssignment(property)) continue;
      const member = type.getProperty(property.getName())?.getDeclarations()[0];
      if (!member) continue;
      if (Node.isShorthandPropertyAssignment(property)) {
        const local = property.getValueSymbol()?.getDeclarations()[0];
        if (!local) continue;
        this.addMemberValue(member, local);
        this.exposedAs.set(local, member);
      } else {
        const initial = property.getInitializer();
        if (!initial) continue;
        this.addMemberValue(member, initial);
        const local = declarationOf(initial);
        if (local) this.exposedAs.set(local, member);
      }
    }
  }

  /**
   * An object written where a type of the project's is expected: a store's state
   * (`create<Session>()((set) => ({ signOut: () => … }))`), or an object passed as a prop
   * (`action={{ label: 'Back', onPress: goBack }}`). Each of its functions is what that type's member holds.
   */
  private indexObject(object: Node) {
    if (!Node.isObjectLiteralExpression(object)) return;
    const type = object.getContextualType()?.getNonNullableType();
    if (!type) return;
    for (const property of object.getProperties()) {
      if (!Node.isPropertyAssignment(property) && !Node.isShorthandPropertyAssignment(property) && !Node.isMethodDeclaration(property)) continue;
      const member = type.getProperty(property.getName())?.getDeclarations()[0];
      // Only members the project's own types declare: a member that is the property itself adds nothing.
      if (!member || member === property || member.getSourceFile().isInNodeModules() || !(Node.isPropertySignature(member) || Node.isMethodSignature(member))) continue;
      if (Node.isMethodDeclaration(property)) this.addMemberValue(member, property);
      else if (Node.isShorthandPropertyAssignment(property)) {
        const local = property.getValueSymbol()?.getDeclarations()[0];
        if (local) this.addMemberValue(member, local);
      } else {
        const initial = property.getInitializer();
        if (initial) this.addMemberValue(member, initial);
      }
    }
  }

  private indexConsumer(binding: Node) {
    if (!Node.isBindingElement(binding)) return;
    const pattern = binding.getParent();
    if (!Node.isObjectBindingPattern(pattern)) return;
    const owner = pattern.getParent();
    if (!Node.isVariableDeclaration(owner)) return;
    const name = binding.getPropertyNameNode()?.getText() ?? binding.getName();
    const member = owner.getInitializer()?.getType().getNonNullableType().getProperty(name)?.getDeclarations()[0];
    if (member) this.consumers.set(member, [...(this.consumers.get(member) ?? []), binding]);
  }

  /** Follows a function, or anything holding one. */
  private value(node: Node | undefined) {
    if (!node) return;
    if (Node.isArrowFunction(node) || Node.isFunctionExpression(node) || Node.isFunctionDeclaration(node) || Node.isMethodDeclaration(node)) {
      this.walk(node);
    } else if (Node.isCallExpression(node)) {
      // useCallback(fn, deps), and calls in general.
      this.walk(node);
    } else if (Node.isVariableDeclaration(node)) {
      // const signOut = useSession((s) => s.signOut): the store's member, not the whole store.
      const picked = this.pickedMember(node.getInitializer());
      if (picked) for (const value of this.memberValues.get(picked) ?? []) this.value(value);
      else this.value(node.getInitializer());
    } else if (Node.isBindingElement(node)) {
      this.binding(node);
    } else if (Node.isMethodSignature(node) || Node.isPropertySignature(node)) {
      for (const value of this.memberValues.get(node) ?? []) this.value(value);
    } else if (Node.isPropertyAssignment(node)) {
      // api.charge, where `api` is an object written in the project.
      this.value(node.getInitializer());
    } else if (Node.isShorthandPropertyAssignment(node)) {
      this.value(node.getValueSymbol()?.getDeclarations()[0]);
    } else if (Node.isIdentifier(node) || Node.isPropertyAccessExpression(node)) {
      this.reference(node);
    } else if (Node.isConditionalExpression(node)) {
      // disabled ? undefined : onPress
      this.value(node.getWhenTrue());
      this.value(node.getWhenFalse());
    } else if (Node.isParenthesizedExpression(node) || Node.isNonNullExpression(node) || Node.isAsExpression(node)) {
      this.value(node.getExpression());
    }
  }

  /** `useStore((s) => s.member)`: the member of the project's type that the call picks out. */
  private pickedMember(node: Node | undefined): Node | undefined {
    if (!node || !Node.isCallExpression(node)) return undefined;
    const [selector] = node.getArguments();
    if (!selector || !Node.isArrowFunction(selector) || selector.getParameters().length !== 1) return undefined;
    const body = selector.getBody();
    if (!Node.isPropertyAccessExpression(body)) return undefined;
    const object = body.getExpression();
    if (!Node.isIdentifier(object) || declarationOf(object) !== selector.getParameters()[0]) return undefined;
    const member = declarationOf(body.getNameNode());
    return member && (Node.isPropertySignature(member) || Node.isMethodSignature(member)) && !member.getSourceFile().isInNodeModules() ? member : undefined;
  }

  private reference(node: Node) {
    // props.onSave: a prop, passed by whoever renders this component.
    if (Node.isPropertyAccessExpression(node)) {
      const object = declarationOf(node.getExpression());
      if (object && Node.isParameterDeclaration(object)) {
        this.prop(object.getParent(), node.getName());
        return;
      }
    }
    const declaration = declarationOf(Node.isPropertyAccessExpression(node) ? node.getNameNode() : node);
    if (declaration && !declaration.getSourceFile().isInNodeModules()) this.value(declaration);
  }

  private binding(binding: Node) {
    if (!Node.isBindingElement(binding)) return;
    const pattern = binding.getParent();
    if (!Node.isObjectBindingPattern(pattern)) return;
    const name = binding.getPropertyNameNode()?.getText() ?? binding.getName();
    const owner = pattern.getParent();
    if (Node.isParameterDeclaration(owner)) {
      this.prop(owner.getParent(), name);
    } else if (Node.isVariableDeclaration(owner)) {
      // const { mutate } = useMutation(…), const { refetch } = useTables(): what the library member runs.
      const source = owner.getInitializer();
      if (source && this.libraryMember(source, name)) return;
      // const { signIn } = useAuth(): whatever the provider gives that member.
      const member = source?.getType().getNonNullableType().getProperty(name)?.getDeclarations()[0];
      if (member) for (const value of this.memberValues.get(member) ?? []) this.value(value);
    }
  }

  private prop(fn: Node, name: string) {
    for (const value of this.propValues(fn, name)) this.value(value);
  }

  private walk(node: Node) {
    const known = [...this.nulls].map((item) => item.getPos()).sort().join(',');
    const bound = [...this.given.values()].map((props) => [...props.values()].map((value) => value.getPos()).join('.')).join('|');
    const visit = `${node.getSourceFile().getFilePath()}:${node.getPos()}:${known}:${bound}`;
    if (this.seen.has(visit)) return;
    this.seen.add(visit);

    const calls = node.getDescendantsOfKind(SyntaxKind.CallExpression);
    if (Node.isCallExpression(node)) calls.unshift(node);
    for (const call of calls) {
      if (this.neverRuns(call)) continue;
      if (this.request(call)) continue;
      if (this.setter(call)) continue;
      if (this.library(call)) continue;
      this.reference(call.getExpression());
      // A function handed over by name, such as setTimeout(save).
      for (const argument of call.getArguments()) {
        if (Node.isIdentifier(argument) && argument.getType().getCallSignatures().length > 0) this.reference(argument);
      }
    }
  }

  /**
   * A call on something a data library gave: `save.mutate(x)` runs the mutation's own functions, and
   * `todos.refetch()` runs the query's. Returns true when the call was one of these.
   */
  private library(call: CallExpression): boolean {
    const callee = call.getExpression();
    if (!Node.isPropertyAccessExpression(callee)) return false;
    const holder = declarationOf(callee.getExpression());
    const source = holder && Node.isVariableDeclaration(holder) ? holder.getInitializer() : undefined;
    return !!source && this.libraryMember(source, callee.getName());
  }

  /**
   * `source` is what a variable was set to. If it is a mutation or a query (TanStack Query), and `member`
   * is one of the functions that run it, follows the functions it was made with. Returns true when it did.
   */
  private libraryMember(source: Node, member: string): boolean {
    const made = this.madeBy(source, 0);
    if (!made) return false;
    if (made.kind === 'mutation' && (member === 'mutate' || member === 'mutateAsync')) {
      for (const name of ['mutationFn', 'onMutate', 'onSuccess', 'onError', 'onSettled']) this.option(made.options, name);
      return true;
    }
    if (made.kind === 'query' && member === 'refetch') {
      this.option(made.options, 'queryFn');
      return true;
    }
    return false;
  }

  /** The useMutation(…) or useQuery(…) call behind an expression: written there, or returned by one of the project's own hooks. */
  private madeBy(node: Node, depth: number): { kind: 'mutation' | 'query'; options: Node | undefined } | undefined {
    if (!Node.isCallExpression(node) || depth > 4) return undefined;
    const name = node.getExpression().getText();
    if (/(^|\.)useMutation$/.test(name)) return { kind: 'mutation', options: node.getArguments()[0] };
    if (/(^|\.)use(Suspense|Infinite)?Query$/.test(name)) return { kind: 'query', options: node.getArguments()[0] };
    // A hook of the project's that hands back a query: const useTables = () => useQuery({ … }).
    const declaration = declarationOf(node.getExpression());
    if (!declaration || declaration.getSourceFile().isInNodeModules()) return undefined;
    const fn = Node.isVariableDeclaration(declaration) ? declaration.getInitializer() : declaration;
    if (!fn || !(Node.isArrowFunction(fn) || Node.isFunctionExpression(fn) || Node.isFunctionDeclaration(fn))) return undefined;
    const body = fn.getBody();
    if (!body) return undefined;
    if (!Node.isBlock(body)) return this.madeBy(body, depth + 1);
    const returned = body.getDescendantsOfKind(SyntaxKind.ReturnStatement).filter((statement) => statement.getFirstAncestor((ancestor) => Node.isArrowFunction(ancestor) || Node.isFunctionExpression(ancestor) || Node.isFunctionDeclaration(ancestor)) === fn);
    const found = returned.map((statement) => statement.getExpression()).filter((expression): expression is Expression => !!expression).map((expression) => this.madeBy(expression, depth + 1));
    return found.length > 0 && found.every((item) => item && item.kind === found[0]!.kind) ? found[0] : undefined;
  }

  /** Follows one function of an options object, such as `mutationFn` in useMutation({ mutationFn: … }). */
  private option(options: Node | undefined, name: string) {
    if (!options || !Node.isObjectLiteralExpression(options)) return;
    const property = options.getProperty(name);
    if (!property) return;
    if (Node.isPropertyAssignment(property)) this.value(property.getInitializer());
    else if (Node.isShorthandPropertyAssignment(property)) this.value(property.getValueSymbol()?.getDeclarations()[0]);
    else if (Node.isMethodDeclaration(property)) this.value(property);
  }

  /** Reads a request to the server. Returns true if this call is a request of any kind. */
  private request(call: CallExpression): boolean {
    let method: string;
    let path: Node | undefined;
    if (this.readRequest) {
      const read = this.readRequest(call);
      if (!read) return false;
      method = read.method.toUpperCase();
      path = read.path;
    } else {
      // request('METHOD', path), the to-do app's way.
      const callee = call.getExpression().getText();
      if (callee === 'fetch' || /^axios(\.|$)/.test(callee)) {
        this.problem(call, 'A direct request the route finder cannot read yet');
        return true;
      }
      const [first, second] = call.getArguments();
      if (!first || !second || !Node.isStringLiteral(first) || !VERBS.test(first.getLiteralText())) return false;
      method = first.getLiteralText();
      path = second;
    }

    if (this.graph) {
      let concrete: string | undefined;
      if (path && (Node.isStringLiteral(path) || Node.isNoSubstitutionTemplateLiteral(path))) {
        concrete = path.getLiteralText();
      } else if (path && Node.isTemplateExpression(path)) {
        // `/todos/${id}`: the id is data, so any segment stands in for it.
        concrete = path.getHead().getLiteralText() + path.getTemplateSpans().map((span) => `x${span.getLiteral().getLiteralText()}`).join('');
      }
      if (concrete === undefined) {
        this.problem(call, 'The path is not written in the code');
        return true;
      }
      const found = findEntryNode(this.graph, method, concrete);
      const entry = found && this.graph.nodes[found.id].entry;
      if (entry) this.routes.add(entry);
      else this.problem(call, `No handler serves ${method} ${concrete}`);
      return true;
    }

    const written = path ? pathAsWritten(path) : undefined;
    if (written === undefined) this.problem(call, 'The path is not written in the code');
    else this.routes.add(`${method} ${written}`);
    return true;
  }

  /** setToken(value): runs what depends on that state. Returns true if this call is a setter. */
  private setter(call: CallExpression): boolean {
    const callee = call.getExpression();
    if (!Node.isIdentifier(callee)) return false;
    const declaration = callee.getSymbol()?.getDeclarations()[0];
    if (!declaration || !Node.isBindingElement(declaration)) return false;
    const pattern = declaration.getParent();
    if (!Node.isArrayBindingPattern(pattern)) return false;
    const owner = pattern.getParent();
    const source = Node.isVariableDeclaration(owner) ? owner.getInitializer() : undefined;
    if (!source || !Node.isCallExpression(source) || !/(^|\.)useState$/.test(source.getExpression().getText())) return false;
    const elements = pattern.getElements();
    if (elements[1] !== declaration || !Node.isBindingElement(elements[0])) return false;

    const argument = call.getArguments()[0];
    const isNull = !!argument && (argument.getKind() === SyntaxKind.NullKeyword || argument.getText() === 'undefined');

    // Where this state flows: into a context and out to its readers, and through
    // useCallback or useMemo into whatever they produce.
    const flow = new Set<Node>([elements[0]]);
    const effects = new Set<CallExpression>();
    for (const variable of flow) {
      const member = this.exposedAs.get(variable);
      for (const reader of member ? (this.consumers.get(member) ?? []) : []) flow.add(reader);
      for (const hook of this.hooks.get(variable) ?? []) {
        const holder = hook.getParent();
        if (/useEffect|useLayoutEffect/.test(hook.getExpression().getText())) effects.add(hook);
        else if (Node.isVariableDeclaration(holder)) flow.add(holder);
      }
    }

    const before = [...this.nulls];
    for (const variable of flow) {
      if (isNull) this.nulls.add(variable);
      else this.nulls.delete(variable);
    }
    for (const effect of effects) this.value(effect.getArguments()[0]);
    this.nulls.clear();
    for (const variable of before) this.nulls.add(variable);
    return true;
  }

  /** True when a variable known to be null keeps this call from running. */
  private neverRuns(call: CallExpression): boolean {
    if (this.nulls.size === 0) return false;
    const isKnownNull = (node: Node) => Node.isIdentifier(node) && this.isNull(node);
    const isNotKnownNull = (node: Node) => Node.isPrefixUnaryExpression(node) && node.getOperatorToken() === SyntaxKind.ExclamationToken && isKnownNull(node.getOperand());

    let inner: Node = call;
    for (const ancestor of call.getAncestors()) {
      if (Node.isConditionalExpression(ancestor)) {
        if (isKnownNull(ancestor.getCondition()) && ancestor.getWhenTrue() === inner) return true;
        if (isNotKnownNull(ancestor.getCondition()) && ancestor.getWhenFalse() === inner) return true;
      } else if (Node.isIfStatement(ancestor)) {
        if (isKnownNull(ancestor.getExpression()) && ancestor.getThenStatement() === inner) return true;
        if (isNotKnownNull(ancestor.getExpression()) && ancestor.getElseStatement() === inner) return true;
      } else if (Node.isBinaryExpression(ancestor)) {
        if (ancestor.getOperatorToken().getKind() === SyntaxKind.AmpersandAmpersandToken && isKnownNull(ancestor.getLeft()) && ancestor.getRight() === inner) return true;
      } else if (Node.isBlock(ancestor)) {
        // if (!token) return; earlier in the same block.
        for (const statement of ancestor.getStatements()) {
          if (statement === inner) break;
          if (Node.isIfStatement(statement) && isNotKnownNull(statement.getExpression()) && returns(statement.getThenStatement())) return true;
        }
      }
      inner = ancestor;
    }
    return false;
  }

  private isNull(node: Node): boolean {
    const variable = declarationOf(node);
    return !!variable && this.nulls.has(variable);
  }

  private problem(call: CallExpression, why: string) {
    const file = call.getSourceFile().getFilePath().slice(this.appRoot.replace(/\\/g, '/').length + 1);
    const line = call.getStartLineNumber();
    this.unresolved.set(`${file}:${line}:${why}`, { file, line, code: call.getText(), why });
  }
}

/**
 * A request's path as the client writes it, in the form routes are written: `/todos/:id`.
 * A `${…}` that is a whole part of the path is data, written `:name`. A `${…}` before the
 * first `/` is the server's address and is left out. A part that is only half written
 * (`/todos/item-${id}`) can't be said, and gives undefined. Anything after `?` is left out.
 */
export function pathAsWritten(node: Node): string | undefined {
  let text: string;
  if (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) {
    text = node.getLiteralText();
  } else if (Node.isTemplateExpression(node)) {
    text = node.getHead().getLiteralText();
    const spans = node.getTemplateSpans();
    for (let i = 0; i < spans.length; i++) {
      const after = spans[i].getLiteral().getLiteralText();
      const expression = spans[i].getExpression();
      if (i === 0 && text === '' && /^(\/|$)/.test(after)) {
        // `${serverUrl}/health`: the address the path is added to.
        text += after;
        continue;
      }
      if (text.includes('?')) {
        // Inside the query string: not part of the path.
        text += after;
        continue;
      }
      if (!text.endsWith('/') || !/^(\/|\?|$)/.test(after)) return undefined;
      const name = Node.isIdentifier(expression) ? expression.getText() : Node.isPropertyAccessExpression(expression) ? expression.getName() : 'value';
      text += `:${name}${after}`;
    }
  } else {
    return undefined;
  }
  const path = text.split('?')[0].replace(/\/+$/, '');
  if (!path.startsWith('/')) return path === '' ? '/' : undefined;
  return path;
}

function returns(statement: Node): boolean {
  if (Node.isReturnStatement(statement)) return true;
  return Node.isBlock(statement) && statement.getStatements().length === 1 && Node.isReturnStatement(statement.getStatements()[0]);
}

/** What a name refers to, following imports. */
function declarationOf(node: Node): Node | undefined {
  const symbol = node.getSymbol();
  const target = symbol?.isAlias() ? symbol.getAliasedSymbol() : symbol;
  return (target ?? symbol)?.getDeclarations()[0];
}
