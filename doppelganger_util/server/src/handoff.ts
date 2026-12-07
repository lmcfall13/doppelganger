import { PROJECT_LAYOUT } from '@doppelganger/extractor';
import type { Annotation } from './annotations';
import type { DesignBrief } from './briefs';
import type { DataKind } from './dataFlow';
import type { BuildMap, BuildScreen } from './screens';

// The messages one agent's work is handed over with (vault/Decisions/0040). Each goes into an
// agent panel's conversation like any message, so the person sees it.
// - The Design tab sends the Design agent a drawn screen, a recorded link or a screen's
//   annotations to design, on the frontend only, on fake data.
// - A design brief goes to the Build agent, which proposes the server side over the graph and
//   writes it only after Approve (0033), then to the Test agent, which checks it.

/** Asks the agent to build a proposed screen, with the links recorded to and from it. */
export function screenHandoff(project: string, map: BuildMap, screen: BuildScreen): string {
  const links = map.links.filter((link) => link.from === screen.name || link.to === screen.name);
  const built = map.screens.filter((other) => other.status === 'built');
  const titleOf = (name: string) => map.screens.find((other) => other.name === name)?.title ?? name;
  return [
    `Design the proposed screen "${screen.title}" in ${project}.`,
    '',
    `- Route name: ${screen.name}. Register it under exactly this name in ${PROJECT_LAYOUT.navigator}, so Build sees it as built.`,
    `- What it is for: ${purpose(screen)}`,
    ...designNotes(screen),
    links.length
      ? `- Links to build with it: ${links.map((link) => linkText(link, titleOf)).join('; ')}.`
      : '- No links are recorded to or from it yet.',
    built.length ? `- Screens already built: ${built.map((other) => `${other.title} (${other.name})`).join(', ')}.` : '- No screens are built yet.',
    ...dataLines(map, screen.name),
    ...annotationLines(map, screen.name),
    '',
    ...DESIGN_STEPS,
  ].join('\n');
}

/** Asks the agent to make the changes a person asked for in the annotations on a screen. */
export function notesHandoff(project: string, map: BuildMap, screen: BuildScreen): string {
  return [
    `Change the ${screen.status} screen "${screen.title}" (${screen.name}) in ${project}, as the annotations drawn on it ask.`,
    '',
    `- What it is for: ${purpose(screen)}`,
    ...designNotes(screen),
    ...annotationLines(map, screen.name),
    '',
    'When one is done, mark it addressed with mark_annotation_addressed and say in reply what you changed. Only the person resolves them.',
    '',
    ...DESIGN_STEPS,
  ].join('\n');
}

/** The open annotations on a screen: where each sits on the phone's screen, and what it asks for. */
function annotationLines(map: BuildMap, screen: string): string[] {
  const open = map.annotations.filter((note) => note.screen === screen && note.status === 'open');
  if (!open.length) return [];
  return ['- Annotations drawn on it (positions are fractions of the screen, from the top left):', ...open.map((note) => `  - ${note.id}, ${where(note)}: ${note.text || '(no note)'}`)];
}

function where(note: Annotation): string {
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  if (note.kind === 'comment') return `a comment at ${pct(note.x)} across, ${pct(note.y)} down`;
  const area = `${pct(note.x)} across, ${pct(note.y)} down, ${pct(note.w)} wide and ${pct(note.h)} tall`;
  return note.kind === 'box' ? `a box at ${area}` : `a sketch over ${area}`;
}

/** Asks the agent to build a recorded link between two screens that are already built. */
export function linkHandoff(project: string, map: BuildMap, from: BuildScreen, to: BuildScreen): string {
  return [
    `Design the link in ${project}: a button on "${from.title}" (${from.name}) that opens "${to.title}" (${to.name}), with navigation.navigate('${to.name}').`,
    '',
    ...howLine(map, from.name, to.name),
    `- What ${from.title} is for: ${purpose(from)}`,
    `- What ${to.title} is for: ${purpose(to)}`,
    ...carried(map, from.name, to.name),
    '',
    ...DESIGN_STEPS,
  ].join('\n');
}

const KIND: Record<DataKind, string> = { link: 'passed when a screen opens', app: 'kept app-wide', server: 'loaded from the server' };

/** What the screen needs and provides, and where each comes from or goes (vault/Decisions/0037). */
function dataLines(map: BuildMap, node: string): string[] {
  const screen = map.screens.find((other) => other.name === node);
  const label = (item: string) => {
    const found = map.data.find((data) => data.name === item);
    return found ? `${item} (${KIND[found.kind]}${found.description ? `: ${found.description}` : ''})` : item;
  };
  const titleOf = (name: string) => map.screens.find((other) => other.name === name)?.title ?? name;
  const needs = (screen?.needs ?? []).map((item) => {
    const from = map.wires.filter((wire) => wire.item === item && wire.to === node).map((wire) => titleOf(wire.from));
    return `${label(item)}, ${from.length ? `from ${from.join(' and ')}` : 'which nothing provides yet'}`;
  });
  const provides = (screen?.provides ?? []).map((item) => {
    const to = map.wires.filter((wire) => wire.item === item && wire.from === node).map((wire) => titleOf(wire.to));
    return `${label(item)}${to.length ? `, to ${to.join(' and ')}` : ''}`;
  });
  // The gates and scopes it sits in (vault/Decisions/0038): the area items it needs.
  const areas = (screen?.needs ?? []).flatMap((item) => {
    const found = map.data.find((data) => data.name === item && data.area);
    if (!found) return [];
    const by = map.screens.filter((other) => other.provides.includes(item)).map((other) => other.title);
    return [`${found.area === 'gate' ? 'behind the gate' : 'inside the scope'} "${found.condition}" (${item}${by.length ? `, set by ${by.join(' and ')}` : ', which no screen sets yet'})`];
  });
  return [
    ...(areas.length ? [`- It sits ${areas.join(', and ')}.${areas.some((line) => line.startsWith('behind')) ? ' It must not be reachable unless the gate holds.' : ''}`] : []),
    needs.length ? `- Data it needs: ${needs.join('; ')}.` : '- No data is recorded as needed yet.',
    provides.length ? `- Data it provides: ${provides.join('; ')}.` : '- No data is recorded as provided yet.',
  ];
}

/** The data wired between the two ends of a link. */
function carried(map: BuildMap, from: string, to: string): string[] {
  const items = map.wires.filter((wire) => (wire.from === from && wire.to === to) || (wire.from === to && wire.to === from));
  return items.length ? [`- Data recorded between them: ${items.map((wire) => `${wire.item} from ${wire.from} to ${wire.to}`).join('; ')}.`] : [];
}

/** A link, with how it opens its screen, and whether it is only suggested. */
function linkText(link: BuildMap['links'][number], titleOf: (name: string) => string): string {
  return `${titleOf(link.from)} (${link.from}) opens ${titleOf(link.to)} (${link.to})${link.how ? ` with ${link.how}` : ''}${link.suggested ? ' (suggested, not accepted yet)' : ''}`;
}

function howLine(map: BuildMap, from: string, to: string): string[] {
  const link = map.links.find((each) => each.from === from && each.to === to);
  return link?.how ? [`- How it opens: ${link.how}`] : [];
}

/**
 * Asks the Design agent where and how people get to a screen: which screens open it, and with
 * what control, as suggested links the person accepts or dismisses on the Design tab.
 */
export function navigationHandoff(project: string, map: BuildMap, screen: BuildScreen): string {
  const titleOf = (name: string) => map.screens.find((other) => other.name === name)?.title ?? name;
  const into = map.links.filter((link) => link.to === screen.name);
  const others = map.screens.filter((other) => other.name !== screen.name && other.status !== 'gone');
  return [
    `Suggest where and how people get to "${screen.title}" (${screen.name}) in ${project}: which screens open it, and with what.`,
    '',
    `- What it is for: ${purpose(screen)}`,
    ...designNotes(screen),
    into.length ? `- Already recorded: ${into.map((link) => linkText(link, titleOf)).join('; ')}.` : '- Nothing opens it yet.',
    others.length
      ? `- The other screens: ${others.map((other) => `${other.title} (${other.name}, ${other.status}): ${other.description || 'no description'}`).join('; ')}.`
      : '- It is the only screen.',
    '',
    'Use the mobile-design skill. For each screen a person would really open it from, call suggest_link with from, to and how: the control (a button, a row in a list, a tab, a menu item, a link in a message) and where it sits on that screen. Suggest the few ways people would look for it, not every screen, and say in your reply why each one.',
    "Don't change any code yet. The person accepts or dismisses each suggestion on the Design tab; then design the accepted ones.",
  ].join('\n');
}

/** How the person wants the screen to look and feel, which the Design agent works to. */
function designNotes(screen: BuildScreen): string[] {
  return screen.designNotes ? [`- Design notes from the person (follow them, and ask before going against one): ${screen.designNotes}`] : [];
}

function purpose(screen: BuildScreen): string {
  if (screen.descriptionFrom === 'person') return `${screen.description} (written by the person, so it is the requirement)`;
  if (screen.descriptionFrom === 'generated') return `${screen.description} (a guess written earlier; check it with the person)`;
  return 'no description yet. Ask what it is for if that is not clear.';
}

/** How the Design agent works on what the Design tab hands it: the frontend only, on fakes. */
const DESIGN_STEPS = [
  'Use the mobile-design skill, and the frontend-design skill it points to. Change the frontend only (mobile/ and the types in shared/), never the server.',
  '1. If this changes how the app looks, give me the design plan first (palette, type, layout and the one distinctive thing), and wait for my yes.',
  '2. Then change the screens. create_screen and add_link write a screen and a link from the template. Keep every screen registered in build mode (mobile/src/buildMode.ts).',
  '3. Where a screen needs data the app doesn\'t have, add a client function in mobile/src/api/client.ts and a fake for its route in mobile/src/api/fake.ts. Don\'t build the server side: the Build agent builds it later, from a design brief.',
  '4. Run check_types, and tell me what changed on which screen, so I can check it in the phone.',
  'Keep the data map true as you go (propose_data_item, record_data_use, wire_data). When the design is ready, draft a brief with draft_brief: the screens it covers, and for each fake route no server route answers yet, what it takes and returns and why.',
];

/** How the Build agent works from a design brief, or anything else in the Workstation. */
const STEPS = [
  'Before you write any code:',
  '1. Choose what the graph should show for this work. If one feature already covers it, open it with show_feature. Otherwise call set_scope with the server functions this will use, or with no nodes if it starts from scratch.',
  '2. If it needs server functions or changes to them, propose them with propose over that feature or scope, and explain the plan. If it only touches the phone app, say what you will write instead.',
  'Then wait for me to approve. After that, write it: create_screen and add_link write a screen and a link from the template; then implement it, run check_types, and run the tests of anything you changed.',
  'Keep build mode working (mobile/src/buildMode.ts): register the screen even in states that hide it when BUILD_MODE is true, and add a fake to mobile/src/api/fake.ts for every route you add, so Build\'s phone can show it with fake data.',
  'As you build, keep Build\'s data map true to the code: record the data items it passes or keeps (propose_data_item), what each screen needs and provides (record_data_use), and a wire from the screen that provides each item to each screen that needs it (wire_data).',
];

/** The first message after an import: the agent reads the project and proposes a plan, then waits. The person typed nothing. */
export function importHandoff(name: string): string {
  return [
    `I just imported ${name}. Adapt it to Doppelgänger.`,
    '',
    'Use the adapt skill. Read the project first: you can read it now, but you cannot change anything until I approve. Then call propose_adaptation with a few plain lines, and wait for my approval.',
  ].join('\n');
}

/** The message after the person approves: the agent carries the whole plan out, in order, without asking again. */
export function approvedHandoff(): string {
  return [
    'I approved your plan. Carry it out now, in this order, without asking me again:',
    '',
    '1. Write the Run adapter and list it in adapters.json.',
    '2. Call install_project (it installs what the Run adapter lists, which the plan told me about).',
    '3. If the project has tests, write its Tests and Test results adapters, then call check_tests with "before". Do this before you change any test.',
    '4. Write the other adapters. Run each with run_adapter and check it against your own count of the code. Log every change with log_change.',
    '5. If you number tests, do it now, and log it. Then call check_tests with "after".',
    '6. Call adaptation_status and fix anything it reports.',
    '7. Call finish_adaptation with a few plain sentences on what you did and what could not be read exactly.',
  ].join('\n');
}

/** Hands a design brief to the Build agent: build what the design needs from the server. */
export function briefHandoff(project: string, map: BuildMap, brief: DesignBrief): string {
  const titleOf = (name: string) => map.screens.find((other) => other.name === name)?.title ?? name;
  return [
    `Build design brief ${brief.id}, "${brief.title}", in ${project}. The Design agent designed the frontend on fake data, and I approved it. Build the server side it needs, and connect the screens to it.`,
    '',
    ...(brief.summary ? [`- What it is: ${brief.summary}`] : []),
    brief.screens.length ? `- Screens: ${brief.screens.map((name) => `${titleOf(name)} (${name})`).join(', ')}.` : '- No screens are named.',
    ...contractLines(brief),
    brief.files.length ? `- Files the Design agent changed: ${brief.files.join(', ')}.` : '- No files are recorded as changed by the Design agent.',
    ...(brief.limits ? [`- What the Design agent couldn't do on the frontend alone: ${brief.limits}`] : []),
    ...brief.screens.flatMap((name) => dataLines(map, name).map((line) => line.replace(/^- /, `- ${titleOf(name)}: `))),
    '',
    'Keep the design as it is. If it can\'t work as drawn (a list that needs paging, an error the screen has no place for), add an annotation on that screen with add_annotation saying why, set the brief to needs_design with set_brief_status, and stop.',
    'Make each route take and return what its fake does, and leave the fakes in mobile/src/api/fake.ts as they are: the Design tab still runs on them.',
    `When it's built and its tests pass, set brief ${brief.id} to testing with set_brief_status.`,
    '',
    ...STEPS,
  ].join('\n');
}

/** Hands a built brief to the Test agent: check the real routes against the fakes. */
export function testHandoff(project: string, brief: DesignBrief): string {
  return [
    `Test design brief ${brief.id}, "${brief.title}", in ${project}. The Build agent says its server side is built.`,
    '',
    ...contractLines(brief),
    '',
    'Use the contract-tests skill. For each route, write a test that the real route takes and returns the same shapes as its fake in mobile/src/api/fake.ts, then run the app\'s tests with run_tests.',
    `If they pass, set brief ${brief.id} to done with set_brief_status. If not, set it back to building with a note saying what the code does wrong; the Build agent fixes it. Change only test files.`,
  ].join('\n');
}

function contractLines(brief: DesignBrief): string[] {
  if (!brief.routes.length) return ['- The contract is empty: every fake route already has a server route.'];
  return [
    '- The contract, the routes the design needs from the server (each is faked in mobile/src/api/fake.ts):',
    ...brief.routes.map((route) => {
      const parts = [route.takes && `takes ${route.takes}`, route.returns && `returns ${route.returns}`, route.why && `for ${route.why}`].filter(Boolean);
      return `  - ${route.route}${parts.length ? `: ${parts.join('; ')}` : ': read its fake for what it takes and returns'}`;
    }),
  ];
}
