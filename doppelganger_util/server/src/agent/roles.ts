import path from 'node:path';

// The three agents (vault/Decisions/0040): one runtime, the Claude Agent SDK through the chat
// service in chat.ts, set up three ways. Each setup has its own plugin of skills, its own
// instructions, the files it may change and the tools it can't use, and its own conversations.
// What an agent may change is enforced in the chat service's canUseTool, not only asked for.
//
// - Design, on the Design tab: the phone app's frontend only, on build mode's fake data.
// - Build, in the Workstation: the whole app, after the person approves its plan (0033).
// - Test, in the Workstation: tests only.

export type AgentRole = 'design' | 'build' | 'test';
export const AGENT_ROLES: AgentRole[] = ['design', 'build', 'test'];

export interface AgentSetup {
  role: AgentRole;
  /** The local plugins that hold its skills. */
  plugins: string[];
  /** The skills it loads, as plugin:skill. */
  skills: string[];
  /** Added to Claude Code's system prompt. */
  append: string;
  /** Whether it may change a file, given relative to the app's folder with forward slashes. */
  canEdit(relative: string): boolean;
  /** Said when an edit outside its files is refused, naming who can make it. */
  editRefusal: string;
  /** Doppelgänger's tools it can't use, as mcp__server__tool. */
  denied: string[];
}

const DESIGN_FILES = /^(mobile|shared)\//;
const TEST_FILES = /(^|\/)(test|tests|__tests__)\/|\.test\.[cm]?[jt]sx?$/;

/** Each agent's setup, with plugins under Doppelgänger's server folder. */
export function agentSetups(serverDir: string): Record<AgentRole, AgentSetup> {
  const plugin = (name: string) => path.join(serverDir, name);
  return {
    design: {
      role: 'design',
      plugins: [plugin('design-plugin')],
      skills: ['doppelganger-design:mobile-design', 'doppelganger-design:frontend-design'],
      append: [
        "You are the Design agent on Doppelgänger's Design tab, working with the user on how the app in your working folder looks and feels.",
        'Use the mobile-design skill for every request, and the frontend-design skill it points to. You change the phone app\'s frontend only (mobile/ and the types in shared/), running on build mode\'s fake data. You never change the server: the Build agent builds that later, from a design brief the user approves.',
        "The doppelganger_build tools work on the project's screens, annotations, data map and design briefs, as the Design tab shows them.",
      ].join('\n'),
      canEdit: (relative) => DESIGN_FILES.test(relative) && !relative.includes('node_modules/'),
      editRefusal:
        'The Design agent changes only the phone app (mobile/) and the types in shared/. Server code is built by the Build agent in the Workstation, from a design brief: add a fake route in mobile/src/api/fake.ts instead, and list it in the brief.',
      denied: ['mcp__doppelganger__propose', 'mcp__doppelganger__cancel_proposal', 'mcp__doppelganger_build__set_brief_status'],
    },
    build: {
      role: 'build',
      plugins: [plugin('agent-plugin')],
      skills: ['doppelganger:doppelganger'],
      append: [
        "You are the Build agent in Doppelgänger's Workstation, on the app in your working folder. The user sees the app running, the graph of its server's functions, and the open feature's details and tests.",
        'Use the doppelganger skill for every request: it explains the tools, how to explain a feature, how to cite parts of the graph in your replies, and how to propose a change before writing code.',
        "The doppelganger_build tools work on the project's screens, as the Design tab shows them, and on the design briefs the Design agent hands you.",
      ].join('\n'),
      canEdit: () => true,
      editRefusal: '',
      denied: ['mcp__doppelganger_build__draft_brief'],
    },
    test: {
      role: 'test',
      plugins: [plugin('test-plugin')],
      skills: ['doppelganger-test:contract-tests'],
      append: [
        "You are the Test agent in Doppelgänger's Workstation, on the app in your working folder.",
        'Use the contract-tests skill for every request. You write and run tests; you never change the code they test. When a test fails, say what the code does wrong, and the Build agent fixes it.',
      ].join('\n'),
      canEdit: (relative) => TEST_FILES.test(relative) && !relative.includes('node_modules/'),
      editRefusal: 'The Test agent changes only test files. Say what the code does wrong instead, and the Build agent fixes it.',
      denied: [
        'mcp__doppelganger__propose',
        'mcp__doppelganger__cancel_proposal',
        'mcp__doppelganger_build__create_screen',
        'mcp__doppelganger_build__add_link',
        'mcp__doppelganger_build__draft_brief',
      ],
    },
  };
}
