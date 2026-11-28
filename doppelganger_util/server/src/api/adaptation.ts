import type { AdapterResult } from '@doppelganger/adapters';
import { AdaptationError, checkAdaptation, logChange, readLog } from '../adaptation';
import { FinishError, finish, readFinished } from '../adaptationFinish';
import { readInstall, runInstall } from '../adaptationInstall';
import { compareRuns, flakyTests, readRun, saveRun, summarizeRun, type RunSummary } from '../adaptationResults';
import { decidePlan, isApproved, PlanError, proposePlan, readPlan } from '../adaptationPlan';
import { importProject, readImportRecord } from '../importProject';
import { approvedHandoff, importHandoff } from '../handoff';
import { EnvError, keyStatus, setEnv } from '../projectEnv';
import { accuracyReport, type AdapterFacts } from '../importReport';
import type { Projects } from '../projects';
import { ProjectError } from '../projects';
import { ApiError, readObject, send, text, type Routes } from './common';

// Importing a project, and what was done to it (vault/Specs/Import Spec.md).
//
// POST /api/import            { url }: clone a GitHub repository into projects/, out of git. It is not opened
// GET  /api/adaptation        { imported: false } for a project that was not imported, else its plan, `testCount` (null until its Tests adapter works), its log of changes, and the check of it against its files
// POST /api/adaptation/log    { adapter, files, reason }: log one change (the agent's log_change)
// GET  /api/adaptation/plan   the plan the agent proposed, or null
// POST /api/adaptation/plan   { lines: [{ summary, details }] }: propose it (the agent's propose_adaptation)
// POST /api/adaptation/plan/approve | /cancel   the person's one Approve; the agent has no tool for it
// POST /api/adaptation/env       { name, value }: the person gives one key the app needs; the app restarts with it. A value is never sent back
// POST /api/adaptation/finish    { summary }: the agent says it is done (only when the work holds up)
// POST /api/adaptation/install   after Approve: run the Run adapter's install steps in the project's own folder
// POST /api/adaptation/baseline  run the project's own tests now, as the "before": only while nothing of the project has changed
// POST /api/adaptation/verify    run them again as the "after", and say whether the same tests give the same results
// GET  /api/adaptation/accuracy  what the app has, counted from its code, against what each adapter found

export function adaptationRoutes(options: {
  projects: Projects;
  projectsDir: string;
  projectDir: () => string;
  /** Runs the open project's Run adapter now. */
  runAdapter?: () => Promise<AdapterResult>;
  /** Runs all of the open project's tests through its Test results adapter. */
  runTests?: () => Promise<AdapterResult>;
  /** What the adapters found, for the accuracy table. */
  facts?: () => AdapterFacts;
  /** Called once the agent has finished, such as to start the app, which has its Run adapter now. */
  onFinished?: () => void | Promise<void>;
  /** Called after the person gives a key, so the app can start again with it. */
  onKeysChanged?: () => void | Promise<void>;
  allowLocal?: boolean;
}): Routes {
  return async ({ req, res, method, pathname, checkWrite, checkOrigin }) => {
    try {
      if (pathname === '/api/import' && method === 'POST') {
        checkWrite();
        const url = text(await readObject(req), 'url', true);
        const taken = new Set(options.projects.list().map((project) => project.slug));
        const imported = await importProject({ url: url!, projectsDir: options.projectsDir, taken, allowLocal: options.allowLocal });
        send(res, 201, { project: options.projects.adopt(imported.slug, imported.name), source: imported.record.source, commit: imported.record.commit, handoff: importHandoff(imported.name) });
        return true;
      }
      if ((pathname === '/api/adaptation' || pathname === '/api/adaptation/accuracy') && method === 'GET' && !readImportRecord(options.projectDir())) {
        // The open project was not imported. That is what most projects are, so it is an answer, not an error.
        send(res, 200, { imported: false });
        return true;
      }
      if (pathname === '/api/adaptation' && method === 'GET') {
        const dir = options.projectDir();
        const before = readRun(dir, 'before');
        const after = readRun(dir, 'after');
        send(res, 200, { plan: readPlan(dir), install: readInstall(dir), testCount: options.facts?.().tests ?? null, adapters: options.facts?.().statuses ?? [], keys: keyStatus(dir, options.facts?.().needs ?? []), finished: readFinished(dir), changes: readLog(dir), check: checkAdaptation(dir), tests: { before, after, ...(before && after ? { comparison: compareRuns(before, after) } : {}) } });
        return true;
      }
      if (pathname === '/api/adaptation/log' && method === 'POST') {
        checkWrite();
        const body = await readObject(req);
        send(res, 201, logChange(options.projectDir(), { adapter: body.adapter, files: body.files, reason: body.reason }));
        return true;
      }
      if (pathname === '/api/adaptation/plan' && method === 'GET') {
        send(res, 200, { plan: readPlan(options.projectDir()) });
        return true;
      }
      if (pathname === '/api/adaptation/plan' && method === 'POST') {
        checkWrite();
        send(res, 201, proposePlan(options.projectDir(), (await readObject(req)).lines));
        return true;
      }
      if ((pathname === '/api/adaptation/plan/approve' || pathname === '/api/adaptation/plan/cancel') && method === 'POST') {
        checkOrigin();
        const approving = pathname.endsWith('approve');
        // Approving also hands the agent its next job, so the person has nothing more to type.
        send(res, 200, { ...decidePlan(options.projectDir(), approving ? 'approved' : 'cancelled'), ...(approving ? { handoff: approvedHandoff() } : {}) });
        return true;
      }
      if (pathname === '/api/adaptation/accuracy' && method === 'GET') {
        send(res, 200, { rows: accuracyReport(options.projectDir(), options.facts?.() ?? { statuses: [] }) });
        return true;
      }
      if ((pathname === '/api/adaptation/baseline' || pathname === '/api/adaptation/verify') && method === 'POST') {
        checkOrigin();
        const dir = options.projectDir();
        const moment = pathname.endsWith('baseline') ? 'before' : 'after';
        if (!isApproved(dir)) throw new ApiError(409, 'Nothing is run until the person has approved the plan');
        if (moment === 'before' && checkAdaptation(dir).changed.length > 0) throw new ApiError(409, 'The project has already been changed, so this is no longer the "before". Run the baseline first');
        const before = readRun(dir, 'before');
        if (moment === 'after' && !before) throw new ApiError(409, 'There is no "before" yet: run the baseline first');
        const once = async (): Promise<RunSummary> => {
          const run = await options.runTests?.();
          if (!run || run.status !== 'ok') throw new ApiError(409, `The Test results adapter can't run the tests: ${run ? ('reason' in run ? run.reason : 'message' in run ? run.message : run.problems.join('; ')) : 'it is not available'}`);
          return summarizeRun((run.output as { results: Parameters<typeof summarizeRun>[0] }).results);
        };
        let summary = await once();
        // A test that fails on one run and passes on the next says nothing about the changes. So when a run has
        // failures (the before), or differs from the before (the after), it is repeated once, and the tests that
        // disagree with themselves are marked flaky and left out of the comparison, and told about.
        if (moment === 'before' && summary.failed > 0) summary = { ...summary, flaky: flakyTests(summary, await once()) };
        if (moment === 'after' && !compareRuns(before!, summary).same) summary = { ...summary, flaky: flakyTests(summary, await once()) };
        saveRun(dir, moment, summary);
        send(res, 200, moment === 'before' ? { moment, ...summary } : { moment, ...compareRuns(before!, summary), check: checkAdaptation(dir) });
        return true;
      }
      if (pathname === '/api/adaptation/env' && method === 'POST') {
        checkWrite();
        const dir = options.projectDir();
        if (!readImportRecord(dir)) throw new ApiError(409, 'This project was not imported');
        const body = await readObject(req);
        // Only a key the app's Run adapter says it needs: this is not a way to put any variable into the app.
        const names = new Set((options.facts?.().needs ?? []).map((need) => need.name));
        if (typeof body.name !== 'string' || !names.has(body.name)) throw new ApiError(400, `${String(body.name)} is not one of the keys this app needs`);
        setEnv(dir, body.name, body.value);
        void Promise.resolve(options.onKeysChanged?.()).catch((error) => console.error('after a key was given:', error));
        // The answer is the list of keys and whether each is set: never a value.
        send(res, 200, { keys: keyStatus(dir, options.facts?.().needs ?? []) });
        return true;
      }
      if (pathname === '/api/adaptation/finish' && method === 'POST') {
        checkWrite();
        const done = finish(options.projectDir(), (await readObject(req)).summary, options.facts?.().tests ?? null);
        // The answer does not wait for this, and a failure to start the app does not undo the finishing.
        void Promise.resolve(options.onFinished?.()).catch((error) => console.error('after finishing:', error));
        send(res, 200, done);
        return true;
      }
      if (pathname === '/api/adaptation/install' && method === 'POST') {
        checkOrigin();
        const dir = options.projectDir();
        if (!isApproved(dir)) throw new ApiError(409, 'Nothing is installed until the person has approved the plan');
        const run = await options.runAdapter?.();
        if (!run || run.status !== 'ok') throw new ApiError(409, `The Run adapter has no install steps yet: ${run ? ('reason' in run ? run.reason : 'message' in run ? run.message : run.problems.join('; ')) : 'it is not available'}`);
        send(res, 200, await runInstall(dir, (run.output as { install: { cwd: string; argv: string[] }[] }).install));
        return true;
      }
    } catch (error) {
      if (error instanceof AdaptationError || error instanceof ProjectError || error instanceof PlanError || error instanceof FinishError || error instanceof EnvError) throw new ApiError(error.status, error.message);
      throw error;
    }
    return false;
  };
}
