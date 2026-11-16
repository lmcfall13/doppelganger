import { Node, SyntaxKind, type CallExpression, type Expression, type JsxAttribute, type Project } from 'ts-morph';
import { loadClient, scanInteractions, type InteractionOptions } from './interactions';
import { findEntryNode } from './queries';
import type { ClientEdgeKind, ClientNode, ClientPath, Graph, Interaction, InteractionRoutes, RouteProblem } from './schema';

// Finds which server routes an interaction can reach, and which named function it
// runs, from the source alone. Interactions that run the same named function are
// one feature, keyed by that function: file#Owner.name.
// From the element's handler it follows calls, props passed by a parent, values
// shared through a context, and state: setting state runs the effects that depend
// on it. It stops at a request written as request('METHOD', path).
//
// Variables are tracked by what they refer to, never by name. Anything it can't read
// comes back in `unresolved`, and is never guessed. When a value can't be determined,
// the route counts: a subgraph is everything an interaction can reach.
//
// On the way it records the client path: each function it walks, the state it sets,
// the effects that state runs, the screens it navigates to and the requests it makes.

export interface RouteOptions extends InteractionOptions {
  /** The process graph. A route has to match a handler's `entry`. */
  graph: Graph;
}

const VERBS = /^(GET|POST|PUT|PATCH|DELETE)$/;

export function findRoutes(options: RouteOptions): InteractionRoutes[] {
  const { project, appRoot } = loadClient(options);
  const finder = new RouteFinder(project, appRoot, options.graph);
  return scanInteractions(project, appRoot).map(({ interaction, attribute }) => {
    const initializer = attribute.getInitializer();
    const handler = initializer && Node.isJsxExpression(initializer) ? initializer.getExpression() : undefined;
    const found = handler ? finder.from(handler, interaction) : { routes: [], unresolved: [], client: eventOnly(interaction) };
    return { ...interaction, handler: handler ? finder.handlerKey(handler) : null, ...found };
  });
}

class RouteFinder {
  // A variable's reference to everything that depends on it.
  private readonly hooks = new Map<Node, CallExpression[]>();
  // A context's member, such as AuthState.signIn, to the value its provider gives it.
  private readonly memberValues = new Map<Node, Node>();
  // A variable placed in a provider's value to the member it becomes.
  private readonly exposedAs = new Map<Node, Node>();
  // A context's member to the variables that read it: const { token } = useAuth().
  private readonly consumers = new Map<Node, Node[]>();
  // A component to the places it is rendered.
  private readonly renders = new Map<Node, Node[]>();

  private routes = new Set<string>();
  private unresolved = new Map<string, RouteProblem>();
  private seen = new Set<string>();
  private readonly nulls = new Set<Node>();

  // The client path being recorded, and the node whose code is being walked.
  private path: ClientPath = { nodes: {}, edges: [] };
  private edgeKeys = new Set<string>();
  private current = '';
  // Functions whose calls belong to the node already being walked: the handler written
  // inline on the element, and an effect's callback.
  private readonly inline = new Set<Node>();

  constructor(
    private readonly project: Project,
    private readonly appRoot: string,
    private readonly graph: Graph,
  ) {
    for (const sourceFile of project.getSourceFiles()) {
      for (const call of sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)) this.indexHook(call);
      for (const attribute of sourceFile.getDescendantsOfKind(SyntaxKind.JsxAttribute)) this.indexProvider(attribute);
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

  from(handler: Expression, interaction: Interaction) {
    this.routes = new Set();
    this.unresolved = new Map();
    this.seen = new Set();
    this.nulls.clear();
    this.path = eventOnly(interaction);
    this.edgeKeys = new Set();
    this.current = interaction.key;
    this.inline.clear();
    if (Node.isArrowFunction(handler) || Node.isFunctionExpression(handler)) this.inline.add(handler);
    this.value(handler);
    return { routes: [...this.routes].sort(), unresolved: [...this.unresolved.values()], client: this.path };
  }

  private addNode(id: string, node: ClientNode) {
    if (!this.path.nodes[id]) this.path.nodes[id] = node;
  }

  private addEdge(from: string, to: string, kind: ClientEdgeKind) {
    const key = `${from}>${to}>${kind}`;
    if (from === to || this.edgeKeys.has(key)) return;
    this.edgeKeys.add(key);
    this.path.edges.push({ from, to, kind });
  }

  private fileOf(node: Node): string {
    return node.getSourceFile().getFilePath().slice(this.appRoot.replace(/\\/g, '/').length + 1);
  }

  /** The names of the functions and classes around a node, outermost first. */
  private ownersOf(node: Node): string[] {
    return node
      .getAncestors()
      .map((ancestor) =>
        Node.isFunctionDeclaration(ancestor) || Node.isClassDeclaration(ancestor) || Node.isMethodDeclaration(ancestor) || (Node.isVariableDeclaration(ancestor) && !!ancestor.getInitializer())
          ? ancestor.getName()
          : undefined,
      )
      .filter((name): name is string => !!name)
      .reverse();
  }

  /**
   * The client-path node for a function being walked, or null when its calls belong to
   * the current node (an inline handler, an effect's callback, or a call with no function).
   */
  private functionNode(node: Node): string | null {
    if (this.inline.has(node)) return null;
    let named: Node | undefined;
    if (Node.isFunctionDeclaration(node) || Node.isMethodDeclaration(node)) named = node;
    else if (Node.isArrowFunction(node) || Node.isFunctionExpression(node) || Node.isCallExpression(node)) {
      const holder = node.getParent();
      if (Node.isVariableDeclaration(holder)) named = holder;
      else if (Node.isCallExpression(node)) return null;
    } else return null;
    const qualified = named ? this.qualifiedName(named) : null;
    const id = qualified ?? `${this.fileOf(node)}#${this.ownersOf(node).join('.')}/function@${node.getStartLineNumber()}`;
    // A function written inline where a parent renders this component: name it by its prop, onGo={…}.
    const holder = node.getParent();
    const prop = Node.isJsxExpression(holder) && Node.isJsxAttribute(holder.getParent()) ? (holder.getParent() as JsxAttribute).getNameNode().getText() : null;
    const label = qualified ? qualified.slice(qualified.indexOf('#') + 1).split('.').pop()! : prop ? `${prop}={…}` : 'anonymous function';
    this.addNode(id, { kind: 'function', label, file: this.fileOf(node), lines: [node.getStartLineNumber(), node.getEndLineNumber()] });
    return id;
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
        const value = member && this.memberValues.get(member);
        if (value) this.functionsOf(value, out, seen);
        else out.add(node);
      }
    } else if (Node.isMethodSignature(node) || Node.isPropertySignature(node)) {
      const value = this.memberValues.get(node);
      if (value) this.functionsOf(value, out, seen);
      else out.add(node);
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

  /** The values a component's prop is given wherever the component is rendered. */
  private propValues(fn: Node, name: string): Node[] {
    const component = Node.isArrowFunction(fn) || Node.isFunctionExpression(fn) ? fn.getParent() : fn;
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
        this.memberValues.set(member, local);
        this.exposedAs.set(local, member);
      } else {
        const initial = property.getInitializer();
        if (!initial) continue;
        this.memberValues.set(member, initial);
        const local = declarationOf(initial);
        if (local) this.exposedAs.set(local, member);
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
      this.value(node.getInitializer());
    } else if (Node.isBindingElement(node)) {
      this.binding(node);
    } else if (Node.isMethodSignature(node) || Node.isPropertySignature(node)) {
      this.value(this.memberValues.get(node));
    } else if (Node.isIdentifier(node) || Node.isPropertyAccessExpression(node)) {
      this.reference(node);
    }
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
      // const { signIn } = useAuth(): whatever the provider gives that member.
      const member = owner.getInitializer()?.getType().getNonNullableType().getProperty(name)?.getDeclarations()[0];
      if (member) this.value(this.memberValues.get(member));
    }
  }

  private prop(fn: Node, name: string) {
    const component = Node.isArrowFunction(fn) || Node.isFunctionExpression(fn) ? fn.getParent() : fn;
    for (const element of this.renders.get(component) ?? []) {
      if (!Node.isJsxOpeningElement(element) && !Node.isJsxSelfClosingElement(element)) continue;
      const attribute = element.getAttribute(name);
      if (!attribute || !Node.isJsxAttribute(attribute)) continue;
      const initializer = attribute.getInitializer();
      if (initializer && Node.isJsxExpression(initializer)) this.value(initializer.getExpression());
    }
  }

  private walk(node: Node) {
    // The edge is recorded on every visit, so a function two callers reach shows both.
    const id = this.functionNode(node);
    if (id) this.addEdge(this.current, id, 'calls');

    const known = [...this.nulls].map((item) => item.getPos()).sort().join(',');
    const visit = `${node.getSourceFile().getFilePath()}:${node.getPos()}:${known}`;
    if (this.seen.has(visit)) return;
    this.seen.add(visit);

    const caller = this.current;
    if (id) this.current = id;
    const calls = node.getDescendantsOfKind(SyntaxKind.CallExpression);
    if (Node.isCallExpression(node)) calls.unshift(node);
    for (const call of calls) {
      if (this.neverRuns(call)) continue;
      if (this.request(call)) continue;
      if (this.setter(call)) continue;
      if (this.navigate(call)) continue;
      this.reference(call.getExpression());
      // A function handed over by name, such as setTimeout(save).
      for (const argument of call.getArguments()) {
        if (Node.isIdentifier(argument) && argument.getType().getCallSignatures().length > 0) this.reference(argument);
      }
    }
    this.current = caller;
  }

  /** navigation.navigate('Name'): opening another screen. Returns true if this call is one. */
  private navigate(call: CallExpression): boolean {
    const callee = call.getExpression();
    if (!Node.isPropertyAccessExpression(callee) || callee.getName() !== 'navigate') return false;
    const target = call.getArguments()[0];
    const name = target && (Node.isStringLiteral(target) || Node.isNoSubstitutionTemplateLiteral(target)) ? target.getLiteralText() : null;
    if (!name) return false;
    const id = `navigate:${name}`;
    this.addNode(id, { kind: 'navigate', label: name, file: '', lines: [call.getStartLineNumber(), call.getStartLineNumber()] });
    this.addEdge(this.current, id, 'navigates');
    return true;
  }

  /** Reads request('METHOD', path). Returns true if this call is a request of any kind. */
  private request(call: CallExpression): boolean {
    const callee = call.getExpression().getText();
    if (callee === 'fetch' || /^axios(\.|$)/.test(callee)) {
      this.problem(call, 'A direct request the route finder cannot read yet');
      return true;
    }
    const [method, path] = call.getArguments();
    if (!method || !path || !Node.isStringLiteral(method) || !VERBS.test(method.getLiteralText())) return false;

    let concrete: string | undefined;
    if (Node.isStringLiteral(path) || Node.isNoSubstitutionTemplateLiteral(path)) {
      concrete = path.getLiteralText();
    } else if (Node.isTemplateExpression(path)) {
      // `/todos/${id}`: the id is data, so any segment stands in for it.
      concrete = path.getHead().getLiteralText() + path.getTemplateSpans().map((span) => `x${span.getLiteral().getLiteralText()}`).join('');
    }
    if (concrete === undefined) {
      this.problem(call, 'The path is not written in the code');
      return true;
    }
    const found = findEntryNode(this.graph, method.getLiteralText(), concrete);
    const entry = found && this.graph.nodes[found.id].entry;
    if (entry) {
      this.routes.add(entry);
      const id = `request:${entry}`;
      this.addNode(id, { kind: 'request', label: entry, file: '', lines: [call.getStartLineNumber(), call.getStartLineNumber()], route: entry });
      this.addEdge(this.current, id, 'requests');
    } else this.problem(call, `No handler serves ${method.getLiteralText()} ${concrete}`);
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

    const state = elements[0];
    const stateId = `${this.fileOf(state)}#${this.ownersOf(state).join('.')}/state:${state.getName()}`;
    this.addNode(stateId, { kind: 'state', label: state.getName(), file: this.fileOf(state), lines: [state.getStartLineNumber(), state.getStartLineNumber()] });
    this.addEdge(this.current, stateId, 'sets');

    const before = [...this.nulls];
    for (const variable of flow) {
      if (isNull) this.nulls.add(variable);
      else this.nulls.delete(variable);
    }
    const caller = this.current;
    for (const effect of effects) {
      const effectId = `${this.fileOf(effect)}#${this.ownersOf(effect).join('.')}/effect@${effect.getStartLineNumber()}`;
      this.addNode(effectId, { kind: 'effect', label: effect.getExpression().getText().replace(/^React\./, ''), file: this.fileOf(effect), lines: [effect.getStartLineNumber(), effect.getEndLineNumber()] });
      this.addEdge(stateId, effectId, 'runs');
      const callback = effect.getArguments()[0];
      if (callback) this.inline.add(callback);
      this.current = effectId;
      this.value(callback);
    }
    this.current = caller;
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

/** A path that holds only the interaction it starts from. */
function eventOnly(interaction: Interaction): ClientPath {
  return {
    nodes: {
      [interaction.key]: { kind: 'event', label: `${interaction.name} · ${interaction.event}`, file: interaction.file, lines: [interaction.line, interaction.line] },
    },
    edges: [],
  };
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
