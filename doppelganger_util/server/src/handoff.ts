import { PROJECT_LAYOUT } from '@doppelganger/extractor';
import type { BuildMap, BuildScreen } from './screens';

// The message the Build tab sends the Workstation's agent when a person asks for a proposed
// screen or link to be built. It goes into the agent panel's conversation like any message,
// so the person sees it, and the agent works from it with the doppelganger skill: it chooses
// the part of the graph to work from, proposes, and writes code only after Approve
// (vault/Specs/Projects and Build Spec.md).

/** Asks the agent to build a proposed screen, with the proposed links to and from it. */
export function screenHandoff(project: string, map: BuildMap, screen: BuildScreen): string {
  const links = map.links.filter((link) => link.status === 'proposed' && (link.from === screen.name || link.to === screen.name));
  const built = map.screens.filter((other) => other.status === 'built');
  const titleOf = (name: string) => map.screens.find((other) => other.name === name)?.title ?? name;
  return [
    `Build the proposed screen "${screen.title}" in ${project}.`,
    '',
    `- Route name: ${screen.name}. Register it under exactly this name in ${PROJECT_LAYOUT.navigator}, so Build sees it as built.`,
    `- What it is for: ${purpose(screen)}`,
    links.length
      ? `- Links to build with it: ${links.map((link) => `${titleOf(link.from)} (${link.from}) opens ${titleOf(link.to)} (${link.to})`).join('; ')}.`
      : '- No links are drawn to or from it yet.',
    built.length ? `- Screens already built: ${built.map((other) => `${other.title} (${other.name})`).join(', ')}.` : '- No screens are built yet.',
    '',
    ...STEPS,
  ].join('\n');
}

/** Asks the agent to build a proposed link between two screens that are already built. */
export function linkHandoff(project: string, map: BuildMap, from: BuildScreen, to: BuildScreen): string {
  return [
    `Build the proposed link in ${project}: a button on "${from.title}" (${from.name}) that opens "${to.title}" (${to.name}), with navigation.navigate('${to.name}').`,
    '',
    `- What ${from.title} is for: ${purpose(from)}`,
    `- What ${to.title} is for: ${purpose(to)}`,
    '',
    ...STEPS,
  ].join('\n');
}

function purpose(screen: BuildScreen): string {
  if (screen.descriptionFrom === 'person') return `${screen.description} (written by the person, so it is the requirement)`;
  if (screen.descriptionFrom === 'generated') return `${screen.description} (a guess written earlier; check it with the person)`;
  return 'no description yet. Ask what it is for if that is not clear.';
}

const STEPS = [
  'Before you write any code:',
  '1. Choose what the graph should show for this work. If one feature already covers it, open it with show_feature. Otherwise call set_scope with the server functions this will use, or with no nodes if it starts from scratch.',
  '2. If it needs server functions or changes to them, propose them with propose over that feature or scope, and explain the plan. If it only touches the phone app, say what you will write instead.',
  'Then wait for me to approve. After that, write it: create_screen and add_link write a screen and a link from the template; then implement it, run check_types, and run the tests of anything you changed.',
];
