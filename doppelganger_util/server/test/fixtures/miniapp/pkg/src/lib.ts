// A tiny app for the step recorder's test. go() calls helper(); unused() never runs.
export function go(): number {
  return helper() + 1;
}

export function helper(): number {
  return 41;
}

export function unused(): number {
  return 0;
}
