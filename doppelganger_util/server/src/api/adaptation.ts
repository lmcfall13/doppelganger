import { AdaptationError, checkAdaptation, logChange, readLog } from '../adaptation';
import { importProject } from '../importProject';
import type { Projects } from '../projects';
import { ProjectError } from '../projects';
import { ApiError, readObject, send, text, type Routes } from './common';

// Importing a project, and what was done to it (vault/Specs/Import Spec.md).
//
// POST /api/import            { url }: clone a GitHub repository into projects/, out of git. It is not opened
// GET  /api/adaptation        the open imported project's log of changes, and the check of it against its files
// POST /api/adaptation/log    { adapter, files, reason }: log one change (the agent's log_change)

export function adaptationRoutes(options: { projects: Projects; projectsDir: string; projectDir: () => string; allowLocal?: boolean }): Routes {
  return async ({ req, res, method, pathname, checkWrite }) => {
    try {
      if (pathname === '/api/import' && method === 'POST') {
        checkWrite();
        const url = text(await readObject(req), 'url', true);
        const taken = new Set(options.projects.list().map((project) => project.slug));
        const imported = await importProject({ url: url!, projectsDir: options.projectsDir, taken, allowLocal: options.allowLocal });
        send(res, 201, { project: options.projects.adopt(imported.slug, imported.name), source: imported.record.source, commit: imported.record.commit });
        return true;
      }
      if (pathname === '/api/adaptation' && method === 'GET') {
        const dir = options.projectDir();
        send(res, 200, { changes: readLog(dir), check: checkAdaptation(dir) });
        return true;
      }
      if (pathname === '/api/adaptation/log' && method === 'POST') {
        checkWrite();
        const body = await readObject(req);
        send(res, 201, logChange(options.projectDir(), { adapter: body.adapter, files: body.files, reason: body.reason }));
        return true;
      }
    } catch (error) {
      if (error instanceof AdaptationError || error instanceof ProjectError) throw new ApiError(error.status, error.message);
      throw error;
    }
    return false;
  };
}
