import type { Database } from '../store/db';
import type { AgentRole } from './roles';

// Which agent each conversation is, and the files each agent changed (vault/Decisions/0040).
// All three agents run in the same folder, so Claude Code's own session list holds every
// agent's conversations; this keeps each agent's panel to its own. A conversation from before
// the agents were split has no record, and is the Build agent's.

export function createAgentRecords(db: Database, project: string) {
  const now = () => new Date().toISOString();
  const roleOf = (session: string) =>
    (db.prepare('SELECT role FROM agent_session WHERE project_id = ? AND session_id = ?').get(project, session) as { role: AgentRole } | undefined)?.role;

  return {
    roleOf,
    /** Whether a conversation is this agent's. */
    owns: (role: AgentRole, session: string) => (roleOf(session) ?? 'build') === role,
    remember(role: AgentRole, session: string) {
      db.prepare('INSERT INTO agent_session (project_id, session_id, role, created) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING').run(project, session, role, now());
    },
    edited(role: AgentRole, file: string) {
      db.prepare('INSERT INTO agent_edit (project_id, role, file, at) VALUES (?, ?, ?, ?)').run(project, role, file, now());
    },
    /** The files an agent changed since a time (ISO), each once, in the order first changed. */
    editsSince(role: AgentRole, since: string): string[] {
      const rows = db.prepare('SELECT file FROM agent_edit WHERE project_id = ? AND role = ? AND at > ? ORDER BY rowid').all(project, role, since) as { file: string }[];
      return [...new Set(rows.map((row) => row.file))];
    },
  };
}

export type AgentRecords = ReturnType<typeof createAgentRecords>;
