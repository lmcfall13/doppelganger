import type { RunOutput, StartStep } from './contracts';

// A Run adapter writes `{serverPort}` and `{clientPort}` where a port goes, since Doppelgänger
// decides the ports (one project runs at a time, on the same ones).

export interface Ports {
  server: number;
  client: number;
}

export const fillPorts = (text: string, ports: Ports): string => text.replaceAll('{serverPort}', String(ports.server)).replaceAll('{clientPort}', String(ports.client));

export function fillStep(step: StartStep, ports: Ports): StartStep {
  return {
    ...step,
    argv: step.argv.map((arg) => fillPorts(arg, ports)),
    ...(step.env ? { env: Object.fromEntries(Object.entries(step.env).map(([key, value]) => [key, fillPorts(value, ports)])) } : {}),
    ready: { ...(step.ready.url ? { url: fillPorts(step.ready.url, ports) } : {}), ...(step.ready.port ? { port: fillPorts(step.ready.port, ports) } : {}) },
  };
}

export function fillRun(run: RunOutput, ports: Ports): RunOutput {
  const storage = run.web?.storage ? { storage: Object.fromEntries(Object.entries(run.web.storage).map(([key, value]) => [key, fillPorts(value, ports)])) } : {};
  return { ...run, start: run.start.map((step) => fillStep(step, ports)), web: run.web ? { url: fillPorts(run.web.url, ports), ...storage } : null };
}

/** The port a started step listens on, once filled in: from `ready.port`, else from the port in `ready.url`. */
export function readyPort(step: StartStep): number | null {
  if (step.ready.port !== undefined && /^\d+$/.test(step.ready.port)) return Number(step.ready.port);
  if (step.ready.url) {
    try {
      const port = new URL(step.ready.url).port;
      return port ? Number(port) : null;
    } catch {
      return null;
    }
  }
  return null;
}
