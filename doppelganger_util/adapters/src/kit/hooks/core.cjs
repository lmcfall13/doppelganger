// The recorder both hooks share: it says which of the app's functions ran during each test, from V8's
// own coverage counters, read straight from the test process (vault/Decisions/0021). It is plain
// CommonJS because Jest and Vitest load it into their own test processes, from a folder Doppelgänger
// copies it to, and it can't be built there.
//
// Exact or not at all: a function is credited only if the source map says where it starts in the
// original code and the original code really starts a function there. Babel wraps `async` functions
// in helpers that map to a neighbouring line, and crediting those would be a guess.
const fs = require('fs');
const path = require('path');
const inspector = require('inspector');
const { fileURLToPath } = require('url');

/** A script's file, from its address. (The address's own path is `/C:/…` on Windows, which is not a file there.) */
const fileOf = (url) => (url.startsWith('file:') ? fileURLToPath(url) : url);

/** What the original source looks like where a function starts: `function`, `async`, `(`, `name(`, `name =>`, `name = function`. */
const STARTS_A_FUNCTION = /^(?:async\b|function\b|\(|[A-Za-z_$][\w$]*\s*(?:\(|=>|=\s*(?:async\b|function\b|\()|:\s*(?:async\b|function\b|\()))/;

exports.createRecorder = function createRecorder({ appRoot, out, traceMapping }) {
  const { TraceMap, originalPositionFor } = require(traceMapping);
  const root = fs.realpathSync(appRoot);
  const session = new inspector.Session();
  session.connect();
  const post = (method, params) => new Promise((resolve, reject) => session.post(method, params, (error, result) => (error ? reject(error) : resolve(result))));

  const scripts = new Map();
  async function scriptOf(id, url) {
    let script = scripts.get(id);
    if (!script) {
      const { scriptSource } = await post('Debugger.getScriptSource', { scriptId: id });
      let map = null;
      const inline = [...scriptSource.matchAll(/\/\/# sourceMappingURL=data:application\/json;(?:charset=utf-8;)?base64,([A-Za-z0-9+/=]+)/g)].at(-1);
      if (inline) map = new TraceMap(JSON.parse(Buffer.from(inline[1], 'base64').toString()));
      else {
        const ref = [...scriptSource.matchAll(/\/\/# sourceMappingURL=(\S+)/g)].at(-1);
        if (ref && fs.existsSync(ref[1])) map = new TraceMap(JSON.parse(fs.readFileSync(ref[1], 'utf8')));
      }
      let file = fileOf(url);
      try {
        file = fs.realpathSync.native(file);
      } catch {}
      // Where the code ends, before the source-map comment a transform leaves after it.
      const bodyLength = scriptSource.replace(/(\n\/\/# sourceMappingURL=[^\n]*)+\s*$/, '').length;
      script = { code: scriptSource, map, file, bodyLength };
      scripts.set(id, script);
    }
    return script;
  }

  const originals = new Map();
  const linesOf = (file) => {
    let lines = originals.get(file);
    if (!lines) {
      try {
        lines = fs.readFileSync(file, 'utf8').split('\n');
      } catch {
        lines = [];
      }
      originals.set(file, lines);
    }
    return lines;
  };

  /** The app's code: inside the project, and not packages, tests, mocks, nor Doppelgänger's own files. */
  const isApp = (file) =>
    file.startsWith(root + path.sep) &&
    !file.split(path.sep).join('/').includes('/node_modules/') &&
    !file.split(path.sep).join('/').includes('/.doppelganger/') &&
    !/(^|\/)(__tests__|__mocks__|tests?)\//.test(path.relative(root, file).split(path.sep).join('/')) &&
    !/\.(test|spec)\.[cm]?[jt]sx?$/.test(file);

  async function take() {
    const coverage = await post('Profiler.takePreciseCoverage');
    const ran = [];
    let unmapped = 0;
    const problems = [];
    for (const entry of coverage.result) {
      const url = entry.url;
      if (!url || url.startsWith('node:')) continue;
      const abs = fileOf(url);
      let real = abs;
      try {
        real = fs.realpathSync.native(abs);
      } catch {}
      if (!isApp(real)) continue;
      const counted = entry.functions.filter((fn) => fn.ranges[0] && fn.ranges[0].count > 0);
      if (!counted.length) continue;
      const script = await scriptOf(entry.scriptId, url);
      for (const fn of counted) {
        const { startOffset, endOffset, count } = fn.ranges[0];
        // The function Vite and Jest wrap around a whole file runs once per file and is not the app's: it spans the entire script.
        if (!fn.functionName && endOffset >= script.bodyLength - 1) continue;
        const before = script.code.slice(0, startOffset);
        const line = before.split('\n').length;
        const column = startOffset - before.lastIndexOf('\n') - 1;
        if (!script.map) {
          unmapped++;
          problems.push(`${path.relative(root, real)}:${line} has no source map`);
          continue;
        }
        const original = originalPositionFor(script.map, { line, column });
        if (!original || !original.line) continue; // added by the transform
        const source = original.source ? path.resolve(path.dirname(script.file), original.source) : script.file;
        const text = (linesOf(source)[original.line - 1] || '').slice(original.column);
        // Vite turns each `export` into a getter mapped onto that keyword. A function never starts at `export`
        // or `import`, so this is the transform's code, not the app's.
        if (/^(export|import)\b/.test(text)) continue;
        if (!STARTS_A_FUNCTION.test(text)) {
          unmapped++;
          problems.push(`${path.relative(root, real)}:${line} maps to ${path.relative(root, source)}:${original.line}, which does not start a function`);
          continue;
        }
        ran.push({ file: path.relative(root, isApp(source) ? source : script.file).split(path.sep).join('/'), line: original.line, name: fn.functionName || original.name || '(anonymous)', count });
      }
    }
    return { ran, unmapped, problems: problems.slice(0, 5) };
  }

  return {
    /** Starts counting. Called before any of the app's code loads. */
    async start() {
      await post('Profiler.enable');
      await post('Debugger.enable');
      // Calls are counted, because that is the only way V8 says, test after test, which functions ran:
      // without counts it reports a function the first time only. Counting keeps V8 from speeding code
      // up, so a suite that does real work (hashing passwords, say) runs many times slower while it is
      // recorded. A project's adapter can record only small runs: see `record` in runTests.
      await post('Profiler.startPreciseCoverage', { callCount: true, detailed: false });
    },
    /** Zeroes the counters, at the start of a test. */
    async reset() {
      await post('Profiler.takePreciseCoverage');
    },
    /** Appends what ran during the test that just finished. */
    async flush(testPath, name) {
      const { ran, unmapped, problems } = await take();
      fs.appendFileSync(out, JSON.stringify({ testPath, name, ran, unmapped, problems }) + '\n');
    },
  };
};
